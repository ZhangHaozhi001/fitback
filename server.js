// FitBack server: static hosting + a thin Clothsy API proxy.
//
// The Clothsy API key must never reach the browser, so all try-on calls go
// through this server. The key is read from the CLOTHSY_API_KEY environment
// variable. When it is unset the server reports demo mode and the front-end
// simulates try-ons locally — the same UI flow, no key required.
//
// Endpoints
//   GET  /api/config        -> { demoMode, garmentBaseUrl }
//   POST /api/images        -> proxies multipart upload to Clothsy POST /images
//   POST /api/tryons        -> creates an async try-on (consent forced true)
//   GET  /api/tryons/:id    -> proxies the polling endpoint
//
// Zero dependencies: Node 18+ built-ins only (http + global fetch).
"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 8080;
const API_KEY = process.env.CLOTHSY_API_KEY || "";
const CLOTHSY_BASE = process.env.CLOTHSY_BASE_URL || "https://api.clothsyai.fabricvton.com/api/v1";
// Garment images must be publicly reachable HTTPS URLs for the Clothsy API.
// Default: this repo's GitHub Pages deployment. Override when self-hosting.
const GARMENT_BASE_URL =
  process.env.GARMENT_BASE_URL ||
  "https://zhanghaozhi001.github.io/fitback/assets/garments/";
const PUBLIC_DIR = path.join(__dirname, "public");
const DEMO = !API_KEY;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(body);
}

function readBody(req, limit = 6 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) reject(new Error("body too large"));
      else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function clothsy(pathname, options = {}) {
  const res = await fetch(CLOTHSY_BASE + pathname, {
    ...options,
    headers: { Authorization: `Bearer ${API_KEY}`, ...(options.headers || {}) },
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { message: text.slice(0, 300) }; }
  return { status: res.status, data };
}

async function handleApi(req, res, url) {
  if (url.pathname === "/api/config") {
    return sendJson(res, 200, { demoMode: DEMO, garmentBaseUrl: GARMENT_BASE_URL });
  }
  if (DEMO) {
    return sendJson(res, 503, {
      error: "demo_mode",
      message: "No Clothsy API key configured on the server; the front-end runs in demo mode.",
    });
  }
  try {
    if (req.method === "POST" && url.pathname === "/api/images") {
      const body = await readBody(req);
      const out = await clothsy("/images", {
        method: "POST",
        headers: { "Content-Type": req.headers["content-type"] || "application/octet-stream" },
        body,
      });
      return sendJson(res, out.status, out.data);
    }
    if (req.method === "POST" && url.pathname === "/api/tryons") {
      const input = JSON.parse((await readBody(req, 64 * 1024)).toString("utf8") || "{}");
      const payload = { title: input.title || "FitBack try-on", consent: true };
      for (const k of ["personImageId", "personImageUrl", "garmentImageId", "garmentImageUrl"])
        if (input[k]) payload[k] = input[k];
      if (!payload.personImageId && !payload.personImageUrl)
        return sendJson(res, 400, { error: "missing person image" });
      if (!payload.garmentImageId && !payload.garmentImageUrl)
        return sendJson(res, 400, { error: "missing garment image" });
      const out = await clothsy("/tryons", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify(payload),
      });
      return sendJson(res, out.status, out.data);
    }
    const poll = url.pathname.match(/^\/api\/tryons\/([\w-]+)$/);
    if (req.method === "GET" && poll) {
      const out = await clothsy("/tryons/" + encodeURIComponent(poll[1]));
      return sendJson(res, out.status, out.data);
    }
    return sendJson(res, 404, { error: "not_found" });
  } catch (err) {
    return sendJson(res, 502, { error: "upstream_error", message: String(err.message || err) });
  }
}

function serveStatic(req, res, url) {
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === "/") pathname = "/index.html";
  const file = path.normalize(path.join(PUBLIC_DIR, pathname));
  if (!file.startsWith(PUBLIC_DIR) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    return res.end("not found");
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname.startsWith("/api/")) return handleApi(req, res, url);
  return serveStatic(req, res, url);
});

server.listen(PORT, () => {
  console.log(`FitBack listening on http://localhost:${PORT} (${DEMO ? "DEMO mode — no API key" : "LIVE mode"})`);
});
