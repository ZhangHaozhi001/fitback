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
// Hardening (post-review): every upstream call has a timeout; the request
// handler is wrapped so one malformed request can never kill the process;
// try-on creation is rate-limited per client IP so a public deployment
// cannot have its credit balance drained by strangers; a client-supplied
// Idempotency-Key is forwarded so a retried submission stays one credit.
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
const PUBLIC_DIR = path.join(__dirname, "docs");
const DEMO = !API_KEY;

// Upstream timeouts (ms): a hung upstream must never hang our callers.
const TIMEOUTS = { upload: 30000, create: 60000, poll: 30000 };

// Per-IP fixed-window rate limits on the credit-spending endpoints.
const RATE_LIMITS = {
  images: { limit: 10, windowMs: 3600 * 1000 },
  tryons: { limit: 5, windowMs: 3600 * 1000 },
};
const rateBuckets = new Map(); // `${kind}:${ip}` -> { start, count }

function clientIp(req) {
  const fwd = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return fwd || req.socket.remoteAddress || "unknown";
}

function rateOk(kind, req) {
  const { limit, windowMs } = RATE_LIMITS[kind];
  const key = kind + ":" + clientIp(req);
  const now = Date.now();
  let b = rateBuckets.get(key);
  if (!b || now - b.start > windowMs) {
    b = { start: now, count: 0 };
    rateBuckets.set(key, b);
    if (rateBuckets.size > 10000) rateBuckets.clear(); // crude memory guard
  }
  b.count += 1;
  return b.count <= limit;
}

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
    let settled = false;
    req.on("data", (c) => {
      if (settled) return;
      size += c.length;
      if (size > limit) {
        settled = true;
        reject(new Error("body too large"));
        req.destroy(); // stop the flow instead of draining a huge upload
      } else {
        chunks.push(c);
      }
    });
    req.on("end", () => { if (!settled) { settled = true; resolve(Buffer.concat(chunks)); } });
    req.on("error", (e) => { if (!settled) { settled = true; reject(e); } });
  });
}

async function clothsy(pathname, options = {}, timeoutMs = TIMEOUTS.poll) {
  let res;
  try {
    res = await fetch(CLOTHSY_BASE + pathname, {
      ...options,
      signal: AbortSignal.timeout(timeoutMs),
      headers: { Authorization: `Bearer ${API_KEY}`, ...(options.headers || {}) },
    });
  } catch (err) {
    if (err && (err.name === "TimeoutError" || err.name === "AbortError")) {
      const e = new Error("Clothsy API did not respond in time; please try again.");
      e.code = "UPSTREAM_TIMEOUT";
      throw e;
    }
    throw err;
  }
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    // Never relay raw upstream bodies — they can carry internal details.
    data = { message: res.ok ? "" : `Clothsy API error (${res.status})` };
  }
  return { status: res.status, data };
}

// A client retry must reuse the same key so the API can dedupe it; only
// accept a sane charset/length, otherwise mint a fresh server-side key.
function idempotencyKey(req) {
  const raw = String(req.headers["idempotency-key"] || "");
  return /^[A-Za-z0-9_-]{8,128}$/.test(raw) ? raw : crypto.randomUUID();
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
      if (!rateOk("images", req))
        return sendJson(res, 429, { error: "rate_limited", message: "Too many uploads from this connection; please try again later." });
      const body = await readBody(req);
      const out = await clothsy("/images", {
        method: "POST",
        headers: { "Content-Type": req.headers["content-type"] || "application/octet-stream" },
        body,
      }, TIMEOUTS.upload);
      return sendJson(res, out.status, out.data);
    }
    if (req.method === "POST" && url.pathname === "/api/tryons") {
      if (!rateOk("tryons", req))
        return sendJson(res, 429, { error: "rate_limited", message: "Try-on limit reached for this connection; please try again later." });
      let input;
      try {
        input = JSON.parse((await readBody(req, 64 * 1024)).toString("utf8") || "{}");
      } catch {
        return sendJson(res, 400, { error: "bad_json", message: "Request body must be valid JSON." });
      }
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
          "Idempotency-Key": idempotencyKey(req),
        },
        body: JSON.stringify(payload),
      }, TIMEOUTS.create);
      return sendJson(res, out.status, out.data);
    }
    const poll = url.pathname.match(/^\/api\/tryons\/([\w-]+)$/);
    if (req.method === "GET" && poll) {
      const out = await clothsy("/tryons/" + encodeURIComponent(poll[1]), {}, TIMEOUTS.poll);
      return sendJson(res, out.status, out.data);
    }
    return sendJson(res, 404, { error: "not_found" });
  } catch (err) {
    if (err && err.code === "UPSTREAM_TIMEOUT")
      return sendJson(res, 504, { error: "upstream_timeout", message: err.message });
    return sendJson(res, 502, { error: "upstream_error", message: String(err.message || err) });
  }
}

function serveStatic(req, res, url) {
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === "/") pathname = "/index.html";
  const file = path.normalize(path.join(PUBLIC_DIR, pathname));
  // Prefix check with a separator boundary: a sibling like "docs-secret"
  // must not pass just because its name starts with "docs".
  const inside = file === PUBLIC_DIR || file.startsWith(PUBLIC_DIR + path.sep);
  if (!inside || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    return res.end("not found");
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
  const stream = fs.createReadStream(file);
  stream.on("error", () => { if (!res.writableEnded) res.end(); });
  stream.pipe(res);
}

const server = http.createServer(async (req, res) => {
  // One malformed request (bad percent-encoding, weird URL) must never take
  // the whole demo down — catch everything at the door.
  try {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname.startsWith("/api/")) return await handleApi(req, res, url);
    return serveStatic(req, res, url);
  } catch (err) {
    if (!res.headersSent) {
      res.writeHead(400, { "Content-Type": "text/plain" });
      res.end("bad request");
    } else if (!res.writableEnded) {
      res.end();
    }
  }
});

server.listen(PORT, () => {
  console.log(`FitBack listening on http://localhost:${PORT} (${DEMO ? "DEMO mode — no API key" : "LIVE mode"})`);
});
