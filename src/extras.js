
// ------------------------------------------------------------------ presets, share link, share sheet, report
const PRESET_KEY = "plas-presets";
const BUILTIN_PRESETS = {
  "Base case (defaults)": {},
  "Series-compensated line with MOVs": { sc_location: "both", sc_comp_pct: 40 },
  "Single-pole trip and auto-reclose, transient fault": { cb_trip: "both", cb_poles: "single", ar_mode: "reclose", ar_dead_ms: 500, fault_persistence: "transient", duration_ms: 900, sampling_rate_hz: 20000 },
  "Three-pole auto-reclose onto a permanent fault": { cb_trip: "both", ar_mode: "reclose", ar_dead_ms: 300, duration_ms: 700, sampling_rate_hz: 20000 },
  "Cross-country fault, AG on L1 + BG on L2": { fault2_type: "BG", fault2_circuit: "L2" },
  "Evolving fault, AG then BG after 20 ms": { fault2_type: "BG", fault2_circuit: "L1", fault2_delay_ms: 20 },
  "Arcing fault": { fault_model: "arc" },
  "High-impedance fault": { fault_model: "hif" },
  "Recorder with saturating CT, CVT and 16-bit ADC": { ct_model: "saturating", vt_model: "cvt", aa_filter: "butter2", adc_bits: 16, noise_snr_db: 60, inception_angle_deg: 0 },
};
function userPresets() { try { return JSON.parse(localStorage.getItem(PRESET_KEY) || "{}"); } catch (e) { return {}; } }
function saveUserPresets(o) { try { localStorage.setItem(PRESET_KEY, JSON.stringify(o)); return true; } catch (e) { return false; } }
// settings with only the values that differ from the defaults (short links, readable preset files)
function compactSettings() {
  const s = collectSettings(), d = E.resolveParams({}), base = {};
  let full = {}; try { full = E.resolveParams(s.base); } catch (e) { full = s.base; }
  for (const [k, v] of Object.entries(s.base)) if (JSON.stringify(full[k]) !== JSON.stringify(d[k])) base[k] = v;
  const o = { base, sweep: s.sweep, sweep_mode: s.sweep_mode };
  if (s.mc_cases) { o.mc_cases = s.mc_cases; o.mc_seed = s.mc_seed; }
  return o;
}
function renderPresets() {
  const sel = $("presetSel"), up = userPresets();
  const opt = (v, t) => `<option value="${v.replace(/"/g, "&quot;")}">${t.replace(/</g, "&lt;")}</option>`;
  sel.innerHTML = `<option value="">Presets…</option><optgroup label="Examples">${Object.keys(BUILTIN_PRESETS).map((k) => opt("b:" + k, k)).join("")}</optgroup>` +
    (Object.keys(up).length ? `<optgroup label="Saved">${Object.keys(up).sort().map((k) => opt("u:" + k, k)).join("")}</optgroup>` : "");
  $("presetDel").disabled = true;
}
(function initExtras() {
  const box = document.createElement("div");
  box.className = "side-actions presets";
  box.innerHTML = `<span class="in" style="flex:1 1 160px"><select id="presetSel" aria-label="Presets"></select></span>
    <button id="presetSave" title="Save the current parameters and sweep as a named preset">Save as…</button>
    <button id="presetDel" title="Delete the selected saved preset" disabled>Delete</button>
    <button id="shareLink" title="Copy or share a link that opens these settings">Share link</button>
    <div class="preset-name" id="presetNameRow" style="display:none"><span class="in" style="flex:1"><input id="presetName" placeholder="Preset name" maxlength="60"></span><button class="primary" id="presetOk">Save</button><button id="presetCancel">Cancel</button></div>`;
  $("params").appendChild(box);
  renderPresets();
  $("presetSel").onchange = () => {
    const v = $("presetSel").value; $("presetDel").disabled = !v.startsWith("u:");
    if (!v) return;
    const name = v.slice(2), cfg = v.startsWith("b:") ? { base: BUILTIN_PRESETS[name], sweep: {} } : userPresets()[name];
    if (cfg) { applySettings(cfg); log(`Preset loaded: ${name}`, "ok"); }
  };
  $("presetSave").onclick = () => { $("presetNameRow").style.display = "flex"; $("presetName").focus(); };
  $("presetCancel").onclick = () => { $("presetNameRow").style.display = "none"; };
  const doSave = () => {
    const n = $("presetName").value.trim(); if (!n) return;
    const up = userPresets(); up[n] = compactSettings();
    if (!saveUserPresets(up)) { toast("Presets need browser storage, which is not available here.", "OK", () => { $("toast").style.display = "none"; }); return; }
    renderPresets(); $("presetSel").value = "u:" + n; $("presetDel").disabled = false; $("presetNameRow").style.display = "none"; $("presetName").value = "";
  };
  $("presetOk").onclick = doSave;
  $("presetName").addEventListener("keydown", (e) => { if (e.key === "Enter") doSave(); if (e.key === "Escape") $("presetCancel").click(); });
  $("presetDel").onclick = () => { const v = $("presetSel").value; if (!v.startsWith("u:")) return; const up = userPresets(); delete up[v.slice(2)]; saveUserPresets(up); renderPresets(); };
  $("shareLink").onclick = async () => {
    const json = JSON.stringify(compactSettings());
    const b64 = btoa(unescape(encodeURIComponent(json))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const url = location.origin + location.pathname + "#s=" + b64;
    if (navigator.share && matchMedia("(pointer:coarse)").matches) { try { await navigator.share({ title: "Parallel Line Analysis Studio case", url }); return; } catch (e) { if (e.name === "AbortError") return; } }
    try { await navigator.clipboard.writeText(url); toast("Link copied. It opens the app with these settings.", "OK", () => { $("toast").style.display = "none"; }); }
    catch (e) { toast("Copy this link: " + url, "OK", () => { $("toast").style.display = "none"; }); }
  };
  // open a shared link
  const m = location.hash.match(/^#s=([A-Za-z0-9_-]+)/);
  if (m) {
    try {
      const b = m[1].replace(/-/g, "+").replace(/_/g, "/");
      applySettings(JSON.parse(decodeURIComponent(escape(atob(b + "===".slice((b.length + 3) % 4))))));
      log("Settings loaded from the link.", "ok");
    } catch (e) { log("The link could not be read: " + e.message, "e"); }
    history.replaceState(null, "", location.pathname + location.search);
  }
})();

// phone share sheet for exported files: the ZIP is offered to other apps (Files, mail, cloud drives)
function offerShare(blob, name) {
  if (!navigator.canShare || !matchMedia("(pointer:coarse)").matches) return false;
  const file = new File([blob], name, { type: blob.type || "application/zip" });
  if (!navigator.canShare({ files: [file] })) return false;
  const d = document.createElement("div"); d.className = "ok";
  d.innerHTML = `[${new Date().toLocaleTimeString()}] ${name} is ready. `;
  const b1 = document.createElement("button"); b1.className = "primary"; b1.textContent = "Share…";
  b1.onclick = async () => { try { await navigator.share({ files: [file], title: name }); } catch (e) { if (e.name !== "AbortError") downloadBlob(blob, name); } };
  const b2 = document.createElement("button"); b2.textContent = "Download"; b2.onclick = () => downloadBlob(blob, name);
  d.append(b1, " ", b2); $("log").appendChild(d); $("log").scrollTop = $("log").scrollHeight;
  return true;
}

// ------------------------------------------------------------------ per-case report (PNG, or PDF through the print dialog)
// SVG with the computed styles written inline, so it renders outside the page
function inlineSvg(svg) {
  const clone = svg.cloneNode(true), src = svg.querySelectorAll("*"), dst = clone.querySelectorAll("*");
  const props = ["fill", "stroke", "stroke-width", "stroke-dasharray", "opacity", "font-size", "font-family", "font-weight", "text-anchor", "letter-spacing"];
  src.forEach((e, i) => { const cs = getComputedStyle(e); dst[i].setAttribute("style", props.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(";")); dst[i].removeAttribute("class"); });
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const vb = svg.viewBox.baseVal; clone.setAttribute("width", vb.width); clone.setAttribute("height", vb.height);
  return new XMLSerializer().serializeToString(clone);
}
function svgImage(svgText) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgText); });
}
function reportLines() {
  const p = PV.p, L = [];
  L.push(PV.rec ? `Recorded data: ${PV.rec}` : E.caseName(Number($("caseSel").value || 0) + 1, p));
  if (!PV.rec) {
    L.push(`${p.voltage_kv} kV, ${p.frequency_hz} Hz, line ${p.line_length_km} km; sources ${p.local_mva} / ${p.remote_mva} MVA, X/R ${p.local_xr} / ${p.remote_xr}`);
    L.push(`Fault ${p.fault_type}${p.fault_circuit === "L2" ? " on L2" : ""} at ${p.fault_location_km} km, Rf ${p.fault_resistance} Ω, ${p.inception_angle_deg}°, ${p.fault_model}, ${p.fault_persistence}; scenario ${p.scenario.replace(/_/g, " ")}`);
    if (p.fault2_type !== "none") L.push(`Second fault ${p.fault2_type} on ${p.fault2_circuit} at ${p.fault2_location_km} km, +${p.fault2_delay_ms} ms`);
    if (p.cb_trip !== "none") L.push(`Breakers: ${p.cb_poles}-pole trip at ${p.cb_trip} end(s)${p.ar_mode === "reclose" ? `, auto-reclose ${p.ar_dead_ms} ms` : ""}`);
    if (p.sc_location !== "none") L.push(`Series compensation ${p.sc_comp_pct} % at ${p.sc_location}${p.sc_mov === "on" ? " with MOV" : ""}`);
  }
  L.push(`${PV.N.toLocaleString()} samples at ${fsTxt(PV.fs)}`);
  return L;
}
async function buildReportCanvas() {
  if (!PV) throw new Error("Simulate a case first.");
  const W = 1400, pad = 28, bg = cssv("--bg"), ink = cssv("--ink"), muted = cssv("--muted"), font = cssv("--font");
  const parts = [];
  if (!PV.rec && $("sld").childNodes.length) { try { parts.push({ im: await svgImage(inlineSvg($("sld"))), title: "Power system" }); } catch (e) { /* skip */ } }
  const plotCv = CANVASES.filter((c) => c.clientWidth && c.style.display !== "none");
  // the TW lattice lives on another tab: lay that tab out off-screen for a moment to draw it
  const tab = $("tab-an"), hidden = !tab.classList.contains("on");
  if (hidden) { tab.style.cssText = "display:block;position:absolute;left:-12000px;top:0;width:1100px"; tab.classList.add("on"); try { runAnalysis(); } catch (e) { /* no analysis */ } }
  const lat = $("latCv"), loc = AN && AN.res ? AN.res : null;
  let latImg = null;
  if (lat && lat.clientWidth && loc) { latImg = document.createElement("canvas"); latImg.width = lat.width; latImg.height = lat.height; latImg.getContext("2d").drawImage(lat, 0, 0); latImg.ratio = lat.clientHeight / lat.clientWidth; }
  if (hidden) { tab.classList.remove("on"); tab.style.cssText = ""; }
  // layout
  const lines = reportLines();
  let h = pad + 30 + lines.length * 20 + 10;
  const blocks = [];
  for (const pt of parts) { const hh = pt.im.height * (W - 2 * pad) / pt.im.width; blocks.push({ ...pt, h: hh }); h += hh + 34; }
  const ends = endSel === "both" ? ["local", "remote"] : [endSel], colW = (W - 2 * pad - (ends.length - 1) * 16) / ends.length;
  const rows = [...new Set(plotCv.map((c) => c.dataset.k))];   // screen order (bus V, line V, currents ...)
  const rowH = rows.map((k) => { const c = plotCv.find((x) => x.dataset.k === k); return c.clientHeight * colW / c.clientWidth; });
  h += 34 + rowH.reduce((a, b) => a + b + 10, 0);
  if (latImg) h += 34 + latImg.ratio * (W - 2 * pad) + 70;
  const cv = document.createElement("canvas"), dpr = 2; cv.width = W * dpr; cv.height = Math.ceil(h) * dpr;
  const g = cv.getContext("2d"); g.scale(dpr, dpr); g.fillStyle = bg; g.fillRect(0, 0, W, h);
  let y = pad;
  g.fillStyle = ink; g.font = `600 20px ${font}`; g.fillText("Parallel Line Analysis Studio, case report", pad, y + 18); y += 34;
  g.font = `13px ${font}`; lines.forEach((l, i) => { g.fillStyle = i ? muted : ink; g.fillText(l, pad, y + 14); y += 20; }); y += 10;
  const head = (t) => { g.fillStyle = muted; g.font = `600 11px ${font}`; g.fillText(t.toUpperCase(), pad, y + 14); y += 24; };
  for (const b of blocks) { head(b.title); g.drawImage(b.im, pad, y, W - 2 * pad, b.h); y += b.h + 10; }
  head("Waveforms" + (ends.length === 2 ? ", local end (left) and remote end (right)" : `, ${ends[0]} end`));
  rows.forEach((k, ri) => {
    ends.forEach((e, ci) => { const c = plotCv.find((x) => x.dataset.k === k && x.dataset.e === e); if (c) g.drawImage(c, pad + ci * (colW + 16), y, colW, rowH[ri]); });
    y += rowH[ri] + 10;
  });
  if (latImg) {
    head("Travelling-wave fault location");
    g.font = `13px ${font}`; g.fillStyle = ink;
    const f = (x) => (x === undefined || x === null ? "n/a" : x.toFixed(3) + " km");
    g.fillText(`Double-ended ${f(loc.de)}    Single-ended local ${f(loc.seL && loc.seL[loc.seL.pick])}    Single-ended remote ${f(loc.seR && loc.seR[loc.seR.pick])}    ${PV.rec ? "" : "Actual " + loc.d + " km"}`, pad, y + 14); y += 30;
    const lh = latImg.ratio * (W - 2 * pad); g.drawImage(latImg, pad, y, W - 2 * pad, lh); y += lh;
  }
  return cv;
}
async function reportPNG() {
  try { const cv = await buildReportCanvas(); cv.toBlob((b) => { const nm = `report_${(PV.rec ? "recorded" : E.caseName(Number($("caseSel").value || 0) + 1, PV.p))}.png`; if (!offerShare(b, nm)) downloadBlob(b, nm); }, "image/png"); }
  catch (e) { toast("Report failed: " + e.message, "OK", () => { $("toast").style.display = "none"; }); }
}
async function reportPDF() {
  try {
    // print on a light background: switch the theme while the report is drawn
    const old = document.documentElement.dataset.theme;
    if (old !== "light") { document.documentElement.dataset.theme = "light"; draw(); renderNetwork(); if (typeof drawLattice === "function") drawLattice(); }
    let cv; try { cv = await buildReportCanvas(); } finally { if (old !== "light") { document.documentElement.dataset.theme = old; draw(); renderNetwork(); if (typeof drawLattice === "function") drawLattice(); } }
    const url = cv.toDataURL("image/png");
    const fr = document.createElement("iframe"); fr.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0"; document.body.appendChild(fr);
    const d = fr.contentDocument; d.open();
    d.write(`<!doctype html><title>Case report</title><style>@page{size:A4 portrait;margin:10mm}html,body{margin:0;background:#fff}img{width:100%;display:block}</style><img src="${url}">`);
    d.close();
    fr.contentWindow.onload = null;
    setTimeout(() => { fr.contentWindow.focus(); fr.contentWindow.print(); setTimeout(() => fr.remove(), 60000); }, 300);
  } catch (e) { toast("Report failed: " + e.message, "OK", () => { $("toast").style.display = "none"; }); }
}
$("btnReportPng").onclick = reportPNG;
$("btnReportPdf").onclick = reportPDF;
