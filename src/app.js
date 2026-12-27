"use strict";
const E = DCLineEngine;
const $ = (id) => document.getElementById(id);
$("ver").textContent = "v" + E.ENGINE_VERSION;

// ------------------------------------------------------------------ theme
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem("dcl-theme", t); } catch (e) { /* file:// without storage */ }
  $("themeBtn").innerHTML = t === "dark" ? ICON_SUN : ICON_MOON;
  $("themeBtn").title = t === "dark" ? "Switch to light theme" : "Switch to dark theme";
  const mt = document.querySelector('meta[name="theme-color"]'); if (mt) mt.content = cssv("--side-bg"); // same color as the header
  draw(); renderNetwork();
}
const ICON_SUN = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`;
const ICON_MOON = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11z"/></svg>`;
$("helpBtn").onclick = () => $("help").showModal();
// help: contents list built from the chapter (h4) and sub-chapter (h5) headings
(() => {
  const toc = $("helpToc"), body = $("helpBody"); if (!toc || !body) return;
  const hs = [...body.querySelectorAll("h4[id], h5[id]")];
  toc.innerHTML = hs.map((h) => `<a href="#${h.id}" class="${h.tagName === "H4" ? "l1" : "l2"}" data-id="${h.id}">${h.textContent}</a>`).join("");
  toc.addEventListener("click", (e) => { const a = e.target.closest("a"); if (!a) return; e.preventDefault(); const h = $(a.dataset.id); const sc = getComputedStyle(body).overflowY === "auto" ? body : body.parentElement; sc.scrollTo({ top: h.offsetTop - sc.offsetTop - 8 + (sc === body ? 0 : 0), behavior: "smooth" }); });
  body.addEventListener("scroll", () => { let cur = hs[0]; for (const h of hs) if (h.offsetTop - body.offsetTop - 30 <= body.scrollTop) cur = h; toc.querySelectorAll("a").forEach((a) => a.classList.toggle("on", a.dataset.id === cur.id)); });
})();
$("helpClose").onclick = () => $("help").close();
$("help").addEventListener("click", (ev) => { if (ev.target === $("help")) $("help").close(); });
$("themeBtn").onclick = () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
const cssv = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

// ------------------------------------------------------------------ tabs
$("tabs").querySelectorAll("button").forEach((b) => b.onclick = () => {
  $("tabs").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
  const isP = b.dataset.t === "params";
  document.body.classList.toggle("show-params", isP);
  if (!isP) document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("on", t.id === "tab-" + b.dataset.t));
  if (b.dataset.t === "an") { anDefaults(); if (!PV && !autoPreviewed && CASES.length && !$("btnPreview").disabled) { autoPreviewed = true; $("btnPreview").click(); } else runAnalysis(); }
  if (b.dataset.t === "wave") { draw(); if (!PV && !autoPreviewed && CASES.length && !$("btnPreview").disabled) { autoPreviewed = true; $("btnPreview").click(); } }
});
// leaving the phone layout while "Parameters" is the active tab: go back to Network
matchMedia("(min-width:901px)").addEventListener("change", (e) => { if (e.matches && document.body.classList.contains("show-params")) $("tabs").querySelector('[data-t="net"]').click(); });

// ------------------------------------------------------------------ parameter panel
const fsTxt = (f) => (f >= 1e6 ? f / 1e6 + " MHz" : f / 1e3 + " kHz");
const PANEL = [
  ["System", false, [
    ["voltage_kv", "Voltage", "kV"], ["frequency_hz", "Frequency", "Hz"],
    ["phase_sequence", "Phase sequence", "", ["ABC", "ACB"]]], (p) => `${p.voltage_kv} kV, ${p.frequency_hz} Hz`],
  ["Local source", false, [
    ["local_v_pu", "Voltage", "pu"], ["local_angle_deg", "Angle", "°"],
    ["local_mva", "Short-circuit power", "MVA"], ["local_z0_z1", "Z0/Z1", ""],
    ["local_xr", "X/R (Z1)", ""], ["local_xr0", "X/R (Z0)", ""]], (p) => `${p.local_mva} MVA, X/R ${p.local_xr} / ${p.local_xr0}`],
  ["Remote source", false, [
    ["remote_v_pu", "Voltage", "pu"], ["remote_angle_deg", "Angle", "°"],
    ["remote_mva", "Short-circuit power", "MVA"], ["remote_z0_z1", "Z0/Z1", ""],
    ["remote_xr", "X/R (Z1)", ""], ["remote_xr0", "X/R (Z0)", ""]], (p) => `${p.remote_mva} MVA, X/R ${p.remote_xr} / ${p.remote_xr0}`],
  ["Line", false, [
    ["line_length_km", "Length", "km"], ["#linesrc"],
    ["line_model", "Line model", "", [["constant", "Constant parameter (Bergeron)"], ["fd", "Frequency dependent (needs tower geometry)"]]],
    ["r1_ohm_km", "R1", "Ω/km"], ["x1_ohm_km", "X1", "Ω/km"],
    ["r0_ohm_km", "R0", "Ω/km"], ["x0_ohm_km", "X0", "Ω/km"],
    ["r0m_ohm_km", "R0M (mutual)", "Ω/km"], ["x0m_ohm_km", "X0M (mutual)", "Ω/km"],
    ["g1_us_km", "G1 (leakage)", "µS/km"], ["b1_us_km", "B1 (C1)", "µS/km"],
    ["g0_us_km", "G0 (leakage)", "µS/km"], ["b0_us_km", "B0 (C0)", "µS/km"],
    ["g0m_us_km", "G0M (inter-circuit)", "µS/km"], ["b0m_us_km", "B0M (inter-circuit)", "µS/km"],
    ["#lineinfo"]], (p) => `${p.line_length_km} km${p.line_input === "sequence" ? "" : ", tower geometry"}${p.line_model === "fd" ? ", FD" : ""}`],
  ["Base case", true, [
    ["scenario", "Operation scenario", "", Object.entries(E.SCENARIOS)],
    ["angle_reference", "Angle reference", "", [["faulted_phase", "Faulted phase at fault point"], ["bus_A", "Phase A at local bus"]]],
    ["#sub", "Fault 1"],
    ["fault_circuit", "Faulted circuit", "", [["L1", "L1 (recorded circuit)"], ["L2", "L2 (parallel circuit)"], ["L1L2", "Inter-circuit L1L2"]]],
    ["fault_type", "Fault type", "", E.FAULT_TYPES],
    ["fault_resistance", "Fault resistance", "Ω"],
    ["fault_location_km", "Fault location", "km", "loc"],
    ["inception_angle_deg", "Switching angle", "°"],
    ["fault_model", "Fault model", "", [["linear", "Linear (Rf)"], ["arc", "Arcing fault (dynamic arc + Rf)"], ["hif", "High-impedance fault (Emanuel)"]]],
    ["fault_persistence", "Fault persistence", "", [["permanent", "Permanent"], ["transient", "Transient (clears once isolated)"]]],
    ["#f2"],
    ["fault2_circuit", "Faulted circuit", "", [["L1", "L1 (recorded circuit)"], ["L2", "L2 (parallel circuit)"], ["L1L2", "Inter-circuit L1L2"]]],
    ["fault2_type", "Fault type", "", E.FAULT_TYPES],
    ["fault2_resistance", "Fault resistance", "Ω"],
    ["fault2_location_km", "Fault location", "km"],
    ["fault2_delay_ms", "Delay after fault 1", "ms"],
    ["fault2_model", "Fault model", "", [["linear", "Linear (Rf)"], ["arc", "Arcing fault (dynamic arc + Rf)"], ["hif", "High-impedance fault (Emanuel)"]]],
    ["fault2_persistence", "Fault persistence", "", [["permanent", "Permanent"], ["transient", "Transient (clears once isolated)"]]]],
    (p) => `${p.fault_type}${onTxt(p.fault_circuit)}, ${p.fault_resistance} Ω, ${p.inception_angle_deg}°${p.fault_model !== "linear" ? ", " + p.fault_model : ""}${p.fault2_type !== "none" ? " + F2 " + p.fault2_type + onTxt(p.fault2_circuit) : ""}`],
  ["Breakers and auto-reclose", false, [
    ["cb_trip", "Trip", "", [["none", "No tripping"], ["both", "Both ends"], ["local", "Local end only"], ["remote", "Remote end only"]]],
    ["cb_poles", "Poles", "", [["three", "Three-pole"], ["single", "Single-pole for 1-ph faults"]]],
    ["cb_trip_local_ms", "Local trip after fault", "ms"], ["cb_trip_remote_ms", "Remote trip after fault", "ms"],
    ["ar_mode", "Auto-reclose", "", [["none", "Off"], ["reclose", "One shot"]]], ["ar_dead_ms", "Dead time", "ms"],
    ["cb_retrip_ms", "Re-trip after reclose", "ms"], ["fault_deion_ms", "Fault de-ionisation", "ms"]],
    (p) => (p.cb_trip === "none" ? "no tripping" : `${p.cb_trip}${p.ar_mode === "reclose" ? ", AR " + p.ar_dead_ms + " ms" : ""}`)],
  ["Series compensation", false, [
    ["sc_location", "Capacitors at", "", [["none", "None"], ["both", "Both ends"], ["local", "Local end"], ["remote", "Remote end"]]],
    ["sc_comp_pct", "Compensation of X1", "%"], ["sc_mov", "MOV protection", "", [["on", "On"], ["off", "Off"]]],
    ["sc_rated_ka", "Capacitor rated current", "kA"], ["sc_mov_pu", "MOV protective level", "pu"]],
    (p) => (p.sc_location === "none" ? "none" : `${p.sc_comp_pct} %, ${p.sc_location}`)],
  ["Arc and high-impedance fault", false, [
    ["#subx", "Arcing fault", "arcHd"],
    ["arc_length_m", "Arc length", "m"], ["arc_gradient_v_m", "Arc voltage gradient", "V/m"], ["arc_tau_ms", "Arc time constant", "ms"],
    ["#subx", "High-impedance fault", "hifHd"],
    ["hif_vp_kv", "HIF positive threshold", "kV"], ["hif_vn_kv", "HIF negative threshold", "kV"],
    ["hif_rp_ohm", "HIF positive R", "Ω"], ["hif_rn_ohm", "HIF negative R", "Ω"],
    ["hif_var_pct", "HIF R variation", "%"], ["hif_seed", "Random seed", ""]],
    (p) => { const m = faultModels(p), t = []; if (m.has("arc")) t.push(`arc ${p.arc_length_m} m`); if (m.has("hif")) t.push(`HIF ${p.hif_rp_ohm} Ω`); return t.join(", "); }],
  ["Current transformer", false, [
    ["ct_primary", "CT primary", "A"], ["ct_secondary", "CT secondary", "A"], ["#ratio", "ctRatio"],
    ["ct_model", "CT model", "", [["ideal", "Ideal"], ["saturating", "Saturating core"]]], ["ct_vs_v", "CT saturation voltage", "V"],
    ["ct_burden_ohm", "CT secondary burden", "Ω"], ["ct_s", "Saturation exponent S", ""], ["ct_remanence_pu", "Remanent flux", "pu"]],
    (p) => `${p.ct_primary}/${p.ct_secondary} A, ${p.ct_model === "ideal" ? "ideal" : `saturating, Vs ${p.ct_vs_v} V`}`],
  ["Voltage transformer", false, [
    ["vt_primary", "VT primary", "V"], ["vt_secondary", "VT secondary", "V"], ["#ratio", "vtRatio"],
    ["vt_model", "VT model", "", [["ideal", "Ideal"], ["cvt", "Capacitor VT (CVT)"]]], ["cvt_ce_nf", "CVT C1 + C2", "nF"],
    ["cvt_vint_kv", "CVT intermediate voltage", "kV"], ["cvt_burden_va", "CVT burden", "VA"]],
    (p) => `${g3(p.vt_primary / 1e3)} kV/${p.vt_secondary} V, ${p.vt_model === "ideal" ? "ideal" : "CVT"}`],
  ["Recorder", false, [
    ["aa_filter", "Anti-alias filter", "", [["none", "None"], ["butter2", "Butterworth 2nd order"], ["butter4", "Butterworth 4th order"]]],
    ["aa_fc_hz", "Cut-off (0 = auto)", "Hz"], ["rec_decimate", "Recorder rate = fs ÷", ""], null,
    ["adc_bits", "ADC resolution (0 = off)", "bit"], ["noise_snr_db", "Noise SNR (0 = off)", "dB"],
    ["adc_v_fs_pu", "ADC full scale, V", "pu"], ["adc_i_fs_pu", "ADC full scale, I", "× CT"], ["noise_seed", "Noise seed", ""]],
    (p) => { const t = []; if (p.aa_filter !== "none") t.push("AA"); if (p.rec_decimate > 1) t.push("÷" + p.rec_decimate); if (p.adc_bits > 0) t.push(p.adc_bits + " bit"); if (p.noise_snr_db > 0) t.push(p.noise_snr_db + " dB"); return t.length ? t.join(", ") : "ideal"; }],
  ["Recording", true, [
    ["duration_ms", "Duration", "ms"], ["prefault_pct", "Prefault", "%"],
    ["sampling_rate_hz", "Sampling rate", "Hz", "fs"], ["oversample", "Internal oversampling", "×"],
    ["ends", "Record at", "", "ends"],
    ["channels", "Channels to record", "", "channels"],
    ["comtrade_format", "COMTRADE data format", "", [["ascii", "ASCII"], ["binary", "Binary 16-bit"], ["binary32", "Binary 32-bit (2013 only)"], ["float32", "Float 32 (2013 only)"]]],
    ["comtrade_rev", "Standard revision", "", [["2013", "2013 (latest)"], ["1999", "1999"]]],
    ["comtrade_layout", "File layout", "", [["cff", "Single .cff file (2013)"], ["cfg_dat", ".cfg + .dat pair"]]],
    ["station_name", "Station name", ""]], (p) => `${fsTxt(p.sampling_rate_hz)}, ${E.selectedChannels(p).length} ch, ${p.comtrade_layout === "cff" ? ".cff" : ".cfg/.dat"}`],
];
const FULL = new Set(["line_model", "channels", "fault_circuit", "fault_model", "fault_persistence", "fault2_circuit", "fault2_model", "fault2_persistence", "cb_trip", "cb_poles", "sc_location", "scenario", "angle_reference", "ends", "in_channel", "comtrade_format", "comtrade_layout", "station_name"]);
const FS_OPTIONS = [10000, 20000, 50000, 100000, 200000, 250000, 500000, 1000000, 2000000];
const chev = `<svg class="chev" width="10" height="10" viewBox="0 0 10 10"><path d="M3 1l4 4-4 4" stroke="currentColor" stroke-width="1.6" fill="none"/></svg>`;

const SIDE_HD = `<div class="side-hd"><span class="t">Parameters</span>`
  + `<button class="ib" id="sidePin" title="Pin: keep the panel open" aria-label="Pin panel"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6l-1 6 3 3v2H7v-2l3-3z"/><path d="M12 14v7"/></svg></button>`
  + `<button class="ib" id="sideClose" title="Hide panel" aria-label="Hide panel"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg></button></div>`;

// Capitalise each word of a label; symbols, units and words with digits or capitals stay as written
// Title case for labels, headings, buttons and table headers (not sentences): each word capitalised,
// except short joining words (and, of, the ...), units and symbols (kV, ms, µs, fs, pu, db4 ...)
const TC_MINOR = new Set(["a", "an", "and", "or", "of", "the", "to", "at", "in", "on", "for", "with", "from", "by", "as", "per", "into", "via", "than", "nor", "but", "off"]);
const TC_KEEP = new Set(["fs", "x", "y", "pu", "ph", "km", "ms", "mm", "kv", "kva", "mva", "mvar", "hz", "khz", "mhz", "ohm", "s", "m", "nf", "va", "bit", "dt", "vs"]);
const tc = (t) => String(t).replace(/(^|[\s(\/-])([a-z][a-z'’]*)(?![A-Z0-9])/g, (m, a, w, off) => (TC_KEEP.has(w) || (off > 0 && a !== "(" && TC_MINOR.has(w)) ? m : a + w[0].toUpperCase() + w.slice(1)));
const TC_SEL = "button, h1, h2, h3, th, option, summary .t, .ph .t, .ph-end .lab, .k, .subhd, tr.grp td, td.lbl, .seg button, label.on, .chips label, svg text.ttl, svg text.lbl, .legend span, .tabs button, .lab, h1 span, td.lbl label, .swc-hd b, label.f > span, label.f, summary.small";
const isSentence = (t) => /[.!?]\s|[.!?]$|[:;]/.test(t.trim()) || t.trim().length > 60;
function capsIn(root) {
  if (!root || root.nodeType !== 1) return;
  const els = root.matches && root.matches(TC_SEL) ? [root] : [];
  els.push(...root.querySelectorAll(TC_SEL));
  for (const el of els) {
    if (el.closest("#helpBody, #log, .lineinfo, textarea, .sum, .mono") || el.id === "locPct") continue;
    for (const n of el.childNodes) {
      if (n.nodeType !== 3 || !/[a-z]/.test(n.data) || isSentence(n.data)) continue;
      const v = tc(n.data); if (v !== n.data) n.data = v;
    }
  }
}
new MutationObserver((ms) => { for (const m of ms) m.addedNodes.forEach((n) => capsIn(n.nodeType === 3 ? n.parentElement : n)); }).observe(document.documentElement, { childList: true, subtree: true });
document.addEventListener("DOMContentLoaded", () => capsIn(document.body));
setTimeout(() => capsIn(document.body), 0);
function makeField(f) {
  const [key, label, unit, opts] = f;
  const lab = document.createElement("label");
  lab.className = "f" + (FULL.has(key) ? " full" : "") + (key.startsWith("fault2_") ? " f2f" : "");
  lab.innerHTML = `<span>${tc(label)}</span>`;
  let el;
  if (opts === "fs" || opts === "loc") {
    el = document.createElement("input"); el.type = "number"; el.step = "any";
    if (opts === "fs") { el.setAttribute("list", "fsList"); el.min = "1000"; }
  } else if (opts === "ends") {
    el = document.createElement("div"); el.className = "chips";
    el.innerHTML = `<label><input type="checkbox" value="local"> Local end</label><label><input type="checkbox" value="remote"> Remote end</label>`;
    el.querySelectorAll("input").forEach((c) => c.addEventListener("change", () => { syncChips(el); onChange(); }));
  } else if (opts === "channels") {
    el = document.createElement("div"); el.className = "chips chgrid";
    const rows = [["Bus Voltage", ["VA", "VB", "VC", null]], ["Line Voltage", ["VAl", "VBl", "VCl", null]], ["Line L1 Current", ["IA", "IB", "IC", "IN"]], ["Line L2 Current", ["IAp", "IBp", "ICp", "INp"]],
      ["Fault Voltage", ["VFA", "VFB", "VFC", null]], ["Fault Current", ["IFA", "IFB", "IFC", null]], ["Capacitor Voltage", ["VSCA", "VSCB", "VSCC", null]], ["MOV Current", ["IMOVA", "IMOVB", "IMOVC", null]]];
    el.innerHTML = `<span></span><b>A</b><b>B</b><b>C</b><b>N</b>` + rows.map(([g, ids]) => `<span class="cgl">${g}</span>` + ids.map((id, k) => (id
      ? `<label title="${id}: ${(E.CHANNEL_INFO.find((c) => c[0] === id) || [])[1]}"><input type="checkbox" value="${id}"> ${"ABCN"[k]}</label>` : "<i></i>")).join("")).join("");
    el.querySelectorAll("input").forEach((c) => c.addEventListener("change", () => { syncChips(el); onChange(); }));
  } else if (Array.isArray(opts)) {
    el = document.createElement("select");
    for (const o of opts) { const op = document.createElement("option"); if (Array.isArray(o)) { op.value = o[0]; op.textContent = o[1]; } else { op.value = op.textContent = o; } el.appendChild(op); }
    el.addEventListener("change", onChange);
  } else if (key === "station_name" || key === "geo_phase_xy" || key === "geo_ew_xy") { el = document.createElement("input"); el.type = "text"; el.spellcheck = false; }
  else { el = document.createElement("input"); el.type = "number"; el.step = "any"; }
  el.id = "p_" + key; el.dataset.key = key;
  if (el.tagName !== "DIV") el.addEventListener("input", onChange);
  if (el.tagName === "DIV") lab.appendChild(el);
  else {
    const w = document.createElement("div"); w.className = "in"; w.appendChild(el);
    if (unit) { const u = document.createElement("em"); u.textContent = unit; w.appendChild(u); }
    lab.appendChild(w);
  }
  if (opts === "loc") { const h = document.createElement("span"); h.className = "hint2"; h.id = "locPct"; lab.appendChild(h); }
  return lab;
}
function syncF2() {
  const on = $("f2on").checked;
  $("f2txt").textContent = on ? "On" : "Off";
  document.querySelectorAll(".f2f").forEach((el) => { el.style.display = on ? "" : "none"; });
}

let lastGrp = null; try { lastGrp = localStorage.getItem("plas-last-group"); } catch (e) { /* no storage */ }
function buildPanel() {
  const root = $("params"); root.innerHTML = SIDE_HD + `<div class="msg-err side-err" id="paramErr"></div>`;
  PANEL.forEach(([title, open, fields], gi) => {
    const d = document.createElement("details");
    d.className = "grp"; d.dataset.title = title; d.open = !PANEL.some((x) => x[0] === lastGrp) ? title === "Base case" : lastGrp === title;
    d.addEventListener("toggle", () => { if (d.open) { try { localStorage.setItem("plas-last-group", title); } catch (e) { /* no storage */ } } });
    d.innerHTML = `<summary>${chev}<span class="t">${title}</span><span class="sumv" id="sum_${gi}"></span></summary><div class="body"><div class="grid"></div></div>`;
    const g = d.querySelector(".grid");
    for (const f of fields) {
      if (!f) { g.appendChild(document.createElement("div")); continue; }
      if (f[0] === "#subx") { const h = document.createElement("div"); h.className = "subhd full"; h.id = f[2]; h.textContent = tc(f[1]); g.appendChild(h); continue; }
      if (f[0] === "#sub") { const h = document.createElement("div"); h.className = "subhd full"; h.textContent = f[1]; g.appendChild(h); continue; }
      if (f[0] === "#f2") {
        const h = document.createElement("div"); h.className = "subhd full";
        h.innerHTML = `<span>Fault 2</span><label class="sw" title="Second fault on or off"><input type="checkbox" id="f2on"><i></i><b id="f2txt">Off</b></label>`;
        h.querySelector("input").addEventListener("change", () => { syncF2(); onChange(); });
        g.appendChild(h); continue;
      }
      if (f[0] === "#linesrc") {
        const lab = document.createElement("div"); lab.className = "f";
        lab.innerHTML = `<span>${tc("Line data")}</span><div class="seg wide" id="lineSrcSeg"><button type="button" data-v="sequence">${tc("Direct entry")}</button><button type="button" data-v="geometry">${tc("Tower geometry")}</button></div>
          <select id="p_line_input" data-key="line_input" hidden><option value="sequence"></option><option value="geometry_transposed"></option><option value="geometry_untransposed"></option></select>`;
        lab.querySelector('[data-v="sequence"]').onclick = () => { $("p_line_input").value = "sequence"; onChange(); };
        lab.querySelector('[data-v="geometry"]').onclick = () => openGeo();
        g.appendChild(lab); continue;
      }
      if (f[0] === "#ratio") { const h = document.createElement("div"); h.className = "lineinfo full"; h.id = f[1]; g.appendChild(h); continue; }
      if (f[0] === "#lineinfo") { const h = document.createElement("div"); h.className = "lineinfo full"; h.id = "lineInfo"; g.appendChild(h); continue; }
      g.appendChild(makeField(f));
    }
    root.appendChild(d);
  });
  buildGeoDialog();
  $("p_fault2_type").value = "BG";
  const dl = document.createElement("datalist"); dl.id = "fsList";
  for (const f of FS_OPTIONS) { const o = document.createElement("option"); o.value = f; o.label = fsTxt(f); dl.appendChild(o); }
  root.appendChild(dl);
  const btns = document.createElement("div");
  btns.className = "side-actions";
  btns.innerHTML = `<button id="btnLoad" title="Load a settings.json file">Load</button><button id="btnSave" title="Save the parameters and sweep as settings.json">Save</button><button id="btnDefaults" style="margin-left:auto">Reset defaults</button><input type="file" id="fileLoad" accept=".json,application/json" style="display:none">`;
  root.appendChild(btns);
  $("btnDefaults").onclick = () => applySettings({ base: {}, sweep: {} });
  $("btnSave").onclick = () => downloadBlob(new Blob([JSON.stringify(collectSettings(), null, 2)], { type: "application/json" }), "settings.json");
  $("btnLoad").onclick = () => $("fileLoad").click();
  $("fileLoad").onchange = async (ev) => {
    const f = ev.target.files[0]; if (!f) return;
    try { applySettings(JSON.parse(await f.text())); log(`Loaded settings from ${f.name}`, "ok"); }
    catch (e) { log("Could not load settings: " + e.message, "e"); }
    ev.target.value = "";
  };
}
function syncChips(el) { el.querySelectorAll("label").forEach((l) => l.classList.toggle("on", l.querySelector("input").checked)); }
// the fault type list follows the faulted circuit: L1 and L2 share the usual 11 types, inter-circuit L1L2 has 9
const faultTypesFor = (circuit) => (circuit === "L1L2" ? E.INTER_TYPES : E.FAULT_TYPES);
const onTxt = (c) => (c === "L2" ? " on L2" : c === "L1L2" ? " L1–L2" : "");
function setTypeOpts(pre, circuit) {
  const el = $(`p_${pre}_type`); if (!el) return;
  const want = faultTypesFor(circuit), have = [...el.options].map((o) => o.value);
  if (have.join() === want.join()) return;
  const cur = el.value;
  el.innerHTML = want.map((t) => `<option value="${t}">${t}</option>`).join("");
  el.value = want.includes(cur) ? cur : want[0];
}
function syncFaultTypes() { setTypeOpts("fault", $("p_fault_circuit").value); setTypeOpts("fault2", $("p_fault2_circuit").value); }
function setPanelValues(p) {
  setTypeOpts("fault", p.fault_circuit); setTypeOpts("fault2", p.fault2_circuit);
  for (const key of Object.keys(E.DEFAULTS)) {
    const el = $("p_" + key); if (!el) continue;
    if (key === "ends") { const ends = String(p.ends).split(",").map((s) => s.trim()); el.querySelectorAll("input").forEach((c) => { c.checked = ends.includes(c.value); }); syncChips(el); }
    else if (key === "channels") { const ch = E.selectedChannels(p); el.querySelectorAll("input").forEach((c) => { c.checked = ch.includes(c.value); }); syncChips(el); }
    else if (key === "fault2_type") { if (p.fault2_type !== "none") el.value = p.fault2_type; }
    else el.value = String(p[key]);
  }
  if ($("f2on")) { $("f2on").checked = p.fault2_type !== "none"; syncF2(); }
  if ($("geoDlg")) geoFromHidden();
}
function readPanel() {
  const base = {}; const errs = [];
  for (const key of Object.keys(E.DEFAULTS)) {
    const el = $("p_" + key); if (!el) continue;
    if (key === "ends") {
      const v = [...el.querySelectorAll("input:checked")].map((c) => c.value);
      if (!v.length) errs.push("Pick at least one recording end");
      base.ends = v.join(",") || "local";
    } else if (key === "channels") {
      const v = [...el.querySelectorAll("input:checked")].map((c) => c.value);
      if (!v.length) errs.push("Pick at least one channel");
      base.channels = v.join(",");
    } else if (key === "comtrade_rev") base[key] = Number(el.value);
    else if (el.tagName === "SELECT" || el.type === "text" || el.type === "hidden") base[key] = el.value;
    else {
      const x = Number(el.value); const bad = el.value === "" || !isFinite(x);
      el.parentElement.classList.toggle("bad", bad); if (bad) errs.push(`${key} is not a number`);
      base[key] = x;
    }
  }
  if ($("f2on") && !$("f2on").checked) base.fault2_type = "none";
  return { base, errs };
}

// ------------------------------------------------------------------ dependent settings
function faultModels(b) { const m = new Set([b.fault_model]); if (b.fault2_type !== "none") m.add(b.fault2_model); return m; }
const DEPS = {
  sc_comp_pct: (b) => b.sc_location !== "none", sc_mov: (b) => b.sc_location !== "none", sc_rated_ka: (b) => b.sc_location !== "none",
  sc_mov_pu: (b) => b.sc_location !== "none" && b.sc_mov === "on",
  ct_vs_v: (b) => b.ct_model === "saturating", ct_burden_ohm: (b) => b.ct_model === "saturating", ct_s: (b) => b.ct_model === "saturating", ct_remanence_pu: (b) => b.ct_model === "saturating",
  cvt_ce_nf: (b) => b.vt_model === "cvt", cvt_vint_kv: (b) => b.vt_model === "cvt", cvt_burden_va: (b) => b.vt_model === "cvt",
  aa_fc_hz: (b) => b.aa_filter !== "none", adc_v_fs_pu: (b) => b.adc_bits > 0, adc_i_fs_pu: (b) => b.adc_bits > 0, noise_seed: (b) => b.noise_snr_db > 0,
};
const ARC_KEYS = ["arc_length_m", "arc_gradient_v_m", "arc_tau_ms"], HIF_KEYS = ["hif_vp_kv", "hif_vn_kv", "hif_rp_ohm", "hif_rn_ohm", "hif_var_pct", "hif_seed"];
function applyDeps(b) {
  // grey out settings that have no effect with the current choices (their values are kept)
  for (const [k, on] of Object.entries(DEPS)) { const el = $("p_" + k); if (!el) continue; const en = !!on(b); el.disabled = !en; el.closest(".f").classList.toggle("dim", !en); }
  // arc / HIF settings: only for the models in use; the group is hidden when every fault is linear
  const m = faultModels(b), arc = m.has("arc"), hif = m.has("hif");
  ARC_KEYS.forEach((k) => { $("p_" + k).closest(".f").style.display = arc ? "" : "none"; });
  HIF_KEYS.forEach((k) => { $("p_" + k).closest(".f").style.display = hif ? "" : "none"; });
  $("arcHd").style.display = $("hifHd").style.display = arc && hif ? "" : "none";
  $("p_arc_length_m").closest("details").style.display = arc || hif ? "" : "none";
  // CT and VT ratios
  const rt = (a, b) => (a > 0 && b > 0 ? `${Number((a / b).toPrecision(6)).toLocaleString()} : 1` : "–");
  $("ctRatio").innerHTML = `CT Ratio <b>${rt(b.ct_primary, b.ct_secondary)}</b> (${b.ct_primary} / ${b.ct_secondary} A)`;
  $("vtRatio").innerHTML = `VT Ratio <b>${rt(b.vt_primary, b.vt_secondary)}</b> (${g3(b.vt_primary / 1e3)} kV / ${b.vt_secondary} V)`;
}

// ------------------------------------------------------------------ tower geometry pop-up
const PH_NAMES = ["A1", "B1", "C1", "A2", "B2", "C2"];
const GEO_COND = [["geo_bundle", "Sub-conductors per bundle", ""], ["geo_bundle_spacing_m", "Bundle spacing", "m"],
  ["geo_cond_diam_mm", "Conductor diameter", "mm"], ["geo_cond_r_ohm_km", "Conductor AC resistance", "Ω/km"],
  ["geo_cond_gmr_ratio", "Conductor GMR / radius", ""], ["geo_sag_m", "Phase conductor sag", "m"]];
const GEO_EW = [["geo_ew_bundle", "Sub-conductors per bundle", ""], ["geo_ew_bundle_spacing_m", "Bundle spacing", "m"],
  ["geo_ew_diam_mm", "Earth wire diameter", "mm"], ["geo_ew_r_ohm_km", "Earth wire resistance", "Ω/km"],
  ["geo_ew_gmr_ratio", "Earth wire GMR / radius", ""], ["geo_ew_sag_m", "Earth wire sag", "m"]];
// Tower library: typical double-circuit towers (vertical, two circuits side by side). These dimensions are
// typical values for each voltage class, not one utility's drawing; conductor data are from common ACSR data
// sheets (AC resistance at about 75 °C). Check them against the real tower before relying on the results.
const ACSR = { Panther: [21.0, 0.165], Zebra: [28.62, 0.082], Moose: [31.77, 0.068], Bersimis: [35.1, 0.054] };
const TOWERS = [
  ["t132", "132 kV, Single Panther, 1 Earth Wire", [[-3.6, 24.0], [-4.2, 20.1], [-3.6, 16.2]], [[0, 28.6]], ["Panther", 1, 0, 6], [10.98, 3.0, 4]],
  ["t220", "220 kV, Single Zebra, 1 Earth Wire", [[-4.9, 31.0], [-5.4, 25.6], [-4.9, 20.2]], [[0, 36.5]], ["Zebra", 1, 0, 9], [10.98, 3.0, 6]],
  ["t400t", "400 kV, Twin Moose, 2 Earth Wires", [[-7.5, 38], [-9.5, 29], [-7.5, 20]], [[-6, 47], [6, 47]], ["Moose", 2, 0.45, 12], [16, 0.36, 8]],
  ["t400q", "400 kV, Quad Moose, 2 Earth Wires (App Default)", [[-7.5, 38], [-9.5, 29], [-7.5, 20]], [[-6, 47], [6, 47]], ["Moose", 4, 0.45, 12], [16, 0.36, 8]],
  ["t500", "500 kV, Quad Bersimis, 2 Earth Wires", [[-8.5, 44], [-11.0, 33], [-8.5, 22]], [[-8, 54], [8, 54]], ["Bersimis", 4, 0.457, 14], [16, 0.36, 10]],
];
function applyTower(id) {
  const t = TOWERS.find((x) => x[0] === id); if (!t) return;
  const [, , ph, ew, [cond, nb, sp, sag], [ewd, ewr, ewsag]] = t;
  ph.forEach(([x, y], i) => { $("gph_x" + i).value = x; $("gph_y" + i).value = y; $("gph_x" + (i + 3)).value = -x; $("gph_y" + (i + 3)).value = y; });
  ew.forEach(([x, y], i) => { $("gew_x" + i).value = x; $("gew_y" + i).value = y; });
  const set = (k, v) => { const el = $("p_" + k); if (el) el.value = v; };
  set("geo_bundle", nb); set("geo_bundle_spacing_m", sp || 0.45); set("geo_cond_diam_mm", ACSR[cond][0]); set("geo_cond_r_ohm_km", ACSR[cond][1]); set("geo_cond_gmr_ratio", 0.81); set("geo_sag_m", sag);
  set("geo_ew_bundle", 1); set("geo_ew_diam_mm", ewd); set("geo_ew_r_ohm_km", ewr); set("geo_ew_gmr_ratio", 0.5); set("geo_ew_sag_m", ewsag);
  setEwCount(ew.length); geoToHidden(); syncPhasing(); geoCalc();
}
// phase arrangement: order of the L2 phases from top to bottom, relative to L1 (positions stay, phases move)
const PHASINGS = [["ABC", "Like Phasing"], ["CBA", "Reverse Phasing"], ["BCA", ""], ["CAB", ""], ["ACB", ""], ["BAC", ""]];
const orderOf = (k0) => [0, 1, 2].map((k) => ({ n: "ABC"[k], x: Number($("gph_x" + (k0 + k)).value), y: Number($("gph_y" + (k0 + k)).value) })).sort((a, b) => b.y - a.y || Math.abs(a.x) - Math.abs(b.x));
function syncPhasing() {
  const l1 = orderOf(0).map((o) => o.n).join(""), l2 = orderOf(3).map((o) => o.n).join("");
  // express L2 relative to L1 read as A B C from the top
  const rel = l2.split("").map((n) => "ABC"[l1.indexOf(n)]).join("");
  const sel = $("geoPhasing"); if (!sel) return;
  sel.innerHTML = PHASINGS.map(([o, t]) => `<option value="${o}">${l1} / ${o.split("").map((n) => l1["ABC".indexOf(n)]).join("")}${t ? " (" + tc(t) + ")" : ""}</option>`).join("");
  sel.value = rel;
}
function applyPhasing(rel) {
  const l1 = orderOf(0).map((o) => o.n).join(""), pos = orderOf(3).map((o) => [o.x, o.y]);
  // rel[k] is the phase (in L1's top-to-bottom naming) placed at the k-th L2 position from the top
  rel.split("").forEach((r, k) => { const ph = l1["ABC".indexOf(r)], i = 3 + "ABC".indexOf(ph); $("gph_x" + i).value = pos[k][0]; $("gph_y" + i).value = pos[k][1]; });
  geoToHidden(); geoCalc();
}
let geoSnap = null;
function buildGeoDialog() {
  let dlg = $("geoDlg"); if (dlg) dlg.remove();
  dlg = document.createElement("dialog"); dlg.id = "geoDlg"; dlg.className = "dlg";
  const xyIn = (id) => `<div class="in"><input type="number" step="any" id="${id}"><em>m</em></div>`;
  dlg.innerHTML = `<div class="hd"><h3>${tc("Tower geometry")}</h3><span class="muted small">Both circuits on one tower. Heights are at the tower; sag is applied as 2/3 of the sag.</span><button class="ib" id="geoX" style="margin-left:auto" aria-label="Close" title="Cancel">✕</button></div>
  <div class="bd">
    <div class="geo-top"><label class="sw big"><input type="checkbox" id="geoTransp"><i></i><b>${tc("Transposed")}</b></label>
      <span class="hint2" id="geoTranspHint"></span></div>
    <div class="geo-lib">
      <label class="f"><span>${tc("Tower type")}</span><div class="in"><select id="geoTower"><option value="">${tc("Custom")}</option>${TOWERS.map((t) => `<option value="${t[0]}">${t[1]}</option>`).join("")}</select></div></label>
      <label class="f"><span>${tc("Phase arrangement")} (L1 / L2, ${tc("top to bottom")})</span><div class="in"><select id="geoPhasing"></select></div></label>
      <span class="hint2 full">Tower types use typical dimensions for each voltage class and ACSR conductor data, not a specific utility's drawing. Check them against your tower. Phase arrangement moves the L2 phases between the L2 positions.</span>
    </div>
    <div class="geo-cols">
      <section><h4>${tc("Phase conductor positions")}</h4>
        <table class="xy"><thead><tr><th></th><th>x</th><th>${tc("Height")} y</th></tr></thead><tbody>
        ${PH_NAMES.map((n, i) => `<tr><td>${n}</td><td>${xyIn("gph_x" + i)}</td><td>${xyIn("gph_y" + i)}</td></tr>`).join("")}</tbody></table>
        <h4>${tc("Phase conductor")}</h4><div class="grid" id="geoCond"></div>
      </section>
      <section><h4>${tc("Earth wires")}</h4>
        <div class="seg wide" id="ewSeg"><button type="button" data-n="0">${tc("None")}</button><button type="button" data-n="1">${tc("Single")}</button><button type="button" data-n="2">${tc("Double")}</button></div>
        <table class="xy" id="ewTab"><thead><tr><th></th><th>x</th><th>${tc("Height")} y</th></tr></thead><tbody>
        ${[0, 1].map((i) => `<tr id="ewRow${i}"><td>EW${i + 1}</td><td>${xyIn("gew_x" + i)}</td><td>${xyIn("gew_y" + i)}</td></tr>`).join("")}</tbody></table>
        <div class="grid" id="geoEw"></div>
        <h4>${tc("Earth")}</h4><div class="grid" id="geoEarth"></div>
      </section>
    </div>
    <h4>${tc("Calculated line parameters")}</h4>
    <div class="geo-res" id="geoRes"></div>
    <div class="msg-err" id="geoErr" style="display:none"></div>
  </div>
  <div class="ft"><span class="hint2">Applying fills the sequence fields of the Line group. They stay locked while tower geometry is in use.</span><button id="geoCancel">Cancel</button><button class="primary" id="geoApply">${tc("Use tower geometry")}</button></div>
  <input type="hidden" id="p_geo_phase_xy" data-key="geo_phase_xy"><input type="hidden" id="p_geo_ew_xy" data-key="geo_ew_xy">`;
  document.body.appendChild(dlg);
  const gridOf = (id, list) => { const g = $(id); for (const f of list) g.appendChild(makeField(f)); };
  gridOf("geoCond", GEO_COND); gridOf("geoEw", GEO_EW); gridOf("geoEarth", [["earth_rho_ohm_m", "Earth resistivity", "Ω·m"]]);
  // fields in the pop-up only update its own results until applied
  dlg.querySelectorAll("input,select").forEach((el) => { el.removeEventListener("input", onChange); el.removeEventListener("change", onChange); el.addEventListener("input", geoCalc); });
  dlg.querySelectorAll(".xy input").forEach((el) => el.addEventListener("input", () => { geoToHidden(); geoCalc(); }));
  $("ewSeg").querySelectorAll("button").forEach((b) => b.onclick = () => {
    const n = Number(b.dataset.n);
    if (n === 2 && Math.abs(Number($("gew_x0").value) - Number($("gew_x1").value)) < 0.5) {   // spread a centred earth wire into a symmetric pair
      const h = Math.max(Math.abs(Number($("gew_x0").value)), 6); $("gew_x0").value = -h; $("gew_x1").value = h; $("gew_y1").value = $("gew_y0").value;
    }
    setEwCount(n); geoToHidden(); geoCalc();
  });
  $("geoTransp").addEventListener("change", geoCalc);
  $("geoTower").addEventListener("change", (e) => { applyTower(e.target.value); });
  $("geoPhasing").addEventListener("change", (e) => { applyPhasing(e.target.value); });
  dlg.querySelectorAll(".xy input, #geoCond input, #geoEw input").forEach((el) => el.addEventListener("input", () => { $("geoTower").value = ""; }));
  dlg.querySelectorAll(".xy input").forEach((el) => el.addEventListener("change", syncPhasing));
  $("geoCancel").onclick = $("geoX").onclick = () => closeGeo(false);
  $("geoApply").onclick = () => closeGeo(true);
  dlg.addEventListener("cancel", (e) => { e.preventDefault(); closeGeo(false); });
}
function setEwCount(n) {
  $("geoDlg").dataset.ew = n;
  $("ewSeg").querySelectorAll("button").forEach((b) => b.classList.toggle("on", Number(b.dataset.n) === n));
  $("ewRow0").style.display = n >= 1 ? "" : "none"; $("ewRow1").style.display = n >= 2 ? "" : "none";
  $("ewTab").style.display = n ? "" : "none"; $("geoEw").style.display = n ? "" : "none";
}
const parsePairs = (t) => String(t || "").split(";").map((s) => s.trim()).filter(Boolean).map((s) => s.split(/[\s,]+/).map(Number));
function geoFromHidden() {
  const ph = parsePairs($("p_geo_phase_xy").value), ew = parsePairs($("p_geo_ew_xy").value);
  PH_NAMES.forEach((_, i) => { $("gph_x" + i).value = ph[i] ? ph[i][0] : ""; $("gph_y" + i).value = ph[i] ? ph[i][1] : ""; });
  const n = Math.min(2, ew.length);
  [0, 1].forEach((i) => { const d = ew[i] || (i === 1 && ew[0] ? [ew[0][0] ? -ew[0][0] : 0, ew[0][1]] : [0, 47]); $("gew_x" + i).value = d[0]; $("gew_y" + i).value = d[1]; });
  setEwCount(n);
}
function geoToHidden() {
  $("p_geo_phase_xy").value = PH_NAMES.map((_, i) => `${$("gph_x" + i).value} ${$("gph_y" + i).value}`).join("; ");
  const n = Number($("geoDlg").dataset.ew || 0);
  $("p_geo_ew_xy").value = [0, 1].slice(0, n).map((i) => `${$("gew_x" + i).value} ${$("gew_y" + i).value}`).join("; ");
}
const GEO_KEYS = () => [...$("geoDlg").querySelectorAll("[data-key]")].map((el) => el.dataset.key);
function openGeo() {
  const dlg = $("geoDlg");
  geoSnap = { li: $("p_line_input").value, v: Object.fromEntries(GEO_KEYS().map((k) => [k, $("p_" + k).value])) };
  $("geoTransp").checked = $("p_line_input").value === "geometry_transposed";  // untransposed unless chosen
  geoFromHidden(); syncPhasing(); $("geoTower").value = ""; geoCalc(); dlg.showModal();
}
function closeGeo(apply) {
  if (apply) {
    geoToHidden();
    if (!geoCalc()) return;   // keep the pop-up open while the data has an error
    $("p_line_input").value = $("geoTransp").checked ? "geometry_transposed" : "geometry_untransposed";
  } else if (geoSnap) {
    for (const [k, v] of Object.entries(geoSnap.v)) $("p_" + k).value = v;
    $("p_line_input").value = geoSnap.li; geoFromHidden();
  }
  $("geoDlg").close(); onChange();
}
// sequence impedance, characteristic impedance and wave speed from per-km values (Ω/km, µS/km)
function seqWave(r, x, g, b, f) {
  const z = [r, x], y = [g * 1e-6, b * 1e-6];
  const zc = csq(cdiv(z, y)), gam = csq(cmul(z, y));
  return { zc, v: 2 * Math.PI * f / gam[1] };
}
const cmul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const cdiv = (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
const csq = (z) => { const r = Math.sqrt(Math.hypot(z[0], z[1])), t = Math.atan2(z[1], z[0]) / 2; return [r * Math.cos(t), r * Math.sin(t)]; };
function waveText(p) {
  const w1 = seqWave(p.r1_ohm_km, p.x1_ohm_km, p.g1_us_km, p.b1_us_km, p.frequency_hz);
  const w0 = seqWave(p.r0_ohm_km, p.x0_ohm_km, p.g0_us_km, p.b0_us_km, p.frequency_hz);
  const zt = (z) => `${Math.hypot(z[0], z[1]).toFixed(1)} Ω ∠${(Math.atan2(z[1], z[0]) * 180 / Math.PI).toFixed(1).replace("-", "−")}°`;
  const vt = (v) => `${(v / 1000).toFixed(0)} km/ms (${(100 * v / 299792.458).toFixed(1)} % of c)`;
  return [["Zc1", zt(w1.zc)], ["v1", vt(w1.v)], ["Zc0", zt(w0.zc)], ["v0", vt(w0.v)]];
}
function geoCalc() {
  const a = readPanel();
  const base = Object.assign({}, a.base, { line_input: $("geoTransp").checked ? "geometry_transposed" : "geometry_untransposed", line_model: "constant" });
  $("geoTranspHint").textContent = $("geoTransp").checked ? "Sequence values are exact for an ideally transposed line." : "Simulated with the full untransposed model; the sequence values shown are averages.";
  let p;
  try { if (a.errs.length) throw new Error(a.errs.join(" · ")); p = E.resolveParams(base); }
  catch (e) { $("geoErr").textContent = e.message; $("geoErr").style.display = "block"; $("geoRes").classList.add("stale"); $("geoApply").disabled = true; return false; }
  $("geoErr").style.display = "none"; $("geoRes").classList.remove("stale"); $("geoApply").disabled = false;
  const c = (r, x) => `${g3(r)} + j${g3(x)}`;
  const rows = [["Z1", c(p.r1_ohm_km, p.x1_ohm_km) + " Ω/km"], ["Z0", c(p.r0_ohm_km, p.x0_ohm_km) + " Ω/km"], ["Z0M", c(p.r0m_ohm_km, p.x0m_ohm_km) + " Ω/km"],
    ["B1", g3(p.b1_us_km) + " µS/km"], ["B0", g3(p.b0_us_km) + " µS/km"], ["B0M", g3(p.b0m_us_km) + " µS/km"]].concat(waveText(p));
  $("geoRes").innerHTML = rows.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join("");
  return true;
}

// ------------------------------------------------------------------ sweep table
const SWEEPS = [
  { key: "fault_type", label: "Fault type", kind: "chips", opts: E.FAULT_TYPES, def: E.FAULT_TYPES },
  { key: "inception_angle_deg", label: "Switching angle [°]", kind: "list", def: "0:30:150", hint: "List or start:step:end" },
  { key: "scenario", label: "Operation scenario", kind: "chips", opts: Object.keys(E.SCENARIOS), labels: { parallel_in_service: "Parallel in service", parallel_out_grounded: "Parallel out, earthed", parallel_out_open: "Parallel out, isolated" }, def: Object.keys(E.SCENARIOS) },
  { key: "fault_resistance", label: "Fault resistance [Ω]", kind: "list", def: "0, 10, 50, 100", hint: "e.g. 0, 10, 50, 100" },
  { key: "source_mva", label: "Source strength [MVA]", kind: "list", def: "1000, 5000, 20000", hint: "Applied to both sources" },
  { key: "fault_location_km", label: "Fault location [km]", kind: "list", def: "10:20:90", hint: "From local end" },
];
const SWEEP_ALIASES = { rf: "fault_resistance", angle: "inception_angle_deg", switching_angle: "inception_angle_deg", location: "fault_location_km" };
function buildSweepTable() {
  // one card per sweepable condition: switch + name + count in the header, values below
  const t = $("sweepTable"); t.innerHTML = "";
  for (const s of SWEEPS) {
    const card = document.createElement("div"); card.className = "swc"; card.dataset.key = s.key;
    card.innerHTML = `<label class="swc-hd"><span class="sw"><input type="checkbox" id="sw_on_${s.key}"><i></i></span><b>${s.label}</b><span class="swc-sum" id="sws_${s.key}"></span></label><div class="swc-bd" id="sw_cell_${s.key}"></div>`;
    t.appendChild(card);
    const cell = card.querySelector(`#sw_cell_${s.key}`);
    if (s.kind === "chips") {
      const c = document.createElement("div"); c.className = "chips"; c.id = "sw_" + s.key;
      for (const o of s.opts) {
        const l = document.createElement("label");
        l.innerHTML = `<input type="checkbox" value="${o}"> ${s.labels ? s.labels[o] : o}`;
        l.querySelector("input").addEventListener("change", () => { syncChips(c); $("sw_on_" + s.key).checked = true; onChange(); });
        c.appendChild(l);
      }
      cell.appendChild(c);
      if (s.key === "fault_type") {
        const b = document.createElement("div"); b.className = "links"; b.style.marginTop = "6px";
        b.innerHTML = `<a href="#" data-a="all">All</a> · <a href="#" data-a="lg">1-Ph Only</a> · <a href="#" data-a="none">None</a>`;
        b.querySelectorAll("a").forEach((a) => a.onclick = (ev) => {
          ev.preventDefault();
          c.querySelectorAll("input").forEach((i) => { i.checked = a.dataset.a === "all" ? true : a.dataset.a === "lg" ? ["AG", "BG", "CG"].includes(i.value) : false; });
          syncChips(c); onChange();
        });
        cell.appendChild(b);
      }
    } else {
      const i = document.createElement("input"); i.type = "text"; i.className = "plain"; i.spellcheck = false; i.id = "sw_" + s.key;
      i.addEventListener("input", () => { $("sw_on_" + s.key).checked = true; onChange(); }); cell.appendChild(i);
    }
    if (s.hint) { const h = document.createElement("div"); h.className = "hint"; h.textContent = s.hint; cell.appendChild(h); }
    $("sw_on_" + s.key).addEventListener("change", onChange);
  }
}
function syncSweepTypes() {
  const c = $("sw_fault_type"); if (!c || !$("p_fault_circuit")) return;
  const want = faultTypesFor($("p_fault_circuit").value), have = [...c.querySelectorAll("input")].map((i) => i.value);
  if (have.join() === want.join()) return;
  c.innerHTML = "";
  for (const o of want) {
    const l = document.createElement("label"); l.innerHTML = `<input type="checkbox" value="${o}" checked> ${o}`;
    l.querySelector("input").addEventListener("change", () => { syncChips(c); $("sw_on_fault_type").checked = true; onChange(); }); c.appendChild(l);
  }
  syncChips(c);
  const lg = c.parentElement.querySelector('[data-a="lg"]'); if (lg) { lg.style.display = want === E.INTER_TYPES ? "none" : ""; if (lg.previousSibling && lg.previousSibling.nodeType === 3) lg.previousSibling.textContent = want === E.INTER_TYPES ? " " : " · "; }
}
function sweepSummaries() {
  for (const s of SWEEPS) {
    const on = $("sw_on_" + s.key).checked, card = $("sw_on_" + s.key).closest(".swc"); card.classList.toggle("on", on);
    let n = 0;
    if (s.kind === "chips") n = $("sw_" + s.key).querySelectorAll("input:checked").length;
    else { try { n = parseList($("sw_" + s.key).value).length; } catch (e) { n = NaN; } }
    $("sws_" + s.key).textContent = on ? (isNaN(n) ? "check list" : `${n} value${n === 1 ? "" : "s"}`) : "base case";
  }
}
function setSweepValues(sweep) {
  for (const s of SWEEPS) {
    const v = sweep[s.key];
    $("sw_on_" + s.key).checked = v !== undefined;
    const vals = v !== undefined ? (Array.isArray(v) ? v : [v]) : s.def;
    if (s.kind === "chips") { const c = $("sw_" + s.key); c.querySelectorAll("input").forEach((i) => { i.checked = vals.map(String).includes(i.value); }); syncChips(c); }
    else $("sw_" + s.key).value = Array.isArray(vals) ? vals.join(", ") : vals;
  }
}
function parseList(str) {
  const out = [];
  for (const tok of String(str).split(/[,;\s]+/).filter(Boolean)) {
    const m = tok.split(":");
    if (m.length > 1 && (m.length !== 3 || m.some((x) => x === ""))) throw new Error(`"${tok}" is not a valid start:step:end range`);
    if (m.length === 3) {
      const [a, st, b] = m.map(Number);
      if (![a, st, b].every(isFinite) || st === 0 || (b - a) / st < 0) throw new Error(`bad range ${tok}`);
      const n = Math.floor((b - a) / st + 1e-9);
      if (n > 10000) throw new Error(`range ${tok} too long`);
      for (let k = 0; k <= n; k++) out.push(Number((a + k * st).toPrecision(12)));
    } else { const x = Number(tok); if (!isFinite(x)) throw new Error(`"${tok}" is not a number`); out.push(x); }
  }
  if (!out.length) throw new Error("empty list");
  return out;
}
let sweepMode = "product";
function readSweep() {
  const sweep = {}; const errs = [];
  for (const s of SWEEPS) {
    const on = $("sw_on_" + s.key).checked, el = $("sw_" + s.key);
    if (s.kind !== "chips") el.classList.remove("bad");
    if (!on) continue;
    if (s.kind === "chips") { const v = [...el.querySelectorAll("input:checked")].map((i) => i.value); if (!v.length) errs.push(`${s.label}: pick at least one`); else sweep[s.key] = v; }
    else { try { sweep[s.key] = parseList(el.value); } catch (e) { el.classList.add("bad"); errs.push(`${s.label}: ${e.message}`); } }
  }
  const ex = $("extraSweep").value.trim(); $("extraSweep").classList.remove("bad");
  if (ex) { try { for (const [k, v] of Object.entries(JSON.parse(ex))) sweep[k] = Array.isArray(v) ? v : [v]; } catch (e) { $("extraSweep").classList.add("bad"); errs.push("Extra sweep JSON: " + e.message); } }
  return { sweep, errs };
}

// ------------------------------------------------------------------ settings & change handling
let CASES = [], SWEEP = {}, BASEP = null;
function collectSettings() {
  const { base } = readPanel(); const { sweep } = readSweep();
  const o = { _comment: "Parallel Line Analysis Studio settings (also usable with dcline_comtrade.py --config)", base, sweep, sweep_mode: sweepMode };
  if (sweepMode === "montecarlo") { o.mc_cases = Number($("mcN").value) || 100; o.mc_seed = Number($("mcSeed").value) || 1; }
  return o;
}
function applySettings(cfg) {
  const base = Object.assign({}, cfg.base || {});
  if (base.source_mva !== undefined) { base.local_mva = base.remote_mva = base.source_mva; delete base.source_mva; }
  setPanelValues(E.resolveParams(base));
  const sweep = {}, extra = {};
  for (const [k0, v] of Object.entries(cfg.sweep || {})) { const k = SWEEP_ALIASES[k0] || k0; if (SWEEPS.some((s) => s.key === k)) sweep[k] = v; else extra[k] = v; }
  setSweepValues(sweep);
  $("extraSweep").value = Object.keys(extra).length ? JSON.stringify(extra) : "";
  if (cfg.mc_cases) $("mcN").value = cfg.mc_cases; if (cfg.mc_seed !== undefined) $("mcSeed").value = cfg.mc_seed;
  setMode(cfg.sweep_mode || "product");
  onChange();
}
function setMode(m) { sweepMode = m; $("modeSeg").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.m === m)); $("mcOpts").style.display = m === "montecarlo" ? "" : "none"; $("mcNote").style.display = m === "montecarlo" ? "" : "none"; }
["mcN", "mcSeed"].forEach((id) => $(id).addEventListener("input", () => onChange()));
$("modeSeg").querySelectorAll("button").forEach((b) => b.onclick = () => { setMode(b.dataset.m); onChange(); });
function fmtBytes(b) { return b > 1e9 ? (b / 1e9).toFixed(2) + " GB" : b > 1e6 ? (b / 1e6).toFixed(1) + " MB" : (b / 1e3).toFixed(0) + " kB"; }
let secPerMsample = null, netTimer = null;
function onChange() {
  if ($("p_fault_circuit")) { syncFaultTypes(); syncSweepTypes(); }
  if (typeof sweepSummaries === "function" && $("sws_fault_type")) sweepSummaries();
  // the line model only matters with tower geometry: grey it out (constant parameter) for direct entry
  const lm = $("p_line_model"), direct = $("p_line_input").value === "sequence";
  if (direct && !lm.disabled) { lm.dataset.user = lm.value; lm.value = "constant"; lm.disabled = true; }
  else if (!direct && lm.disabled) { lm.disabled = false; if (lm.dataset.user) lm.value = lm.dataset.user; delete lm.dataset.user; }
  const a = readPanel(), b = readSweep();
  const errs = a.errs.concat(b.errs);
  let cases = [];
  let perr = a.errs.slice();
  try { BASEP = a.errs.length ? null : E.resolveParams(a.base); } catch (e) { BASEP = null; errs.push(e.message); perr.push(e.message); }
  // line data from geometry: show the derived sequence values in the (locked) sequence fields
  const geo = a.base.line_input && a.base.line_input !== "sequence"; let restored = false;
  for (const k of ["r1_ohm_km", "x1_ohm_km", "r0_ohm_km", "x0_ohm_km", "r0m_ohm_km", "x0m_ohm_km", "b1_us_km", "b0_us_km", "b0m_us_km"]) {
    const el = $("p_" + k); if (!el) continue;
    if (geo) { if (!el.disabled) { el.dataset.user = el.value; el.disabled = true; } if (BASEP) el.value = String(BASEP[k]); }
    else if (el.disabled) { el.disabled = false; if (el.dataset.user !== undefined) el.value = el.dataset.user; delete el.dataset.user; restored = true; }
  }
  if (restored) return onChange();
  applyDeps(a.base);
  $("lineSrcSeg").querySelectorAll("button").forEach((b) => b.classList.toggle("on", (b.dataset.v === "sequence") === !geo));
  $("lineInfo").innerHTML = BASEP ? waveText(BASEP).map(([k, v]) => `<span><i>${k}</i> ${v}</span>`).join("")
    : "";
  $("paramErr").textContent = perr.join(" · "); $("paramErr").style.display = perr.length ? "block" : "none";
  $("rail").classList.toggle("err", perr.length > 0); $("rail").title = perr.length ? "Parameters have an error: open the panel to see it" : "Parameters: hover for a moment or click to open";
  $("netErr").textContent = perr.length ? "Fix the parameters to update the diagram: " + perr.join(" · ") : ""; $("netErr").style.display = perr.length ? "block" : "none";
  if (!errs.length) {
    try {
      cases = E.buildCases(a.base, b.sweep, sweepMode, { n: Number($("mcN").value), seed: Number($("mcSeed").value) });
      if (cases.length > 200000) throw new Error(`${cases.length} cases is too many (max 200000)`);
      cases.forEach((c) => E.resolveParams(c));
    } catch (e) { errs.push(e.message); cases = []; }
  }
  $("sweepErr").textContent = errs.join(" · ");
  CASES = cases; SWEEP = b.sweep;
  $("btnRun").disabled = !cases.length || running;
  $("btnPreview").disabled = !cases.length;
  $("tabCnt").textContent = cases.length.toLocaleString();
  if (BASEP) {
    PANEL.forEach((g, gi) => { const el = $("sum_" + gi); if (el) el.textContent = g[3](BASEP); });
    $("locPct").textContent = `${(100 * BASEP.fault_location_km / BASEP.line_length_km).toFixed(1)} % from local end`;
  }
  let bytes = 0, samples = 0, dtus = "-";
  if (cases.length) {
    const p = E.resolveParams(cases[0]);
    const N = Math.round(p.duration_ms * 1e-3 * p.sampling_rate_hz);
    const nEnds = String(p.ends).split(",").filter(Boolean).length;
    const per = { binary: 22, binary32: 36, float32: 36, ascii: 62 }[p.comtrade_format] || 22;
    bytes = N * per * nEnds * cases.length; samples = N * p.oversample * cases.length;
    dtus = (1e6 / (p.sampling_rate_hz * p.oversample)).toPrecision(3) + " µs";
  }
  const est = secPerMsample ? samples / 1e6 * secPerMsample / Math.max(1, nWorkers()) : null;
  $("stat").innerHTML = [["Cases", cases.length.toLocaleString()], ["Output size", "≈ " + fmtBytes(bytes)], ["Time step", dtus],
    ["Estimated run time", est === null ? "<span class='small muted' style='font-weight:400'>simulate one case first</span>" : est < 90 ? Math.ceil(est) + " s" : (est / 60).toFixed(1) + " min"]]
    .map(([k, v]) => `<div class="stat"><div class="k">${k}</div><div class="v">${v}</div></div>`).join("");
  if (BASEP) {
    const lay = BASEP.comtrade_layout === "cff";
    $("fmtSub").textContent = `C37.111-${BASEP.comtrade_rev}, ${BASEP.comtrade_format.toUpperCase()}, ${lay ? "single .cff" : ".cfg + .dat"}, ${BASEP.ends.split(",").length === 2 ? "both ends" : BASEP.ends + " end"}`;
    $("exportNote").innerHTML = `Each case gives ${lay ? "one <code>.cff</code> file" : "a <code>.cfg</code>/<code>.dat</code> pair"} per recorded end, named like <code>C00001_AG_60deg_Rf0_PIS_5000MVA_30km_L${lay ? ".cff" : ".cfg"}</code> (<code>_L</code> local, <code>_R</code> remote).
      Channels: VA VB VC, IA IB IC and ${BASEP.in_channel === "IN" ? "<b>IN</b> (faulted line)" : "<b>INp</b> (parallel line)"}. <code>index.csv</code> lists every case and <code>settings.json</code> also works with the Python tool.`;
  }
  const sel = $("caseSel"); const prev = sel.value; sel.innerHTML = "";
  cases.slice(0, 2000).forEach((c, i) => { const o = document.createElement("option"); o.value = i; o.textContent = E.caseName(i + 1, E.resolveParams(c)); sel.appendChild(o); });
  if (cases.length > 2000) { const o = document.createElement("option"); o.disabled = true; o.textContent = `… ${cases.length - 2000} more`; sel.appendChild(o); }
  if (prev !== "" && Number(prev) < Math.min(cases.length, 2000)) sel.value = prev;
  clearTimeout(netTimer); netTimer = setTimeout(renderNetwork, 60);
  markStale();
  if (typeof anDefaults === "function") anDefaults();
}

// ------------------------------------------------------------------ display helpers
const cabs = (c) => Math.hypot(c[0], c[1]);
const cang = (c) => Math.atan2(c[1], c[0]) * 180 / Math.PI;
const fx = (x, d) => Number(x).toFixed(d);
const g3 = (x) => String(Number(Number(x).toPrecision(3)));

// ------------------------------------------------------------------ single-line diagram
let SS = null, ssEnd = "both", ssLine = 1;
$("ssLineSeg").querySelectorAll("button").forEach((b) => b.onclick = () => { ssLine = +b.dataset.l; $("ssLineSeg").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); renderPhasors(); });
$("ssEndSeg").querySelectorAll("button").forEach((b) => b.onclick = () => { ssEnd = b.dataset.e; $("ssEndSeg").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); renderPhasors(); });
const earth = (x, y, st) => `<path class="earth" ${st ? `style="${st}"` : ""} d="M${x} ${y}v6M${x - 9} ${y + 6}h18M${x - 5.5} ${y + 10}h11M${x - 2} ${y + 14}h4"/>`;
const cplx = (r, x, u) => `${g3(r)} ${x < 0 ? "−" : "+"} j${g3(Math.abs(x))}${u ? " " + u : ""}`;
function sourceZ(p, side) {
  const z = (p.voltage_kv ** 2) / p[side + "_mva"], a = p[side + "_xr"] > 0 ? Math.atan(p[side + "_xr"]) : Math.PI / 2, k = p[side + "_z0_z1"];
  const a0 = p[side + "_xr0"] > 0 ? Math.atan(p[side + "_xr0"]) : Math.PI / 2;
  return { z1: [z * Math.cos(a), z * Math.sin(a)], z0: [z * Math.cos(a0) * k, z * Math.sin(a0) * k] };
}
// network stages: prefault, faults, trips, dead time, reclose ... (simulated in a worker when breakers act)
let STG = null, stgKey = "", stgIdx = -1, stgBusy = false, stgWorker = null;
function stagesFor(p) {
  const simple = p.cb_trip === "none" && p.fault2_type === "none";
  const ssStages = [{ title: "Prefault", cb: {}, faults: [false, false], local: SS.pre.local, remote: SS.pre.remote, ev: [] },
    { title: "Fault 1", cb: {}, faults: [true, true], local: SS.post.local, remote: SS.post.remote, ev: [] }];
  if (simple) { stgBusy = false; return ssStages; }
  const key = JSON.stringify(p);
  if (key === stgKey && STG) return STG;
  if (key !== stgKey) {
    stgKey = key; STG = null; stgBusy = true;
    if (stgWorker) stgWorker.terminate();
    const w = getWorker(); stgWorker = w;
    w.onmessage = (ev) => {
      const m = ev.data; if (m.id !== key) return;
      w.terminate(); if (stgWorker === w) stgWorker = null; stgBusy = false;
      if (m.type !== "stages" || key !== stgKey) return;
      const st = m.res.stages, rot = cang(SS.pre.local.V[0]) - cang(st[0].local.V[0]);
      const R = (c) => { const a = rot * Math.PI / 180; return [c[0] * Math.cos(a) - c[1] * Math.sin(a), c[0] * Math.sin(a) + c[1] * Math.cos(a)]; };
      for (const sg of st) for (const e of ["local", "remote"]) for (const q of ["V", "I", "I2"]) sg[e][q] = sg[e][q].map(R);
      STG = st; renderNetwork();
    };
    w.postMessage({ type: "stages", id: key, ov: p });
  }
  return ssStages;
}
const stTxt = (c, unit) => { const m = cabs(c); if (m < (unit === "V" ? 1 : 0.5)) return `0 ${unit}`; const k = m >= 1000, x = k ? m / 1000 : m; const mag = x < 10 ? x.toFixed(2) : x < 100 ? x.toFixed(1) : x.toFixed(0); const a = cang(c); return `${mag} ${k ? "k" : ""}${unit} ∠${a < 0 ? "−" : ""}${Math.abs(a).toFixed(1)}°`; };
$("stPrev").onclick = () => { stgIdx = Math.max(0, stgIdx - 1); renderNetwork(); };
$("stNext").onclick = () => { stgIdx = stgIdx + 1; renderNetwork(); };
function renderNetwork() {
  if (!BASEP) return;
  const p = BASEP;
  try { SS = E.steadyState(p); } catch (e) { SS = null; $("sld").innerHTML = `<text x="20" y="40" class="flt">${e.message}</text>`; return; }
  const stages = stagesFor(p);
  if (stgIdx < 0 || stgIdx >= stages.length) stgIdx = stgIdx < 0 ? 1 : stages.length - 1;
  const sg = stages[stgIdx];
  $("stName").textContent = `${stgIdx + 1} / ${stages.length}  ${sg.title}${sg.t0 !== undefined && stgIdx > 0 ? `, +${fx((sg.t0 - (stages[1].t0 || 0)) * 1e3, 1)} ms` : ""}${stgBusy ? "  (Computing Stages…)" : ""}`;
  $("stPrev").disabled = stgIdx === 0; $("stNext").disabled = stgIdx === stages.length - 1;
  const cbOpen = (end, c) => sg.cb[end + c] || [];
  const L1y = 96, L2y = 176, xb1 = 236, xb2 = 764, xa = 274, xz = 726;
  const scen = p.scenario, inSvc = scen === "parallel_in_service";
  const d = p.fault_location_km, Ll = p.line_length_km;
  const xf = xa + 24 + (xz - xa - 48) * Math.min(1, Math.max(0, d / Ll));
  const pq = (e) => { let P = 0, Q = 0; for (let i = 0; i < 3; i++) { P += e.V[i][0] * e.I[i][0] + e.V[i][1] * e.I[i][1]; Q += e.V[i][1] * e.I[i][0] - e.V[i][0] * e.I[i][1]; } return [P / 1e6, Q / 1e6]; };
  const [P1, Q1] = pq(SS.pre.local);
  const ends = String(p.ends).split(",");
  const useIN = p.in_channel === "IN";
  const cb = (x, y, closed) => `<rect class="cb ${closed ? "closed" : "open"}" x="${x - 6}" y="${y - 6}" width="12" height="12" rx="1.5"/>`;
  const ct = () => "";  // CT/VT and recorder symbols are not drawn (v2.2.1)
  let s = "";
  // sources: EMF behind Zs, no earth symbol; values listed underneath
  const ys = (L1y + L2y) / 2;
  for (const [side, cx, bx] of [["local", 52, xb1], ["remote", 948, xb2]]) {
    const dir = side === "local" ? 1 : -1, Z = sourceZ(p, side);
    s += `<line class="w" x1="${cx + 20 * dir}" y1="${ys}" x2="${bx}" y2="${ys}"/>`;
    const zx = (cx + 20 * dir + bx) / 2;
    s += `<rect class="zbox" x="${zx - 20}" y="${ys - 8}" width="40" height="16" rx="2"/><text class="lbl" x="${zx}" y="${ys + 4}" text-anchor="middle" style="font-size:10px">Zs</text>`;
    s += `<circle class="src" cx="${cx}" cy="${ys}" r="20"/><path d="M${cx - 10} ${ys} q5 -10 10 0 t10 0" fill="none" stroke-width="1.8" style="stroke:var(--ink2)"/>`;
    const ta = side === "local" ? "start" : "end", tx = side === "local" ? 14 : 986;
    s += `<text class="ttl" x="${tx}" y="${L1y - 26}" text-anchor="${ta}">${side === "local" ? "Local source" : "Remote source"}</text>`;
    s += `<text class="val" x="${tx}" y="${L1y - 10}" text-anchor="${ta}">${fx(p[side + "_v_pu"], 2)} pu ∠ ${p[side + "_angle_deg"]}°</text>`;
    const y0 = ys + 40;
    s += `<text class="lbl" x="${tx}" y="${y0}" text-anchor="${ta}">${p[side + "_mva"]} MVA, X/R ${p[side + "_xr"]}</text>`;
    s += `<text class="val mono" x="${tx}" y="${y0 + 17}" text-anchor="${ta}">Z1 ${cplx(Z.z1[0], Z.z1[1], "Ω")}</text>`;
    s += `<text class="val mono" x="${tx}" y="${y0 + 33}" text-anchor="${ta}">Z0 ${cplx(Z.z0[0], Z.z0[1], "Ω")}</text>`;
  }
  // buses
  s += `<line class="bus" x1="${xb1}" y1="${L1y - 22}" x2="${xb1}" y2="${L2y + 22}"/><line class="bus" x1="${xb2}" y1="${L1y - 22}" x2="${xb2}" y2="${L2y + 22}"/>`;
  s += `<text class="lbl" x="${xb1}" y="${L2y + 38}" text-anchor="middle">Local bus</text><text class="lbl" x="${xb2}" y="${L2y + 38}" text-anchor="middle">Remote bus</text>`;
  // L1 (faulted)
  s += `<line class="w" x1="${xb1}" y1="${L1y}" x2="${xb2}" y2="${L1y}"/>` + cb(xb1 + 17, L1y, !cbOpen("local", 1).length) + cb(xb2 - 17, L1y, !cbOpen("remote", 1).length) + ct(xa - 4, L1y) + ct(xz + 4, L1y);
  s += `<text class="val" x="500" y="${L1y - 8}" text-anchor="middle">L1 ${stgIdx === 0 ? "Protected" : p.fault_circuit === "L2" ? "Recorded" : "Faulted"} Circuit</text>`;
  // L2 (parallel)
  const l2cls = inSvc ? "w" : scen === "parallel_out_open" ? "w dim dash" : "w dim";
  s += `<line class="w" x1="${xb1}" y1="${L2y}" x2="${xb1 + 11}" y2="${L2y}"/><line class="w" x1="${xb2 - 11}" y1="${L2y}" x2="${xb2}" y2="${L2y}"/>`;
  s += `<line class="${l2cls}" x1="${xb1 + 23}" y1="${L2y}" x2="${xb2 - 23}" y2="${L2y}"/>` + cb(xb1 + 17, L2y, inSvc && !cbOpen("local", 2).length) + cb(xb2 - 17, L2y, inSvc && !cbOpen("remote", 2).length) + ct(xa - 4, L2y) + ct(xz + 4, L2y);
  if (scen === "parallel_out_grounded") s += `<line class="w" x1="${xa + 22}" y1="${L2y}" x2="${xa + 22}" y2="${L2y + 6}"/>${earth(xa + 22, L2y + 6)}<line class="w" x1="${xz - 22}" y1="${L2y}" x2="${xz - 22}" y2="${L2y + 6}"/>${earth(xz - 22, L2y + 6)}`;
  s += `<text class="${inSvc ? "val" : "lbl"}" x="500" y="${L2y + 16}" text-anchor="middle">L2 Parallel Circuit, ${{ parallel_in_service: "In Service", parallel_out_grounded: "Out of Service, Earthed at Both Ends", parallel_out_open: "Out of Service, Isolated" }[scen]}</text>`;
  if (stgIdx > 0) {
  // faults (bolt down from L1, up from L2)
  const bolt = (x, y, dir, grounded) => {
    let o = `<g transform="translate(${x} ${y}) scale(1 ${dir})"><path class="bolt" d="M3 2 l-10 18 h7.5 l-6 16 l14 -21 h-7.5 l6.5 -13 z"/>`;
    if (grounded) o += `<line class="w" x1="-2" y1="35" x2="-2" y2="38" style="stroke:var(--fault)"/>${earth(-2, 38, "stroke:var(--fault)")}`;
    return o + `</g>`;
  };
  // inter-circuit fault: a zigzag between the two circuits
  const xlink = (x) => { const h = L2y - L1y, n = 6, st = h / n; let d = `M${x} ${L1y}`; for (let i = 1; i < n; i++) d += ` L${x + (i % 2 ? 6 : -6)} ${L1y + i * st}`; return `<path class="bolt" style="fill:none;stroke:var(--fault);stroke-width:2" d="${d} L${x} ${L2y}"/><circle cx="${x}" cy="${L1y}" r="2.5" style="fill:var(--fault)"/><circle cx="${x}" cy="${L2y}" r="2.5" style="fill:var(--fault)"/>`; };
  const xAt = (km) => xa + 24 + (xz - xa - 48) * Math.min(1, Math.max(0, km / Ll));
  const ifmax = Math.max(...SS.post.IF.map(cabs));
  const f1y = p.fault_circuit === "L2" ? L2y : L1y, f1d = p.fault_circuit === "L2" ? -1 : 1;
  s += `<g opacity="${sg.faults[0] ? 1 : 0.25}">${p.fault_circuit === "L1L2" ? xlink(xf) : bolt(xf, f1y, f1d, p.fault_type.endsWith("G") && f1d > 0)}</g>`;
  const fa = xf > 500 ? "end" : "start", fxo = xf > 500 ? xf - 16 : xf + 16;
  const ty = f1d > 0 ? L1y + 20 : L2y - 26;
  const fmod = { linear: "", arc: ", arcing", hif: ", high-impedance" }[p.fault_model] || "";
  s += `<text class="flt" x="${fxo}" y="${ty}" text-anchor="${fa}">${p.fault_type}${onTxt(p.fault_circuit)}, Rf ${p.fault_resistance} Ω, ${p.inception_angle_deg}°${fmod}${p.fault_persistence === "transient" ? ", transient" : ""}</text>`;
  s += `<text class="lbl" x="${fxo}" y="${ty + 15}" text-anchor="${fa}">${g3(d)} km (${fx(100 * d / Ll, 0)} %), If ${fx(ifmax / 1e3, 2)} kA</text>`;
  if (p.fault2_type !== "none") {
    const x2 = xAt(p.fault2_location_km), on2 = p.fault2_circuit === "L2", x12 = p.fault2_circuit === "L1L2";
    s += `<g opacity="${sg.faults[1] ? 1 : 0.25}">${x12 ? xlink(x2) : bolt(x2, on2 ? L2y : L1y, on2 ? -1 : 1, false)}</g>`;
    s += `<text class="flt" x="${x2 + 12}" y="${on2 ? L2y - 30 : L1y + 50}" style="font-size:11px">${p.fault2_type}${onTxt(p.fault2_circuit)}, +${p.fault2_delay_ms} ms</text>`;
  }
  }
  // series capacitors
  if (p.sc_location !== "none") {
    const xs = { local: [xa + 16], remote: [xz - 16], both: [xa + 16, xz - 16] }[p.sc_location];
    for (const x of xs) for (const y of [L1y, L2y]) s += `<rect x="${x - 5}" y="${y - 3}" width="10" height="6" style="fill:var(--plotbg)"/><path class="w" d="M${x - 3} ${y - 8}v16M${x + 3} ${y - 8}v16"/>`;
    const scR = p.sc_location === "remote";
    s += `<text class="lbl" x="${scR ? xz - 26 : xa + 26}" y="${L2y + 16}" text-anchor="${scR ? "end" : "start"}" style="font-size:10.5px">SC ${p.sc_comp_pct} %${p.sc_mov === "on" ? " + MOV" : ""}</text>`;
  }
  if (stgIdx > 0) {
  // breaker operation
  if (p.cb_trip !== "none") {
    const tl = [];
    if (p.cb_trip !== "remote") tl.push(`local ${p.cb_trip_local_ms} ms`);
    if (p.cb_trip !== "local") tl.push(`remote ${p.cb_trip_remote_ms} ms`);
    const ar = p.ar_mode === "reclose" ? `, ${p.cb_poles === "single" ? "single-pole" : "three-pole"} auto-reclose after ${p.ar_dead_ms} ms` : "";
    s += `<text class="acc" x="500" y="${L2y + 58}" text-anchor="middle" style="font-size:10.5px">${p.cb_poles === "single" ? "Single-pole" : "Three-pole"} trip ${tl.join(", ")}${ar}</text>`;
  }
  }
  // line impedances (per km): Z1, Z0, Z0M on three lines
  const zl = [["Z1", p.r1_ohm_km, p.x1_ohm_km], ["Z0", p.r0_ohm_km, p.x0_ohm_km], ["Z0M", p.r0m_ohm_km, p.x0m_ohm_km]];
  zl.forEach(([n, r, x], k) => { s += `<text class="val mono" x="500" y="${L2y + 78 + 15 * k}" text-anchor="middle">${n.padEnd(3, "\u2007")} ${cplx(r, x, "Ω/km")}</text>`; });
  // current contribution from each end of each circuit, for the stage shown
  const cur = (I, x, y0, anchor, open) => ["A", "B", "C"].map((ph, i) => `<text class="mono" x="${x}" y="${y0 + 12 * i}" text-anchor="${anchor}" style="font-size:10px;fill:var(--p${ph.toLowerCase()})">I${ph} ${stTxt(I[i], "A")}${open.includes(ph) ? " (pole open)" : ""}</text>`).join("");
  // prefault: load flow P + jQ into each circuit at each end (MW, Mvar); later stages: phase currents
  const flow = (e, I2) => { const I = I2 ? e.I2 : e.I; let P = 0, Q = 0; for (let i = 0; i < 3; i++) { P += e.V[i][0] * I[i][0] + e.V[i][1] * I[i][1]; Q += e.V[i][1] * I[i][0] - e.V[i][0] * I[i][1]; } return [P / 1e6, Q / 1e6]; };
  const pqTxt = ([P, Q]) => `${fx(P, 1)} ${Q < 0 ? "−" : "+"} j${fx(Math.abs(Q), 1)} MVA`;
  // sequence components (A-phase reference, honouring ACB rotation) for the unbalance readout
  const seq = (X) => { const [a, b, c] = p.phase_sequence === "ACB" ? [X[0], X[2], X[1]] : X; const rot = (z, d) => { const r = d * Math.PI / 180; return [z[0] * Math.cos(r) - z[1] * Math.sin(r), z[0] * Math.sin(r) + z[1] * Math.cos(r)]; };
    const add = (...z) => z.reduce((u, v) => [u[0] + v[0], u[1] + v[1]], [0, 0]);
    return [add(a, b, c), add(a, rot(b, 120), rot(c, 240)), add(a, rot(b, 240), rot(c, 120))].map((z) => [z[0] / 3, z[1] / 3]); };
  const ub = (X) => { const [z0, z1, z2] = seq(X).map(cabs); return z1 > 1e-9 ? [100 * z2 / z1, 100 * z0 / z1] : [0, 0]; };
  const flowT = (e, I2, x, y0, anchor) => {
    const [P, Q] = flow(e, I2), I = cabs((I2 ? e.I2 : e.I)[0]), [u2, u0] = ub(I2 ? e.I2 : e.I);
    return [`P ${P < 0 ? "−" : ""}${fx(Math.abs(P), 1)} MW`, `Q ${Q < 0 ? "−" : ""}${fx(Math.abs(Q), 1)} Mvar`, `I ${I >= 1000 ? fx(I / 1e3, 2) + " kA" : fx(I, 0) + " A"}`]
      .map((t, k) => `<text class="val mono" x="${x}" y="${y0 + 13 * k}" text-anchor="${anchor}">${t}</text>`).join("") +
      `<text class="lbl mono" x="${x}" y="${y0 + (I2 ? 39 : -13)}" text-anchor="${anchor}" style="font-size:10px">I2/I1 ${fx(u2, 2)} %  I0/I1 ${fx(u0, 2)} %</text>`;
  };
  if (stgIdx === 0) {
    s += flowT(sg.local, false, xa + 30, L1y - 46, "start") + flowT(sg.remote, false, xz - 30, L1y - 46, "end");
    if (inSvc) s += flowT(sg.local, true, xa + 30, L2y + 18, "start") + flowT(sg.remote, true, xz - 30, L2y + 18, "end");
  } else {
    s += cur(sg.local.I, xa + 30, L1y - 46, "start", cbOpen("local", 1)) + cur(sg.remote.I, xz - 30, L1y - 46, "end", cbOpen("remote", 1));
    if (inSvc || cbOpen("local", 2).length || cbOpen("remote", 2).length || scen === "parallel_out_open") {
      s += cur(sg.local.I2, xa + 30, L2y + 18, "start", cbOpen("local", 2)) + cur(sg.remote.I2, xz - 30, L2y + 18, "end", cbOpen("remote", 2));
    }
  }
  // bus voltage in pu (phase-to-earth / (kV/√3)); prefault as one value, later stages per phase
  const vb = p.voltage_kv * 1e3 / Math.sqrt(3);
  for (const [e, x] of [["local", xb1], ["remote", xb2]]) {
    const V = sg[e].V;
    if (stgIdx === 0) s += `<text class="val mono" x="${x}" y="${L2y + 54}" text-anchor="middle">${fx(cabs(V[0]) / vb, 3)} pu ∠${cang(V[0]) < 0 ? "−" : ""}${fx(Math.abs(cang(V[0])), 1)}°</text>` +
      `<text class="lbl mono" x="${x}" y="${L2y + 67}" text-anchor="middle" style="font-size:10px">V2/V1 ${fx(ub(V)[0], 2)} %</text>`;
    else ["A", "B", "C"].forEach((ph, i) => { s += `<text class="mono" x="${x}" y="${L2y + 54 + 12 * i}" text-anchor="middle" style="font-size:10px;fill:var(--p${ph.toLowerCase()})">V${ph} ${fx(cabs(V[i]) / vb, 3)} pu</text>`; });
  }
  // stage title
  s += `<text class="ttl" x="500" y="22" text-anchor="middle">${sg.title}${sg.approx ? " (short stage, approximate)" : ""}</text>`;
  if (sg.ev && sg.ev.length) s += `<text class="lbl" x="500" y="38" text-anchor="middle" style="font-size:10px">${sg.ev.slice(0, 3).join("; ")}${sg.ev.length > 3 ? " …" : ""}</text>`;
  $("sld").innerHTML = s;
  $("sldSub").textContent = `${p.voltage_kv} kV, ${p.frequency_hz} Hz, ${p.phase_sequence}. Updates as you edit.`;
  renderPhasors();
}

// ------------------------------------------------------------------ phasor diagrams + table
function phasorSVG(items, title, unit, scaleTxt) {
  const R = 74, c = 100;
  const mx = Math.max(1e-12, ...items.map((it) => cabs(it.v)));
  let s = `<svg viewBox="0 0 200 196"><circle class="ring" cx="${c}" cy="${c - 2}" r="${R}"/><circle class="ring" cx="${c}" cy="${c - 2}" r="${R / 2}"/>`;
  const cy = c - 2;
  s += `<line class="ax" x1="${c - R - 6}" y1="${cy}" x2="${c + R + 6}" y2="${cy}"/><line class="ax" x1="${c}" y1="${cy - R - 6}" x2="${c}" y2="${cy + R + 6}"/>`;
  const placed = [];
  for (const it of items) {
    const m = cabs(it.v) / mx * R, a = Math.atan2(it.v[1], it.v[0]);
    if (m < 1) continue;
    const x = c + m * Math.cos(a), y = cy - m * Math.sin(a), col = cssv(it.col);
    const ah = Math.min(8, m * 0.35), aw = 0.4;
    s += `<line x1="${c}" y1="${cy}" x2="${x}" y2="${y}" stroke="${col}" stroke-width="2" ${it.dash ? 'stroke-dasharray="4 3"' : ""}/>`;
    s += `<path d="M${x} ${y} L${x - ah * Math.cos(a - aw)} ${y + ah * Math.sin(a - aw)} L${x - ah * Math.cos(a + aw)} ${y + ah * Math.sin(a + aw)} Z" fill="${col}"/>`;
    let rr = m + 11, lx = c + rr * Math.cos(a), ly = cy - rr * Math.sin(a);
    for (let k = 0; k < 6 && placed.some(([px, py]) => Math.hypot(px - lx, py - ly) < 14); k++) { rr += 13; lx = c + rr * Math.cos(a); ly = cy - rr * Math.sin(a); }
    if (lx < 8 || lx > 192 || ly < 10 || ly > 192) { rr = m * 0.55; lx = c + rr * Math.cos(a) + 9 * Math.sin(a); ly = cy - rr * Math.sin(a) + 9 * Math.cos(a); }
    placed.push([lx, ly]);
    s += `<text x="${lx}" y="${ly + 3}" text-anchor="middle" style="fill:${col};font-weight:600">${it.n}</text>`;
  }
  s += `</svg>`;
  return `<div class="ph"><div class="t">${title}<span>${scaleTxt(mx)} ${unit}</span></div>${s}</div>`;
}
// phasor in short polar form, e.g. "2.34 kA ∠−45.0°" (auto k prefix, true minus sign)
function pz(c, unit) {
  const m = cabs(c);
  if (m < (unit === "V" ? 1 : 0.5)) return `<span class="pz">0 ${unit}</span>`;
  const k = m >= 1000, x = k ? m / 1000 : m;
  const mag = x < 10 ? x.toFixed(2) : x < 100 || (k && x < 1000) ? x.toFixed(1) : x.toFixed(0);
  const a = cang(c), ang = (a < 0 ? "−" : "") + Math.abs(a).toFixed(1);
  return `<span class="pz">${mag}\u2009${k ? "k" : ""}${unit} <span class="ang">∠${ang}°</span></span>`;
}
function renderPhasors() {
  if (!SS) return;
  const V = (e) => [{ n: "A", v: e.V[0], col: "--pa" }, { n: "B", v: e.V[1], col: "--pb" }, { n: "C", v: e.V[2], col: "--pc" }];
  const P2 = ssLine === 2;
  const VLx = (e) => (P2 ? e.VL2 : e.VL), Ix = (e) => (P2 ? e.I2 : e.I);
  const VLd = (e) => [{ n: "A", v: VLx(e)[0], col: "--pa" }, { n: "B", v: VLx(e)[1], col: "--pb" }, { n: "C", v: VLx(e)[2], col: "--pc" }];
  const I = (e) => [{ n: "A", v: Ix(e)[0], col: "--pa" }, { n: "B", v: Ix(e)[1], col: "--pb" }, { n: "C", v: Ix(e)[2], col: "--pc" }, P2 ? { n: "INp", v: e.INp, col: "--pn", dash: 1 } : { n: "IN", v: e.IN, col: "--pn2", dash: 1 }];
  const LN = P2 ? "L2" : "L1";
  const kv = (x) => fx(x / 1e3, 1), ka = (x) => fx(x / 1e3, 2);
  const endsShown = ssEnd === "both" ? ["local", "remote"] : [ssEnd];
  const NAME = { local: "Local end", remote: "Remote end" };
  $("phWrap").innerHTML = endsShown.map((e) => {
    const pre = SS.pre[e], post = SS.post[e];
    return `<div class="ph-end">${endsShown.length > 1 ? `<div class="lab">${NAME[e]}</div>` : ""}<div class="ph-wrap">` +
      phasorSVG(V(pre), "Prefault Bus V", "kV", kv) + phasorSVG(VLd(pre), "Prefault Line V", "kV", kv) + phasorSVG(I(pre), "Prefault Line I", "kA", ka) +
      phasorSVG(V(post), "Fault Bus V", "kV", kv) + phasorSVG(VLd(post), "Fault Line V", "kV", kv) + phasorSVG(I(post), "Fault Line I", "kA", ka) + `</div></div>`;
  }).join("");
  const nC = 1 + 2 * endsShown.length;
  const cells = (a, b, u) => `<td class="sep">${pz(a, u)}</td><td>${pz(b, u)}</td>`;
  const lab = (name, col) => `<td><span class="dot" style="background:var(${col})"></span><span class="q">${name}</span></td>`;
  const row = (name, col, get, u) => `<tr>${lab(name, col)}${endsShown.map((e) => cells(get(SS.pre[e]), get(SS.post[e]), u)).join("")}</tr>`;
  const exp = BASEP.in_channel;
  let t = endsShown.length > 1 ? `<tr><th></th>${endsShown.map((e) => `<th class="end sep" colspan="2">${NAME[e]}</th>`).join("")}</tr>` : "";
  t += `<tr><th></th>${endsShown.map(() => `<th class="sep">Prefault</th><th>Fault</th>`).join("")}</tr>`;
  t += `<tr class="grp"><td colspan="${nC}">Bus voltage, phase to earth</td></tr>`;
  ["A", "B", "C"].forEach((ph, i) => { t += row("V" + ph, ["--pa", "--pb", "--pc"][i], (e) => e.V[i], "V"); });
  t += `<tr class="grp"><td colspan="${nC}">${LN} line voltage (line side of the breaker), phase to earth</td></tr>`;
  ["A", "B", "C"].forEach((ph, i) => { t += row("V" + ph, ["--pa", "--pb", "--pc"][i], (e) => VLx(e)[i], "V"); });
  t += `<tr class="grp"><td colspan="${nC}">Current into ${P2 ? "the parallel line L2" : "the protected line L1"}</td></tr>`;
  ["A", "B", "C"].forEach((ph, i) => { t += row("I" + ph, ["--pa", "--pb", "--pc"][i], (e) => Ix(e)[i], "A"); });
  t += row(`IN${exp === "IN" ? " *" : ""}`, "--pn2", (e) => e.IN, "A") + row(`INp${exp === "INp" ? " *" : ""}`, "--pn", (e) => e.INp, "A");
  t += `<tr class="grp"><td colspan="${nC}">Fault current at the fault point</td></tr>`;
  ["A", "B", "C"].forEach((ph, i) => { t += `<tr>${lab("If" + ph, ["--pa", "--pb", "--pc"][i])}${cells([0, 0], SS.post.IF[i], "A")}${endsShown.length > 1 ? `<td class="sep" colspan="2"></td>` : ""}</tr>`; });
  t += `<tr class="grp"><td colspan="${nC}">IN = neutral (residual) current of the protected line, INp = neutral current of the parallel line. * = exported as the 7th channel.</td></tr>`;
  $("viTable").innerHTML = t;
  let m = `<tr><th>Line mode</th><th>Speed [km/s]</th><th>Zc [Ω]</th><th>R [Ω/km]</th><th>G [µS/km]</th></tr>`;
  for (const md of SS.modes) m += `<tr><td>${md.name}</td><td>${Math.round(md.v_kms).toLocaleString()}</td><td>${fx(md.Zc, 0)}</td><td>${fx(md.r, 3)}</td><td>${fx(md.g * 1e6, 3)}</td></tr>`;
  const tt = (km) => `${fx(km / SS.modes[2].v_kms * 1e6, 1)} µs`;
  m += `<tr class="grp"><td colspan="5">Aerial travel time: ${tt(BASEP.fault_location_km)} to the fault, ${tt(BASEP.line_length_km)} for the whole line</td></tr>`;
  $("modeTable").innerHTML = m;
  const warns = [];
  if (SS.modes.some((md) => md.v_kms > 299792.458)) warns.push("At least one line mode travels faster than light (299,792 km/s), so check B1, B0 and B0M.");
  if (BASEP.r0m_ohm_km > BASEP.r0_ohm_km) warns.push("R0M > R0, so the inter-circuit mode resistance is clamped to 0.");
  if (BASEP.comtrade_layout === "cfg_dat" && /Windows/.test(navigator.userAgent) && typeof window.showDirectoryPicker === "function") warns.push("Chrome and Edge on Windows don't let web pages save .cfg files into a folder. The app tries upper-case .CFG first, then falls back to a ZIP. The single .cff layout always writes straight to the folder.");
  if (SS.endFault) warns.push(`The fault is at the ${SS.endFault} bus terminal.`);
  $("ssWarn").style.display = warns.length ? "block" : "none"; $("ssWarn").textContent = warns.join(" ");
}

// ------------------------------------------------------------------ workers
const WORKER_SRC = $("engine").textContent + `
function packEnd(r, end) {
  const V = end === "local" ? r.V_local : r.V_remote, I1 = end === "local" ? r.I1_local : r.I1_remote, I2 = end === "local" ? r.I2_local : r.I2_remote;
  const inp = new Float64Array(r.N), in1 = new Float64Array(r.N);
  for (let k = 0; k < r.N; k++) { inp[k] = I2[0][k] + I2[1][k] + I2[2][k]; in1[k] = I1[0][k] + I1[1][k] + I1[2][k]; }
  const STD = new Set(["VA", "VB", "VC", "IA", "IB", "IC", "IN", "INp"]);
  const ext = DCLineEngine.selectedChannels(r.p).filter((id) => !STD.has(id)).map((id) => ({ id, data: Float64Array.from(DCLineEngine.channelData(r, end, id)) }));
  const Vl = end === "local" ? r.Vline_local : r.Vline_remote;
  return { V, I: I1, INp: inp, IN1: in1, ext, Vl, I2 };
}
function handle(m, post) {
  try {
    if (m.type === "run") {
      let last = 0;
      const ex = DCLineEngine.exportCase(m.idx, m.ov, (f) => { const now = Date.now(); if (now - last > 150) { last = now; post({ type: "progress", id: m.id, f }); } });
      const files = ex.files.map((f) => ({ base: f.base, parts: f.parts.map((p) => ({ ext: p.ext, data: p.data.buffer })) }));
      const tr = []; files.forEach((f) => f.parts.forEach((p) => tr.push(p.data)));
      post({ type: "done", id: m.id, idx: m.idx, name: ex.name, files, msamples: ex.r.N * ex.p.oversample / 1e6 }, tr);
    } else if (m.type === "stages") {
      post({ type: "stages", id: m.id, res: DCLineEngine.networkStages(m.ov) });
    } else if (m.type === "preview") {
      const t0 = Date.now();
      const p = DCLineEngine.resolveParams(m.ov);
      const r = DCLineEngine.simulate(p, (f) => post({ type: "progress", id: m.id, f }));
      const data = { local: packEnd(r, "local"), remote: packEnd(r, "remote") };
      const bufs = [];
      for (const e of ["local", "remote"]) { const d = data[e]; d.V.concat(d.I, d.Vl, d.I2, [d.INp, d.IN1], d.ext.map((x) => x.data)).forEach((a) => { if (!bufs.includes(a.buffer)) bufs.push(a.buffer); }); }
      post({ type: "preview", id: m.id, fs: r.fs, N: r.N, tf: r.tf, data, events: r.events, faults: r.faults, secs: (Date.now() - t0) / 1000, msamples: r.N * p.oversample / 1e6, p }, bufs);
    }
  } catch (e) { post({ type: "error", id: m.id, idx: m.idx, message: String(e && e.message || e) }); }
}
if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) self.onmessage = (ev) => handle(ev.data, (msg, tr) => self.postMessage(msg, tr || []));`;
let workerURL = null, workerOK = true;
function makeWorker() {
  if (!workerOK) return null;
  try { if (!workerURL) workerURL = URL.createObjectURL(new Blob([WORKER_SRC], { type: "text/javascript" })); return new Worker(workerURL); }
  catch (e) { workerOK = false; log("Background workers are not available, so cases will run on the main thread.", "e"); return null; }
}
let mainHandle = null;
function fakeWorker() {
  if (!mainHandle) mainHandle = new Function(WORKER_SRC + "\nreturn handle;")();
  const w = { onmessage: null, terminate() { this.dead = true; } };
  w.postMessage = (m) => setTimeout(() => { if (!w.dead) mainHandle(m, (msg) => { if (!w.dead && w.onmessage) w.onmessage({ data: msg }); }); }, 10);
  return w;
}
const getWorker = () => makeWorker() || fakeWorker();
function nWorkers() { return Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1)); }
function log(msg, cls) {
  const d = document.createElement("div"); if (cls) d.className = cls;
  d.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
  const L = $("log"); L.appendChild(d); L.scrollTop = L.scrollHeight;
}
function downloadBlob(blob, name) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}

// ------------------------------------------------------------------ waveform preview
let PV = null, view = null, endSel = "both", pvWorker = null;
let RECS = [];   // imported COMTRADE records (see records.js)
const CANVASES = [...document.querySelectorAll("#plots canvas")];
function applyEndSel() {
  $("plots").classList.toggle("both", endSel === "both");
  $("col-local").style.display = endSel === "remote" ? "none" : "";
  $("col-remote").style.display = endSel === "local" ? "none" : "";
  document.querySelectorAll("#plots .lab").forEach((l) => { l.style.display = endSel === "both" ? "" : "none"; });
}
$("endSeg").querySelectorAll("button").forEach((b) => b.onclick = () => { endSel = b.dataset.e; $("endSeg").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); applyEndSel(); draw(); });
applyEndSel();
$("btnPreview").onclick = () => {
  const i = Number($("caseSel").value || 0); const ov = CASES[i]; if (!ov) return;
  if (pvWorker) pvWorker.terminate();
  pvWorker = getWorker();
  $("btnPreview").disabled = true; $("prevInfo").textContent = "Simulating…";
  pvWorker.onmessage = (ev) => {
    const m = ev.data;
    if (m.type === "progress") $("prevInfo").textContent = `Simulating… ${Math.round(m.f * 100)}%`;
    else if (m.type === "preview") {
      PV = m; secPerMsample = m.secs / m.msamples; $("staleNote").style.display = "none"; $("btnRecOnly").textContent = "View recorded only";
      PV.evg = []; for (const e of m.events || []) { const g0 = PV.evg[PV.evg.length - 1]; if (g0 && e.t - g0.t < 2e-4) g0.texts.push(e.text); else PV.evg.push({ t: e.t, texts: [e.text] }); }
      $("evList").innerHTML = PV.evg.length < 2 ? "" : `<div class="evh">Events</div>` + PV.evg.map((g0, j) => `<div><b>${j + 1}</b><span class="mono">${fx(g0.t * 1e3, 2)} ms</span><span>${g0.texts.join(" · ")}</span></div>`).join("");
      $("prevInfo").textContent = `${E.caseName(i + 1, m.p)}, ${m.N.toLocaleString()} samples at ${fsTxt(m.fs)}, ${m.secs.toFixed(2)} s`;
      if (!view || view.N !== m.N) view = { N: m.N, t0: 0, t1: m.N / m.fs };
      $("btnPreview").disabled = false; pvWorker.terminate(); pvWorker = null; pbInit(); onChange(); draw(); if (typeof runAnalysis === "function") runAnalysis();
    } else if (m.type === "error") { $("prevInfo").textContent = "Error: " + m.message; $("btnPreview").disabled = false; }
  };
  pvWorker.postMessage({ type: "preview", id: 0, ov });
};
$("caseSel").ondblclick = () => $("btnPreview").click();
$("caseSel").onchange = () => markStale();
$("btnRestale").onclick = () => $("btnPreview").click();
if (matchMedia("(pointer:coarse)").matches) $("zoomHint").textContent = "Swipe sideways across a plot to zoom. Full resets.";
// the plotted case no longer matches the selected case / current parameters
function markStale() {
  if (!PV || PV.rec || !$("prevInfo")) return;
  const cur = CASES[Number($("caseSel").value || 0)];
  const stale = !cur || JSON.stringify(E.resolveParams(cur)) !== JSON.stringify(PV.p);
  $("staleNote").style.display = stale ? "flex" : "none";
}
let autoPreviewed = false;
$("zoomSeg").querySelectorAll("button").forEach((b) => b.onclick = () => {
  if (!PV) return; const T = PV.N / PV.fs;
  if (b.dataset.z === "full") view = { N: PV.N, t0: 0, t1: T };
  else if (b.dataset.z === "fault") view = { N: PV.N, t0: Math.max(0, PV.tf - 0.01), t1: Math.min(T, PV.tf + 0.01) };
  else view = { N: PV.N, t0: Math.max(0, PV.tf - 0.0001), t1: Math.min(T, PV.tf + 0.001) };
  draw();
});
function niceTicks(a, b, n) {
  const span = b - a; if (!(span > 0)) return [a];
  const mag = Math.pow(10, Math.floor(Math.log10(span / n)));
  const step = [1, 2, 2.5, 5, 10].map((x) => x * mag).find((s) => span / s <= n) || 10 * mag;
  const out = []; for (let v = Math.ceil(a / step) * step; v <= b + 1e-12 * span; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}
const EXT_COL = ["--pa", "--pb", "--pc", "--pn", "--pn2", "--accent"];
function extSeries(end, unit) {
  const d = PV.data[end]; if (!d.ext) return [];
  const list = d.ext.filter((x) => (E.CHANNEL_INFO.find((c) => c[0] === x.id) || [])[2] === unit && !(d.Vl && /^V[ABC]l$/.test(x.id)));   // line voltage has its own plot
  return list.map((x, i) => { const ph = "ABC".indexOf(x.id.replace(/[lp]$/, "").slice(-1)); return [x.data, ph >= 0 ? ["--pa", "--pb", "--pc"][ph] : EXT_COL[(i + 3) % EXT_COL.length], 1.1, x.id]; });
}
function plotSpec(end, k) {
  const d = PV.data[end], useIN = PV.p.in_channel === "IN";
  if (k === 5) return { title: "Line voltage, phase to earth (L1, line side)", unit: "kV", series: d.Vl ? [[d.Vl[0], "--pa"], [d.Vl[1], "--pb"], [d.Vl[2], "--pc"]] : [] };
  if (k >= 3) {
    const unit = k === 3 ? "V" : "A", ser = extSeries(end, unit);
    return { title: `Other channels: ${ser.map((x) => x[3]).join(", ")}`, unit: unit === "V" ? "kV" : "kA", series: ser };
  }
  return [
    { title: "Bus voltage", unit: "kV", series: [[d.V[0], "--pa"], [d.V[1], "--pb"], [d.V[2], "--pc"]] },
    { title: PV.rec ? "Phase currents" : PV.p.fault_circuit === "L2" ? "L1 current (fault is on L2)" : "Faulted circuit current", unit: "kA", series: [[d.I[0], "--pa"], [d.I[1], "--pb"], [d.I[2], "--pc"]] },
    { title: PV.rec ? "Residual currents" : `Residual current (${useIN ? "IN" : "INp"} exported)`, unit: "kA", series: [[d.IN1, "--pn2", useIN ? 1.7 : 1], [d.INp, "--pn", useIN ? 1 : 1.7]] },
  ][k];
}
function legendHTML() {
  const useIN = PV ? PV.p.in_channel === "IN" : BASEP && BASEP.in_channel === "IN";
  return `<span><i style="background:var(--pa)"></i>A</span><span><i style="background:var(--pb)"></i>B</span><span><i style="background:var(--pc)"></i>C</span>` +
    `<span><i style="background:var(--pn2)"></i>IN, faulted line${useIN ? " (exported)" : ""}</span><span><i style="background:var(--pn)"></i>INp, parallel line${useIN ? "" : " (exported)"}</span>` +
    (PV && !PV.rec && RECS.some((r) => r.show) ? `<span><i style="background:repeating-linear-gradient(90deg,var(--ink2) 0 5px,transparent 5px 8px)"></i>recorded (dashed)</span>` : "");
}
const PAD = { l: 50, r: 10, t: 22, b: 20 };
function syncExtraCanvases() {
  for (const cv of CANVASES) { const k = Number(cv.dataset.k); if (k === 5) { cv.style.display = PV && !PV.rec && PV.data.local.Vl ? "" : "none"; continue; } if (k < 3) continue; const show = !!(PV && extSeries(cv.dataset.e, k === 3 ? "V" : "A").length); cv.style.display = show ? "" : "none"; }
}
function draw() {
  syncExtraCanvases();
  $("legend").innerHTML = legendHTML();
  const font = "11px " + cssv("--font");
  // shared y-range per plot row so both ends are directly comparable
  const ranges = [null, null, null, null, null, null];
  if (PV) {
    const fs = PV.fs, i0 = Math.max(0, Math.floor(view.t0 * fs)), i1 = Math.min(PV.N - 1, Math.ceil(view.t1 * fs));
    const endsOn = endSel === "both" ? ["local", "remote"] : [endSel];
    for (let k = 0; k < 6; k++) {
      let ymin = Infinity, ymax = -Infinity;
      for (const e of endsOn) for (const [a] of plotSpec(e, k).series) for (let i = i0; i <= i1; i++) { const v = a[i]; if (v < ymin) ymin = v; if (v > ymax) ymax = v; }
      if (k < 3 && !PV.rec) for (const e of endsOn) for (const o of recOverlay(e, k)) { const [a0, a1] = recIdx(o.rec, view.t0 - o.off, view.t1 - o.off); for (let i = a0; i <= a1; i++) { const v = o.a[i]; if (v < ymin) ymin = v; if (v > ymax) ymax = v; } }
      ymin *= 1e-3; ymax *= 1e-3; if (!(ymax > ymin)) { ymin -= 1; ymax += 1; }
      const padY = (ymax - ymin) * 0.07; ranges[k] = [ymin - padY, ymax + padY, i0, i1];
    }
  }
  for (const cv of CANVASES) {
    if (!cv.clientWidth) continue;
    const k = Number(cv.dataset.k), end = cv.dataset.e;
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); g.font = font;
    if (!PV) { g.fillStyle = cssv("--faint"); if (k === 0) g.fillText("Choose a case and press Simulate.", PAD.l, 44); continue; }
    const spec = plotSpec(end, k), fs = PV.fs;
    const [ymin, ymax, i0, i1] = ranges[k];
    const pw = W - PAD.l - PAD.r, ph = H - PAD.t - PAD.b;
    const X = (t) => PAD.l + (t - view.t0) / (view.t1 - view.t0) * pw;
    const Y = (v) => PAD.t + (1 - (v - ymin) / (ymax - ymin)) * ph;
    g.strokeStyle = cssv("--grid"); g.lineWidth = 1; g.fillStyle = cssv("--faint");
    for (const tv of niceTicks(view.t0 * 1e3, view.t1 * 1e3, Math.max(4, Math.floor(pw / 70)))) {
      const x = Math.round(X(tv / 1e3)) + 0.5; g.beginPath(); g.moveTo(x, PAD.t); g.lineTo(x, PAD.t + ph); g.stroke();
      const s = String(Number(tv.toPrecision(7))), tw = g.measureText(s).width; if (x + tw / 2 <= W - 2) g.fillText(s, x - tw / 2, H - 5);
    }
    for (const yv of niceTicks(ymin, ymax, 5)) { const y = Math.round(Y(yv)) + 0.5; g.beginPath(); g.moveTo(PAD.l, y); g.lineTo(PAD.l + pw, y); g.stroke(); const s = String(Number(yv.toPrecision(4))); g.fillText(s, PAD.l - 6 - g.measureText(s).width, y + 4); }
    g.fillStyle = cssv("--ink2"); g.font = "600 " + font; g.fillText(spec.title, PAD.l, 14);
    g.font = font; g.fillStyle = cssv("--faint"); const ut = `${spec.unit}  ·  ms`; g.fillText(ut, W - PAD.r - g.measureText(ut).width, 14);
    if (PV.evg && PV.evg.length > 1) {
      g.font = "600 10px " + cssv("--font"); let lastX = -1e9;
      PV.evg.forEach((e, j) => {
        if (e.t < view.t0 || e.t > view.t1) return;
        const x = Math.round(X(e.t)) + 0.5; g.strokeStyle = cssv("--muted"); g.globalAlpha = 0.45; g.setLineDash([2, 3]);
        g.beginPath(); g.moveTo(x, PAD.t); g.lineTo(x, PAD.t + ph); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
        if (k === 0 && x - lastX >= 16) { lastX = x; g.fillStyle = cssv("--muted"); g.fillText(String(j + 1), x + 3, PAD.t + 10); }
      });
      g.font = font;
    }
    if (PV.tf >= view.t0 && PV.tf <= view.t1) { g.strokeStyle = cssv("--fault"); g.globalAlpha = 0.55; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(X(PV.tf), PAD.t); g.lineTo(X(PV.tf), PAD.t + ph); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; }
    g.save(); g.beginPath(); g.rect(PAD.l, PAD.t, pw, ph); g.clip();
    for (const [a, c, lw] of spec.series) {
      g.strokeStyle = cssv(c); g.lineWidth = lw || 1.2; g.lineJoin = "round"; g.beginPath();
      const n = i1 - i0 + 1;
      if (n <= pw * 2) { for (let i = i0; i <= i1; i++) { const x = X(i / fs), y = Y(a[i] * 1e-3); if (i === i0) g.moveTo(x, y); else g.lineTo(x, y); } }
      else {
        const per = n / pw;
        for (let px = 0; px < pw; px++) {
          const s = i0 + Math.floor(px * per), e = Math.min(i1, i0 + Math.floor((px + 1) * per));
          let mn = Infinity, mx = -Infinity; for (let i = s; i <= e; i++) { const v = a[i]; if (v < mn) mn = v; if (v > mx) mx = v; }
          const x = PAD.l + px + 0.5; if (px === 0) g.moveTo(x, Y(mn * 1e-3)); else g.lineTo(x, Y(mn * 1e-3)); g.lineTo(x, Y(mx * 1e-3));
        }
      }
      g.stroke();
    }
    if (k < 3 && !PV.rec) for (const o of recOverlay(end, k)) {
      // recorded channel: dashed, on its own sample grid shifted onto the simulation time axis
      const [a0, a1] = recIdx(o.rec, view.t0 - o.off, view.t1 - o.off); if (a1 <= a0) continue;
      g.strokeStyle = cssv(o.col); g.lineWidth = 1.3; g.setLineDash([5, 3]); g.globalAlpha = 0.9; g.beginPath();
      const n = a1 - a0 + 1, tt = o.rec.t;
      if (n <= pw * 2) { for (let i = a0; i <= a1; i++) { const x = X(tt[i] + o.off), y = Y(o.a[i] * 1e-3); if (i === a0) g.moveTo(x, y); else g.lineTo(x, y); } }
      else {
        let i = a0;
        for (let px = 0; px < pw && i <= a1; px++) {
          const tEnd = view.t0 + (px + 1) / pw * (view.t1 - view.t0) - o.off; let mn = Infinity, mx = -Infinity;
          while (i <= a1 && tt[i] <= tEnd) { const v = o.a[i++]; if (v < mn) mn = v; if (v > mx) mx = v; }
          if (mn === Infinity) continue; const x = PAD.l + px + 0.5; g.moveTo(x, Y(mn * 1e-3)); g.lineTo(x, Y(mx * 1e-3) - 0.5);
        }
      }
      g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    }
    g.restore(); g.strokeStyle = cssv("--line"); g.strokeRect(PAD.l + 0.5, PAD.t + 0.5, pw - 1, ph - 1);
    if (PB.on && PB.t >= view.t0 && PB.t <= view.t1) {   // playback cursor
      const x = Math.round(X(PB.t)) + 0.5; g.strokeStyle = cssv("--accent"); g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, PAD.t); g.lineTo(x, PAD.t + ph); g.stroke(); g.lineWidth = 1;
    }
  }
}
window.addEventListener("resize", () => draw());

// ------------------------------------------------------------------ playback bar: one cursor for the diagram, the traces and the values
const PB = { on: false, t: 0, run: false, stages: [], last: 0, raf: 0 };
function pbInit() {
  PB.on = !!(PV && !PV.rec && PV.faults); $("pb").style.display = PB.on ? "" : "none"; pbStop();
  if (!PB.on) return;
  const T = PV.N / PV.fs;
  PB.stages = E.stageList(PV.events || [], PV.faults, T);
  $("pbEvs").innerHTML = PB.stages.map((sg, i) => `<button type="button" data-i="${i}">${sg.title}</button>`).join("");
  $("pbEvs").querySelectorAll("button").forEach((b) => b.onclick = () => { pbStop(); const sg = PB.stages[+b.dataset.i], cyc = 1 / PV.p.frequency_hz; pbSet(+b.dataset.i === 0 ? Math.max(0, sg.t1 - 0.25 * cyc) : Math.min(sg.t1 - 0.0002, sg.t0 + cyc)); });
  pbSet(Math.min(T, PV.tf + 1 / PV.p.frequency_hz));
}
const pbDft = (x, k1, Nc) => { const k0 = Math.max(0, k1 - Nc); let re = 0, im = 0; const w = 2 * Math.PI / Nc; for (let k = k0; k < k1; k++) { re += x[k] * Math.cos(w * k); im -= x[k] * Math.sin(w * k); } const n = Math.max(1, k1 - k0); return Math.hypot(re, im) * Math.SQRT2 / n; };
function pbSet(t, keepDraw) {
  if (!PB.on) return;
  const T = PV.N / PV.fs, f = PV.p.frequency_hz, cyc = 1 / f; t = Math.max(0, Math.min(T, t)); PB.t = t;
  $("pbSlider").value = String(Math.round(t / T * 10000));
  let si = 0; PB.stages.forEach((sg, i) => { if (t >= sg.t0) si = i; });
  const sg = PB.stages[si];
  $("pbEvs").querySelectorAll("button").forEach((b, i) => b.classList.toggle("on", i === si));
  $("pbStage").textContent = sg.title;
  $("pbClock").textContent = `${fx(t * 1e3, 2)} ms  (${t >= PV.tf ? "+" : "−"}${fx(Math.abs(t - PV.tf) * 1e3, 2)} ms from fault)`;
  // compact diagram
  const p = PV.p, xL = 34, xR = 326, y1 = 44, y2 = 92, Ll = p.line_length_km;
  const inSvc = p.scenario === "parallel_in_service";
  let g = `<path class="bus" d="M${xL} 22V112M${xR} 22V112"/><path class="w" d="M${xL} ${y1}H${xR}"/><path class="w${inSvc ? "" : " dim"}" d="M${xL} ${y2}H${xR}"/>`;
  g += `<text class="lbl" x="${xL}" y="14" text-anchor="middle">Local</text><text class="lbl" x="${xR}" y="14" text-anchor="middle">Remote</text>`;
  g += `<text class="lbl" x="180" y="${y1 - 6}" text-anchor="middle">L1</text><text class="lbl" x="180" y="${y2 - 6}" text-anchor="middle">L2</text>`;
  for (const [c, y] of [[1, y1], [2, y2]]) for (const [e, x0] of [["local", xL + 8], ["remote", xR - 38]]) {
    const open = sg.cb[e + c] || [], out = c === 2 && !inSvc;
    ["A", "B", "C"].forEach((ph, k) => {
      const op = out || open.includes(ph);
      g += `<rect class="pole ${op ? "open" : "closed"}" x="${x0 + 10 * k}" y="${y - 4}" width="8" height="8" rx="1"/>`;
      if (c === 1) g += `<text class="lbl" x="${x0 + 10 * k + 4}" y="${y - 8}" text-anchor="middle" style="font-size:8.5px">${ph}</text>`;
    });
  }
  (PV.faults || []).forEach((fl, k) => {
    if (!sg.faults[k]) return;
    const x = xL + 50 + (xR - xL - 100) * Math.min(1, Math.max(0, fl.loc / Ll)), y = fl.circuit === 2 ? y2 : y1, d = fl.circuit === 2 ? -1 : 1;
    if (fl.circuit === 12) { g += `<path style="fill:none;stroke:var(--fault);stroke-width:1.6" d="M${x} ${y1} L${x + 4} ${y1 + (y2 - y1) * .25} L${x - 4} ${y1 + (y2 - y1) * .5} L${x + 4} ${y1 + (y2 - y1) * .75} L${x} ${y2}"/><text class="flt" x="${x + 9}" y="${(y1 + y2) / 2 + 3}" style="font-size:10px">${fl.type}</text>`; return; }
    g += `<path class="bolt" transform="translate(${x} ${y}) scale(.7 ${0.7 * d})" d="M3 2 l-10 18 h7.5 l-6 16 l14 -21 h-7.5 l6.5 -13 z"/><text class="flt" x="${x + 9}" y="${y + d * 20}" style="font-size:10px">${fl.type}</text>`;
  });
  const openTxt = Object.entries(sg.cb).filter(([, o]) => o.length).map(([id, o]) => `${id.startsWith("local") ? "Local" : "Remote"} L${id.slice(-1)} pole ${o.slice().sort().join("")} open`);
  g += `<text class="lbl" x="180" y="128" text-anchor="middle" style="font-size:10px">${openTxt.length ? openTxt.join(", ") : "All poles closed"}</text>`;
  $("pbSld").innerHTML = g;
  // values at the cursor: one-cycle DFT ending at the cursor (RMS)
  const Nc = Math.max(4, Math.round(PV.fs / f)), k1 = Math.min(PV.N, Math.max(1, Math.round(t * PV.fs))), vb = p.voltage_kv * 1e3 / Math.sqrt(3);
  const ia = (v) => (v >= 1000 ? fx(v / 1e3, 2) + " kA" : fx(v, 0) + " A");
  let h = `<tr><th></th><th>A</th><th>B</th><th>C</th></tr>`;
  for (const e of ["local", "remote"]) {
    const d = PV.data[e], open = sg.cb[e + "1"] || [];
    h += `<tr class="grp"><td colspan="4">${e === "local" ? "Local End, L1" : "Remote End, L1"}</td></tr>`;
    h += `<tr><td>Current</td>${[0, 1, 2].map((i) => `<td>${open.includes("ABC"[i]) ? "Pole Open" : ia(pbDft(d.I[i], k1, Nc))}</td>`).join("")}</tr>`;
    h += `<tr><td>Line Voltage</td>${[0, 1, 2].map((i) => `<td>${fx(pbDft((d.Vl || d.V)[i], k1, Nc) / vb, 3)} pu</td>`).join("")}</tr>`;
  }
  $("pbTab").innerHTML = h;
  const lastEv = Math.max(0, ...(PV.events || []).map((e) => e.t).filter((x) => x <= t));
  $("pbNote").textContent = t < cyc ? "Phasors need one cycle of data: settling." : t - lastEv < cyc && (PV.events || []).some((e) => e.t <= t) ? "Phasors settling: less than one cycle since the last event. The waveforms are exact." : "Phasors (RMS) from a one-cycle DFT ending at the cursor.";
  // keep the cursor in view while playing
  if (PB.run && (t > view.t1 || t < view.t0)) { const w = view.t1 - view.t0; view = { N: PV.N, t0: Math.max(0, Math.min(T - w, t - 0.1 * w)), t1: 0 }; view.t1 = view.t0 + w; }
  if (!keepDraw) { cancelAnimationFrame(PB.raf); PB.raf = requestAnimationFrame(() => draw()); }
}
function pbStop() { PB.run = false; $("pbPlay").textContent = "Play"; }
function pbStep(now) {
  if (!PB.run) return;
  const dt = Math.min(0.1, (now - PB.last) / 1000); PB.last = now;
  const T = PV.N / PV.fs, nt = PB.t + dt * Number($("pbSpeed").value);
  pbSet(nt); if (nt >= T) { pbStop(); return; }
  requestAnimationFrame(pbStep);
}
$("pbPlay").onclick = () => { if (!PB.on) return; if (PB.run) return pbStop(); if (PB.t >= PV.N / PV.fs - 1e-9) pbSet(0); PB.run = true; $("pbPlay").textContent = "Pause"; PB.last = performance.now(); requestAnimationFrame(pbStep); };
$("pbSlider").oninput = () => { if (!PB.on) return; pbStop(); pbSet(Number($("pbSlider").value) / 10000 * PV.N / PV.fs); };
document.addEventListener("keydown", (e) => { if (!PB.on || !$("pb").offsetParent || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return; const st = 1 / PV.fs * Math.max(1, Math.round(PV.fs / 20000)); if (e.key === "ArrowRight") { pbStop(); pbSet(PB.t + st); } else if (e.key === "ArrowLeft") { pbStop(); pbSet(PB.t - st); } });
(function () {
  let drag = null;
  const tAt = (cv, x) => { const r = cv.getBoundingClientRect(); const pw = r.width - PAD.l - PAD.r; return view.t0 + Math.min(1, Math.max(0, (x - r.left - PAD.l) / pw)) * (view.t1 - view.t0); };
  const readout = (cv, x) => {
    const t = tAt(cv, x), i = Math.min(PV.N - 1, Math.max(0, Math.round(t * PV.fs))), f = (v) => (v * 1e-3).toFixed(2);
    const line = (e) => { const d = PV.data[e]; return `${e === "local" ? "L" : "R"}  V ${f(d.V[0][i])} ${f(d.V[1][i])} ${f(d.V[2][i])} kV   I ${f(d.I[0][i])} ${f(d.I[1][i])} ${f(d.I[2][i])} kA   IN ${f(d.IN1[i])}  INp ${f(d.INp[i])} kA`; };
    const ends = endSel === "both" ? ["local", "remote"] : [endSel];
    $("readout").textContent = `t ${(t * 1e3).toFixed(4)} ms (${((t - PV.tf) * 1e6).toFixed(1)} µs after fault)\n` + ends.map(line).join("\n");
  };
  for (const cv of CANVASES) {
    cv.addEventListener("pointerdown", (ev) => { if (!PV) return; drag = { cv, t: tAt(cv, ev.clientX), x: ev.clientX }; readout(cv, ev.clientX); });
    cv.addEventListener("pointercancel", () => { drag = null; draw(); });
    cv.addEventListener("pointermove", (ev) => {
      if (!PV) return;
      readout(cv, ev.clientX);
      if (drag) { draw(); const g = drag.cv.getContext("2d"), r = drag.cv.getBoundingClientRect(), x0 = drag.x - r.left, x1 = ev.clientX - r.left; g.fillStyle = cssv("--accent-soft"); g.fillRect(Math.min(x0, x1), PAD.t, Math.abs(x1 - x0), r.height - PAD.t - PAD.b); }
    });
    cv.addEventListener("dblclick", () => { if (PV) { view = { N: PV.N, t0: 0, t1: PV.N / PV.fs }; draw(); } });
  }
  window.addEventListener("pointerup", (ev) => {
    if (!drag) return; const t1 = tAt(drag.cv, ev.clientX), t0 = drag.t, dx = Math.abs(ev.clientX - drag.x); drag = null;
    if (dx > 4) { view = { N: PV.N, t0: Math.min(t0, t1), t1: Math.max(t0, t1) }; if (view.t1 - view.t0 < 3 / PV.fs) view.t1 = view.t0 + 3 / PV.fs; }
    else if (PB.on) { pbStop(); pbSet(t1); return; }
    draw();
  });
})();

// ------------------------------------------------------------------ export
let dirHandle = null, running = false, cancelFlag = false, pool = [], cancelResolve = null;
const canPickDir = typeof window.showDirectoryPicker === "function";
function setDest(d) {
  if (d === "dir" && !canPickDir) d = "zip";
  $("useZip").checked = d === "zip";
  $("destSeg").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.d === d));
  $("btnFolder").style.display = d === "dir" ? "" : "none";
  $("folderName").textContent = d === "dir" ? (dirHandle ? dirHandle.name : "No folder chosen yet") : (canPickDir ? "One ZIP with every case, index.csv and settings.json." : "One ZIP with every case. On a phone or tablet, use Share / Save to Files when it is ready.");
}
$("destSeg").querySelectorAll("button").forEach((b) => b.onclick = () => setDest(b.dataset.d));
if (!canPickDir) { const fb = $("destSeg").querySelector('[data-d="dir"]'); fb.disabled = true; fb.title = "Saving into a folder needs Edge or Chrome on a computer"; }
setDest("zip");
$("btnFmt").onclick = () => { document.querySelectorAll("#params details").forEach((d) => { d.open = d.dataset.title === "Recording"; }); if (matchMedia("(max-width:900px)").matches) $("tabs").querySelector('[data-t="params"]').click(); else { document.body.classList.add("side-open"); } const g = [...document.querySelectorAll("#params details")].find((d) => d.dataset.title === "Recording"); if (g) g.scrollIntoView({ block: "start" }); };
// finished ZIP: a visible card with Share (phone/tablet, also the installed iOS app, where a plain download does nothing) and Download
function showResult(blob, name) {
  $("expResult").style.display = ""; $("expName").textContent = name; $("expInfo").textContent = `${fmtBytes(blob.size)} · ready`;
  const files = [new File([blob], name, { type: "application/zip" }), new File([blob], name, { type: "application/octet-stream" })];
  const sharable = navigator.share && navigator.canShare ? files.find((f) => { try { return navigator.canShare({ files: [f] }); } catch (e) { return false; } }) : null;
  $("expShare").style.display = sharable ? "" : "none";
  $("expShare").onclick = async () => { try { await navigator.share({ files: [sharable], title: name }); } catch (e) { if (e.name !== "AbortError") { log("Share failed: " + e.message + ". Trying a download.", "e"); downloadBlob(blob, name); } } };
  $("expDl").onclick = () => downloadBlob(blob, name);
  $("expDl").style.display = IS_IOS_STANDALONE && sharable ? "none" : "";  // the installed iOS app ignores downloads
  $("expResult").scrollIntoView({ block: "nearest", behavior: "smooth" });
  // desktop browsers: download straight away as before; touch devices wait for a tap (iOS needs it)
  if (!matchMedia("(pointer:coarse)").matches || !sharable) { if (!IS_IOS_STANDALONE) downloadBlob(blob, name); }
}
const IS_IOS_STANDALONE = (navigator.standalone === true) || (/iP(hone|ad|od)|Macintosh/.test(navigator.userAgent) && "ontouchend" in document && matchMedia("(display-mode: standalone)").matches);
$("btnFolder").onclick = async () => {
  try { dirHandle = await window.showDirectoryPicker({ mode: "readwrite", id: "dcline-out" }); setDest("dir"); }
  catch (e) { if (e.name !== "AbortError") log("Folder access failed: " + e.message + " (use ZIP download)", "e"); }
};
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
class ZipWriter {
  constructor() { this.parts = []; this.cd = []; this.offset = 0; }
  add(name, u8) {
    const nm = new TextEncoder().encode(name), crc = crc32(u8), h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(12, 0x5c21, true);
    h.setUint32(14, crc, true); h.setUint32(18, u8.length, true); h.setUint32(22, u8.length, true); h.setUint16(26, nm.length, true);
    this.parts.push(new Blob([h.buffer, nm, u8])); this.cd.push({ nm, crc, size: u8.length, off: this.offset });
    this.offset += 30 + nm.length + u8.length;
    if (this.offset > 4.2e9) throw new Error("ZIP larger than 4 GB, please export to a folder instead");
  }
  finish() {
    const cds = []; let cdSize = 0;
    for (const e of this.cd) {
      const h = new DataView(new ArrayBuffer(46));
      h.setUint32(0, 0x02014b50, true); h.setUint16(4, 20, true); h.setUint16(6, 20, true); h.setUint16(8, 0x0800, true); h.setUint16(14, 0x5c21, true);
      h.setUint32(16, e.crc, true); h.setUint32(20, e.size, true); h.setUint32(24, e.size, true); h.setUint16(28, e.nm.length, true); h.setUint32(42, e.off, true);
      cds.push(new Blob([h.buffer, e.nm])); cdSize += 46 + e.nm.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, this.cd.length, true); end.setUint16(10, this.cd.length, true); end.setUint32(12, cdSize, true); end.setUint32(16, this.offset, true);
    return new Blob([...this.parts, ...cds, end.buffer], { type: "application/zip" });
  }
}
async function probeExt(dir) {
  for (const ext of ["cfg", "CFG"]) {
    const n = `__plas_probe_${Date.now()}.${ext}`;
    try { await dir.getFileHandle(n, { create: true }); try { await dir.removeEntry(n); } catch (e) { /* ignore */ } return ext; }
    catch (e) { if (!(e instanceof TypeError) && e.name !== "TypeError") throw e; }
  }
  return null;
}
async function writeOut(sink, name, data) {
  const u8 = typeof data === "string" ? new TextEncoder().encode(data) : (data instanceof Uint8Array ? data : new Uint8Array(data));
  if (sink.zip) sink.zip.add(name, u8);
  else { const fh = await sink.dir.getFileHandle(name, { create: true }); const w = await fh.createWritable(); await w.write(u8); await w.close(); }
}
function csvEsc(v) { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
$("btnRun").onclick = async () => {
  if (!CASES.length || running) return;
  const useZip = $("useZip").checked || !canPickDir;
  if (!useZip && !dirHandle) { await $("btnFolder").onclick(); if (!dirHandle) return; }
  if (!useZip) {
    try { if ((await dirHandle.queryPermission({ mode: "readwrite" })) !== "granted" && (await dirHandle.requestPermission({ mode: "readwrite" })) !== "granted") throw new Error("permission denied"); }
    catch (e) { log("No write access to the folder: " + e.message, "e"); return; }
  }
  const cases = CASES.slice(), settings = collectSettings();
  let sink = useZip ? { zip: new ZipWriter() } : { dir: dirHandle };
  const extMap = {};
  if (!useZip && cases.some((c) => E.resolveParams(c).comtrade_layout === "cfg_dat")) {
    // Chrome/Edge on Windows refuse to create *.cfg files from a web page (Chromium issue 380857453).
    const ok = await probeExt(dirHandle);
    if (ok === "CFG") { extMap.cfg = "CFG"; extMap.dat = "DAT"; log("This browser blocks “.cfg” names, so the files are saved with upper-case .CFG/.DAT extensions (valid COMTRADE).", "ok"); }
    else if (ok === null) {
      sink = { zip: new ZipWriter() };
      log("This browser does not allow web pages to save .cfg files into a folder (Chrome/Edge on Windows). The CFG+DAT files will be downloaded as a ZIP instead. To write straight into the folder, choose “Single .cff file” under Recording, File layout.", "e");
    }
  }
  running = true; cancelFlag = false; $("btnRun").disabled = true; $("btnCancel").disabled = false; $("expResult").style.display = "none";
  const nW = Math.min(nWorkers(), cases.length);
  log(`Starting ${cases.length} case(s) on ${nW} worker(s) → ${sink.zip ? "ZIP download" : "folder " + dirHandle.name}`);
  const t0 = performance.now();
  let next = 0, done = 0, failed = 0, msTotal = 0; const rows = [], partial = new Array(nW).fill(0);
  let writeChain = Promise.resolve();
  const upd = () => {
    const frac = (done + partial.reduce((a, b) => a + b, 0)) / cases.length;
    $("bar").style.width = (100 * frac).toFixed(1) + "%";
    const el = (performance.now() - t0) / 1000, eta = frac > 0.01 ? el / frac - el : NaN;
    $("progTxt").textContent = `${done}/${cases.length} cases · ${el.toFixed(0)} s elapsed${isFinite(eta) ? ` · about ${eta < 90 ? Math.ceil(eta) + " s" : (eta / 60).toFixed(1) + " min"} left` : ""}`;
  };
  await new Promise((resolveAll) => {
    cancelResolve = resolveAll; pool = [];
    const dispatch = (w, slot) => {
      if (cancelFlag || next >= cases.length) { w.terminate(); w.dead = true; if (pool.every((x) => x.dead)) resolveAll(); return; }
      const i = next++; partial[slot] = 0; w.postMessage({ type: "run", id: i, idx: i + 1, ov: cases[i] });
    };
    for (let s = 0; s < nW; s++) {
      const w = getWorker(); pool.push(w);
      w.onmessage = (ev) => {
        const m = ev.data;
        if (m.type === "progress") { partial[s] = m.f; upd(); return; }
        if (m.type === "done") {
          msTotal += m.msamples;
          const p = E.resolveParams(cases[m.idx - 1]);
          const row = { case: m.name, files: m.files.map((f) => f.base).join(";"), fault_type: p.fault_type, inception_angle_deg: p.inception_angle_deg, scenario: p.scenario,
            fault_resistance: p.fault_resistance, local_mva: p.local_mva, remote_mva: p.remote_mva, fault_location_km: p.fault_location_km, sampling_rate_hz: p.sampling_rate_hz, in_channel: p.in_channel, error: "" };
          for (const k of Object.keys(SWEEP)) if (!(k in row)) row[k] = cases[m.idx - 1][k];
          rows[m.idx - 1] = row;
          writeChain = writeChain.then(async () => { for (const f of m.files) for (const pt of f.parts) await writeOut(sink, `${f.base}.${extMap[pt.ext] || pt.ext}`, pt.data); })
            .catch((e) => { log("Write failed: " + e.message, "e"); cancelFlag = true; });
          if (cases.length <= 50 || m.idx % Math.ceil(cases.length / 50) === 0) log(`✓ ${m.name}`);
        } else if (m.type === "error") { failed++; rows[m.idx - 1] = { case: `C${String(m.idx).padStart(5, "0")}`, error: m.message }; log(`✗ case ${m.idx}: ${m.message}`, "e"); }
        done++; partial[s] = 0; upd(); dispatch(w, s);
      };
      dispatch(w, s);
    }
  });
  await writeChain;
  const secs = (performance.now() - t0) / 1000;
  if (done) secPerMsample = secs * nW / Math.max(msTotal, 1e-9);
  const keys = []; rows.forEach((r) => r && Object.keys(r).forEach((k) => { if (!keys.includes(k)) keys.push(k); }));
  const csv = [keys.join(",")].concat(rows.filter(Boolean).map((r) => keys.map((k) => csvEsc(r[k])).join(","))).join("\r\n") + "\r\n";
  try {
    await writeOut(sink, "index.csv", csv);
    await writeOut(sink, "settings.json", JSON.stringify(Object.assign({ app: "Parallel Line Analysis Studio", engine_version: E.ENGINE_VERSION }, settings), null, 2));
    if (sink.zip && done - failed > 0) { const blob = sink.zip.finish(), zn = `plas_comtrade_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.zip`; showResult(blob, zn); log(`ZIP ready (${fmtBytes(blob.size)}).`, "ok"); }
  } catch (e) { log("Write failed: " + e.message, "e"); }
  log(`${cancelFlag ? "Cancelled" : "Finished"}: ${done - failed} ok, ${failed} failed, ${secs.toFixed(1)} s.`, failed || cancelFlag ? "e" : "ok");
  running = false; $("btnCancel").disabled = true; onChange();
};
$("btnCancel").onclick = () => { cancelFlag = true; pool.forEach((w) => { w.terminate(); w.dead = true; }); log("Cancelling…", "e"); if (cancelResolve) cancelResolve(); };

// ------------------------------------------------------------------ install / offline (PWA)
let deferredInstall = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredInstall = e; $("installBtn").style.display = ""; });
window.addEventListener("appinstalled", () => { deferredInstall = null; $("installBtn").style.display = "none"; });
$("installBtn").onclick = async () => { if (!deferredInstall) return; deferredInstall.prompt(); try { await deferredInstall.userChoice; } catch (e) { /* ignore */ } deferredInstall = null; $("installBtn").style.display = "none"; };
function toast(msg, btn, fn) { $("toastTxt").textContent = msg; $("toastBtn").textContent = btn; $("toastBtn").onclick = fn; $("toast").style.display = "flex"; }
if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((reg) => {
    const ready = () => { $("offline").style.display = "inline-flex"; };
    if (reg.active) ready();
    navigator.serviceWorker.ready.then(ready);
    const offer = (w) => { if (w && navigator.serviceWorker.controller) toast("A new version is ready.", "Reload", () => { w.postMessage("skipWaiting"); }); };
    // a version downloaded during an earlier session may already be waiting: offer it now
    offer(reg.waiting);
    reg.addEventListener("updatefound", () => {
      const nw = reg.installing; if (!nw) return;
      nw.addEventListener("statechange", () => { if (nw.state === "installed") offer(nw); });
    });
    // an installed app on a phone is often resumed rather than reopened, so look for a new
    // version whenever it comes back to the foreground, and every 30 minutes while open
    let lastCheck = Date.now();
    const check = () => { if (navigator.onLine === false || Date.now() - lastCheck < 60e3) return; lastCheck = Date.now(); reg.update().catch(() => {}); };
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") check(); });
    window.addEventListener("online", check);
    setInterval(() => { lastCheck = 0; check(); }, 30 * 60e3);
    let reloading = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (!reloading && document.querySelector("#toast").style.display === "flex") { reloading = true; location.reload(); } });
  }).catch(() => { /* not fatal: the page still works online */ });
}

// ------------------------------------------------------------------ init
buildPanel(); buildSweepTable();

// ------------------------------------------------------------------ collapsible side panel (desktop only)
(() => {
  const HOVER_MS = 1500, LEAVE_MS = 500;
  const desk = matchMedia("(min-width:901px)"), B = document.body, side = $("params"), rail = $("rail");
  let tIn = 0, tOut = 0;
  const clear = () => { clearTimeout(tIn); clearTimeout(tOut); };
  const pinned = () => B.classList.contains("side-pin");
  const open = () => { clear(); B.classList.add("side-open"); };
  const close = () => { clear(); B.classList.remove("side-open"); };
  const setPin = (on) => {
    B.classList.toggle("side-pin", on); B.classList.remove("side-open");
    $("sidePin").title = on ? "Unpin: hide the panel when not in use" : "Pin: keep the panel open";
    try { localStorage.setItem("plas-side-pin", on ? "1" : "0"); } catch (e) { /* no storage */ }
    window.dispatchEvent(new Event("resize")); // plots re-fit to the new width
  };
  let saved = null; try { saved = localStorage.getItem("plas-side-pin"); } catch (e) { /* no storage */ }
  if (saved === "1") setPin(true);
  rail.addEventListener("click", open);
  rail.addEventListener("mouseenter", () => { if (desk.matches && !pinned()) { clear(); tIn = setTimeout(open, HOVER_MS); } });
  rail.addEventListener("mouseleave", () => clearTimeout(tIn));
  side.addEventListener("mouseenter", () => clearTimeout(tOut));
  side.addEventListener("mouseleave", (e) => {
    if (!desk.matches || pinned() || !B.classList.contains("side-open")) return;
    if (e.relatedTarget === null) return;                       // pointer went to a native dropdown or left the window
    const a = document.activeElement; if (a && a.tagName === "SELECT" && side.contains(a)) return;
    clearTimeout(tOut); tOut = setTimeout(close, LEAVE_MS);
  });
  side.addEventListener("click", (e) => {
    if (e.target.closest("#sidePin")) setPin(!pinned());
    else if (e.target.closest("#sideClose")) close();
  });
  document.addEventListener("mousedown", (e) => {
    if (B.classList.contains("side-open") && !pinned() && !side.contains(e.target) && !rail.contains(e.target)) close();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && B.classList.contains("side-open")) close(); });
  desk.addEventListener("change", () => close());
})();
applySettings({ base: {}, sweep: {}, sweep_mode: "product" });
setTheme(document.documentElement.dataset.theme || "dark");
