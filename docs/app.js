// FitBack front-end: catalog, fit engine, Clothsy try-on flow (live + demo).
"use strict";

const $ = (id) => document.getElementById(id);

/* localStorage can throw (private mode, storage disabled) or hold corrupt
   data — it must never take the page down. Fall back to in-memory stats. */
function loadStats() {
  try {
    const s = JSON.parse(localStorage.getItem("fitback-stats") || "null");
    if (s && Number.isFinite(s.tryons) && Number.isFinite(s.riskSum)) return s;
  } catch { /* fall through to a fresh in-memory copy */ }
  return { tryons: 0, riskSum: 0 };
}
function saveStats() {
  try { localStorage.setItem("fitback-stats", JSON.stringify(state.stats)); }
  catch { /* in-memory only for this visit */ }
}

function setStatus(msg, isError = false) {
  const el = $("statusLine");
  el.textContent = msg;
  el.classList.toggle("error", !!isError);
}

/* One key per try-on attempt: if the shopper retries the same submission,
   the API sees the same key and cannot charge twice. */
function newIdempotencyKey() {
  if (window.crypto && crypto.randomUUID) return "fitback-" + crypto.randomUUID();
  return "fitback-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

const state = {
  config: { demoMode: true, garmentBaseUrl: "assets/garments/" },
  garment: null,
  personFile: null,       // File/Blob chosen by the shopper
  personIsModel: true,    // currently showing the built-in demo model
  stats: loadStats(),
};

const MODEL_URL = "assets/model.png";

/* ------------------------------------------------------------ fit engine */
function sizeIndex(g, s) { return g.sizes.indexOf(s); }

function recommendSize(g, usual, pref) {
  let i = sizeIndex(g, usual);
  if (i < 0) i = Math.floor(g.sizes.length / 2);
  if (g.fit === "runs-small") i += 1;          // cut close: go one up
  if (g.fit === "relaxed" && pref === "slim") i -= 1;
  if (g.fit === "true" && pref === "relaxed" && g.stretch >= 2) i += 1;
  return g.sizes[Math.max(0, Math.min(g.sizes.length - 1, i))];
}

// Return-risk model: garment baseline adjusted by how far the chosen size
// sits from the recommended one, and softened by fabric stretch.
function assessRisk(g, chosen, recommended) {
  const off = Math.abs(sizeIndex(g, chosen) - sizeIndex(g, recommended));
  let risk = g.baseRisk * (off === 0 ? 0.45 : off === 1 ? 0.9 : 1.35);
  risk *= 1 - g.stretch * 0.06;
  risk = Math.max(3, Math.min(68, Math.round(risk)));
  const band = risk < 13 ? "low" : risk <= 26 ? "med" : "high";
  const fitScore = Math.max(28, Math.min(98, Math.round(100 - Math.abs(risk - 8) * 1.6 - off * 9)));
  return { risk, band, fitScore, off };
}

function currentAdvice() {
  const g = state.garment;
  if (!g) return null;
  const usual = $("usualSize").value, pref = $("fitPref").value, chosen = $("chosenSize").value;
  const rec = recommendSize(g, usual, pref);
  return { rec, ...assessRisk(g, chosen, rec) };
}

function renderAdvice() {
  const g = state.garment, a = currentAdvice();
  if (!g || !a) return;
  const bandWord = { low: "LOW", med: "MEDIUM", high: "HIGH" }[a.band];
  $("fitAdvice").innerHTML =
    `<strong>Size call:</strong> buy <strong>${a.rec}</strong>` +
    (a.rec !== $("chosenSize").value
      ? ` — you currently have ${$("chosenSize").value} selected.`
      : ` — matches your selection.`) +
    `<br><strong>Fabric:</strong> ${g.fabric}.<br>${g.note}` +
    `<br><strong>Return risk if you buy ${$("chosenSize").value}:</strong> ` +
    `<span class="risk-${a.band}">${a.risk}% (${bandWord})</span> · fit score ${a.fitScore}/100`;
}

/* --------------------------------------------------------------- catalog */
function renderCatalog() {
  const box = $("catalog");
  box.innerHTML = "";
  for (const g of window.FITBACK_GARMENTS) {
    const b = document.createElement("button");
    b.className = "card" + (state.garment && state.garment.id === g.id ? " selected" : "");
    b.innerHTML = `<img src="assets/garments/${g.id}.png" alt="${g.name}">
      <div class="name">${g.name}</div>
      <div class="price">$${g.price}</div>
      <div class="risk">baseline return rate ${g.baseRisk}% · ${g.fabric}</div>`;
    b.onclick = () => selectGarment(g);
    box.appendChild(b);
  }
}

function fillSizes(sel, sizes, value) {
  sel.innerHTML = "";
  for (const s of sizes) {
    const o = document.createElement("option");
    o.value = o.textContent = s;
    sel.appendChild(o);
  }
  if (value && sizes.includes(value)) sel.value = value;
}

const VERDICT_PLACEHOLDER =
  "Pick a garment and run a try-on to see the fit verdict, size call and return-risk rating here.";

/* A result image + verdict belong to one garment and one set of size
   choices. The moment either changes they are stale — leaving them on
   screen would attribute the old garment's verdict to the new selection. */
function invalidateResult() {
  $("resultImg").hidden = true;
  $("resultImg").removeAttribute("src");
  $("resultBadge").hidden = true;
  $("verdict").textContent = VERDICT_PLACEHOLDER;
  $("progress").hidden = true;
  setStatus("");
}

function selectGarment(g) {
  state.garment = g;
  renderCatalog();
  $("studio").hidden = false;
  $("studioName").textContent = g.name;
  // Keep the shopper's usual size when the new garment offers it — making
  // them re-enter it for every garment is a needless dead end.
  const prevUsual = $("usualSize").value;
  const mid = g.sizes[Math.floor(g.sizes.length / 2)];
  const usual = prevUsual && g.sizes.includes(prevUsual) ? prevUsual : mid;
  fillSizes($("usualSize"), g.sizes, usual);
  fillSizes($("chosenSize"), g.sizes, usual);
  invalidateResult();
  renderAdvice();
  $("studio").scrollIntoView({ behavior: "smooth" });
}

/* ------------------------------------------------------------ try-on run */
function setProgress(pct, text) {
  $("progress").hidden = false;
  $("progressFill").style.width = pct + "%";
  $("progressText").textContent = text;
}

async function runDemoTryOn() {
  const g = state.garment;
  // Demo mode performs no analysis and no rendering on a server — the
  // steps must say "simulating", not pretend a real engine is at work.
  const steps = [
    [18, "Simulating: checking the fit profile for this " + g.category + "…"],
    [45, "Simulating: draping the garment on the demo model…"],
    [72, "Simulating: scoring fit against the garment's fit profile…"],
    [92, "Preparing your simulated preview…"],
  ];
  for (const [pct, text] of steps) {
    setProgress(pct, text);
    await new Promise((r) => setTimeout(r, 650));
  }
  setProgress(100, "Done.");
  return { url: `assets/demo-results/${g.id}.png`, simulated: true };
}

async function uploadPersonImage() {
  const blob = state.personFile ||
    await (await fetch(MODEL_URL)).blob();
  const fd = new FormData();
  fd.append("file", blob, "person.png");
  const res = await fetch("api/images", { method: "POST", body: fd });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || data.error || `image upload failed (${res.status})`);
  return data.id;
}

async function runLiveTryOn() {
  const g = state.garment;
  setProgress(12, "Uploading your photo securely…");
  const personImageId = await uploadPersonImage();
  setProgress(30, "Sending to the Clothsy try-on engine…");
  const res = await fetch("api/tryons", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": newIdempotencyKey() },
    body: JSON.stringify({
      personImageId,
      garmentImageUrl: state.config.garmentBaseUrl + g.id + ".png",
      title: g.category,
    }),
  });
  const created = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(created.message || created.error || `try-on failed (${res.status})`);
  const deadline = Date.now() + 120000;
  let pct = 38;
  let failures = 0;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 2000));
    let job;
    try {
      const poll = await fetch("api/tryons/" + encodeURIComponent(created.id));
      job = await poll.json().catch(() => ({}));
      if (!poll.ok) throw new Error(job.message || job.error || `status check failed (${poll.status})`);
      failures = 0;
    } catch (err) {
      // A network blip must not lose a try-on that is still rendering (and
      // already paid for). Tolerate up to 3 failed checks in a row.
      if (++failures > 3) throw err;
      setProgress(pct, "Connection hiccup — still waiting for Clothsy…");
      continue;
    }
    if (job.status === "success" && job.resultUrl) {
      setProgress(100, "Done — rendered by Clothsy AI.");
      return { url: job.resultUrl, simulated: false };
    }
    if (job.status === "failed") throw new Error(job.message || "The try-on engine could not process these images.");
    pct = Math.min(92, pct + 7);
    setProgress(pct, "Clothsy is generating your try-on…");
  }
  throw new Error("Timed out waiting for the try-on result.");
}

async function runTryOn() {
  const g = state.garment;
  if (!g) return;
  if (!$("consentBox").checked) {
    setStatus("Please tick the consent box first — the try-on API requires confirmed consent.", true);
    return;
  }
  const btn = $("tryonBtn");
  btn.disabled = true;
  setStatus("");
  try {
    const result = state.config.demoMode ? await runDemoTryOn() : await runLiveTryOn();
    const resultImg = $("resultImg");
    resultImg.onerror = () =>
      setStatus("The result image could not be loaded — please run the try-on again.", true);
    resultImg.src = result.url;
    resultImg.hidden = false;
    const badge = $("resultBadge");
    badge.hidden = false;
    badge.textContent = result.simulated ? "SIMULATED PREVIEW (demo mode)" : "LIVE TRY-ON · Clothsy AI";
    const a = currentAdvice();
    const bandWord = { low: "LOW", med: "MEDIUM", high: "HIGH" }[a.band];
    $("verdict").innerHTML =
      `<strong>Fit verdict:</strong> ${a.fitScore}/100 for size ${$("chosenSize").value}. ` +
      (a.off === 0
        ? `That is the size our fit engine recommends for this ${g.category}.`
        : `Our engine recommends <strong>${a.rec}</strong> for this ${g.category} — switching cuts your return risk below.`) +
      `<br><strong>Return risk:</strong> <span class="risk-${a.band}">${a.risk}% (${bandWord})</span>` +
      (result.simulated
        ? `<br><em>Simulated preview on the demo model — add a Clothsy API key to render real try-ons of your own photo.</em>`
        : `<br><em>Rendered live by the Clothsy AI try-on API.</em>`);
    state.stats.tryons += 1;
    state.stats.riskSum += a.risk;
    saveStats();
    renderStats();
  } catch (err) {
    setStatus("Try-on failed: " + err.message, true);
    $("progress").hidden = true;
  } finally {
    btn.disabled = false;
  }
}

/* --------------------------------------------------------- merchant panel */
function renderStats() {
  const s = state.stats;
  $("statTryons").textContent = s.tryons;
  // Per 100 try-on shoppers: baseline 24 returns; advice moves the average
  // shopper to their assessed risk, so avoided = 24 - avgRisk (floored at 0).
  const avg = s.tryons ? s.riskSum / s.tryons : 24;
  const avoided = Math.max(0, 24 - avg);
  $("statAvoided").textContent = avoided.toFixed(1);
  $("statSaved").textContent = "$" + Math.round(avoided * 12.4).toLocaleString();
  $("statRisk").textContent = s.tryons ? Math.round(avg) + "%" : "—";
}

/* Object URLs for uploaded photos are revoked on replacement so a long
   session does not leak blob memory. */
let personObjectUrl = null;
function setPersonPreview(src) {
  if (personObjectUrl) URL.revokeObjectURL(personObjectUrl);
  personObjectUrl = src && src.startsWith("blob:") ? src : null;
  $("personPreview").src = src;
}

function updateDemoPhotoNote() {
  // In demo mode the preview always renders on the demo model; say so right
  // where the shopper uploads, not only in the fine print after the run.
  $("demoPhotoNote").hidden = !(state.config.demoMode && !state.personIsModel);
}

/* ------------------------------------------------------------------ init */
async function init() {
  try {
    const res = await fetch("api/config");
    if (res.ok) state.config = await res.json();
  } catch { /* static hosting: stay in demo mode */ }
  const badge = $("modeBadge");
  if (state.config.demoMode) {
    badge.textContent = "DEMO MODE · simulated try-ons";
    badge.classList.add("demo");
    $("demoBanner").hidden = false;
  } else {
    badge.textContent = "LIVE · Clothsy AI connected";
    badge.classList.add("live");
  }
  setPersonPreview(MODEL_URL);
  renderCatalog();
  renderStats();
  $("photoInput").addEventListener("change", (e) => {
    const f = e.target.files[0];
    if (!f) return;
    // Validate up front: the API takes PNG/JPEG up to 4 MB. Finding out via
    // a slow upload and an upstream 413/422 is a needless dead end.
    if (!["image/png", "image/jpeg"].includes(f.type)) {
      setStatus("Please choose a PNG or JPEG photo — those are the formats the try-on API accepts.", true);
      e.target.value = "";
      return;
    }
    if (f.size > 4 * 1024 * 1024) {
      setStatus("That photo is over the try-on API's 4 MB limit — please pick a smaller one.", true);
      e.target.value = "";
      return;
    }
    setStatus("");
    state.personFile = f;
    state.personIsModel = false;
    setPersonPreview(URL.createObjectURL(f));
    updateDemoPhotoNote();
  });
  $("useModelBtn").onclick = () => {
    state.personFile = null;
    state.personIsModel = true;
    setPersonPreview(MODEL_URL);
    updateDemoPhotoNote();
  };
  for (const id of ["usualSize", "fitPref", "chosenSize"])
    $(id).addEventListener("change", () => { invalidateResult(); renderAdvice(); });
  $("tryonBtn").onclick = runTryOn;
}

init();
