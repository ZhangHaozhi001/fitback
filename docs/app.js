// FitBack front-end: catalog, fit engine, Clothsy try-on flow (live + demo).
"use strict";

const $ = (id) => document.getElementById(id);
const state = {
  config: { demoMode: true, garmentBaseUrl: "assets/garments/" },
  garment: null,
  personFile: null,       // File/Blob chosen by the shopper
  personIsModel: true,    // currently showing the built-in demo model
  stats: JSON.parse(localStorage.getItem("fitback-stats") || '{"tryons":0,"riskSum":0}'),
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

function selectGarment(g) {
  state.garment = g;
  renderCatalog();
  $("studio").hidden = false;
  $("studioName").textContent = g.name;
  const mid = g.sizes[Math.floor(g.sizes.length / 2)];
  fillSizes($("usualSize"), g.sizes, mid);
  fillSizes($("chosenSize"), g.sizes, mid);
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
  const steps = [
    [18, "Analyzing body shape and pose…"],
    [45, "Draping the " + g.category + " — matching shoulders and fall…"],
    [72, "Checking fit against the garment's fit profile…"],
    [92, "Rendering your simulated preview…"],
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
    headers: { "Content-Type": "application/json" },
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
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 2000));
    const poll = await fetch("api/tryons/" + encodeURIComponent(created.id));
    const job = await poll.json().catch(() => ({}));
    if (!poll.ok) throw new Error(job.message || job.error || `status check failed (${poll.status})`);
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
    $("statusLine").textContent = "Please tick the consent box first — the try-on API requires confirmed consent.";
    return;
  }
  const btn = $("tryonBtn");
  btn.disabled = true;
  $("statusLine").textContent = "";
  try {
    const result = state.config.demoMode ? await runDemoTryOn() : await runLiveTryOn();
    $("resultImg").src = result.url;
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
    localStorage.setItem("fitback-stats", JSON.stringify(state.stats));
    renderStats();
  } catch (err) {
    $("statusLine").textContent = "Try-on failed: " + err.message;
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
  $("personPreview").src = MODEL_URL;
  renderCatalog();
  renderStats();
  $("photoInput").addEventListener("change", (e) => {
    const f = e.target.files[0];
    if (!f) return;
    state.personFile = f;
    state.personIsModel = false;
    $("personPreview").src = URL.createObjectURL(f);
  });
  $("useModelBtn").onclick = () => {
    state.personFile = null;
    state.personIsModel = true;
    $("personPreview").src = MODEL_URL;
  };
  for (const id of ["usualSize", "fitPref", "chosenSize"])
    $(id).addEventListener("change", renderAdvice);
  $("tryonBtn").onclick = runTryOn;
}

init();
