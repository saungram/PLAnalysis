"use strict";
const E = DCLineEngine;
const $ = (id) => document.getElementById(id);
$("ver").textContent = "engine v" + E.ENGINE_VERSION;

// ------------------------------------------------------------------ theme
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem("dcl-theme", t); } catch (e) { /* file:// without storage */ }
  $("themeBtn").innerHTML = t === "dark" ? ICON_SUN : ICON_MOON;
  $("themeBtn").title = t === "dark" ? "Switch to light theme" : "Switch to dark theme";
  draw(); renderNetwork();
}
const ICON_SUN = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`;
const ICON_MOON = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11z"/></svg>`;
$("helpBtn").onclick = () => $("help").showModal();
$("helpClose").onclick = () => $("help").close();
$("help").addEventListener("click", (ev) => { if (ev.target === $("help")) $("help").close(); });
$("themeBtn").onclick = () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
const cssv = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

// ------------------------------------------------------------------ tabs
$("tabs").querySelectorAll("button").forEach((b) => b.onclick = () => {
  $("tabs").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("on", t.id === "tab-" + b.dataset.t));
  if (b.dataset.t === "wave") draw();
});

// ------------------------------------------------------------------ parameter panel
const fsTxt = (f) => (f >= 1e6 ? f / 1e6 + " MHz" : f / 1e3 + " kHz");
const PANEL = [
  ["System", false, [
    ["voltage_kv", "Voltage", "kV"], ["frequency_hz", "Frequency", "Hz"],
    ["phase_sequence", "Phase sequence", "", ["ABC", "ACB"]]], (p) => `${p.voltage_kv} kV · ${p.frequency_hz} Hz · ${p.phase_sequence}`],
  ["Local source", false, [
    ["local_v_pu", "Voltage", "pu"], ["local_angle_deg", "Angle", "°"],
    ["local_mva", "Short-circuit power", "MVA"], ["local_z0_z1", "Z0/Z1", ""],
    ["local_xr", "X/R", ""]], (p) => `${p.local_v_pu}∠${p.local_angle_deg}° · ${p.local_mva} MVA`],
  ["Remote source", false, [
    ["remote_v_pu", "Voltage", "pu"], ["remote_angle_deg", "Angle", "°"],
    ["remote_mva", "Short-circuit power", "MVA"], ["remote_z0_z1", "Z0/Z1", ""],
    ["remote_xr", "X/R", ""]], (p) => `${p.remote_v_pu}∠${p.remote_angle_deg}° · ${p.remote_mva} MVA`],
  ["Line", false, [
    ["line_length_km", "Length", "km"], null,
    ["r1_ohm_km", "R1", "Ω/km"], ["x1_ohm_km", "X1", "Ω/km"],
    ["r0_ohm_km", "R0", "Ω/km"], ["x0_ohm_km", "X0", "Ω/km"],
    ["r0m_ohm_km", "R0M (mutual)", "Ω/km"], ["x0m_ohm_km", "X0M (mutual)", "Ω/km"],
    ["b1_us_km", "B1 (C1)", "µS/km"], ["b0_us_km", "B0 (C0)", "µS/km"],
    ["b0m_us_km", "B0M (inter-circuit)", "µS/km"], null,
    ["g1_us_km", "G1 (leakage)", "µS/km"], ["g0_us_km", "G0 (leakage)", "µS/km"],
    ["g0m_us_km", "G0M (inter-circuit)", "µS/km"]], (p) => `${p.line_length_km} km · B0M ${p.b0m_us_km} µS/km`],
  ["Base case", true, [
    ["fault_type", "Fault type", "", E.FAULT_TYPES],
    ["fault_resistance", "Fault resistance", "Ω"],
    ["fault_location_km", "Fault location from local end", "km", "loc"],
    ["inception_angle_deg", "Switching angle", "°"],
    ["angle_reference", "Angle reference", "", [["faulted_phase", "Faulted phase at fault point"], ["bus_A", "Phase A at local bus"]]],
    ["scenario", "Operation scenario", "", Object.entries(E.SCENARIOS)]], (p) => `${p.fault_type} · ${p.fault_resistance} Ω · ${p.inception_angle_deg}°`],
  ["Recording", true, [
    ["duration_ms", "Duration", "ms"], ["prefault_pct", "Prefault", "% of record"],
    ["sampling_rate_hz", "Sampling rate", "Hz", "fs"], ["oversample", "Internal oversampling", "×"],
    ["ends", "Record at", "", "ends"],
    ["in_channel", "Residual current channel (7th channel)", "", [["INp", "INp: residual current of the parallel line"], ["IN", "IN: residual current of the faulted line"]]],
    ["comtrade_format", "COMTRADE data format", "", [["ascii", "ASCII"], ["binary", "Binary 16-bit"], ["binary32", "Binary 32-bit (2013 only)"], ["float32", "Float 32 (2013 only)"]]],
    ["comtrade_rev", "Standard revision", "", [["2013", "2013 (latest)"], ["1999", "1999"]]],
    ["comtrade_layout", "File layout", "", [["cfg_dat", ".cfg + .dat pair"], ["cff", "Single .cff file (2013)"]]],
    ["vt_primary", "VT primary", "V"], ["vt_secondary", "VT secondary", "V"],
    ["ct_primary", "CT primary", "A"], ["ct_secondary", "CT secondary", "A"],
    ["station_name", "Station name", ""]], (p) => `${fsTxt(p.sampling_rate_hz)} · ${p.comtrade_format.toUpperCase()} ${p.comtrade_rev} · ${p.in_channel}`],
];
const FULL = new Set(["scenario", "angle_reference", "fault_location_km", "ends", "in_channel"]);
const FS_OPTIONS = [10000, 20000, 50000, 100000, 200000, 250000, 500000, 1000000, 2000000];
const chev = `<svg class="chev" width="10" height="10" viewBox="0 0 10 10"><path d="M3 1l4 4-4 4" stroke="currentColor" stroke-width="1.6" fill="none"/></svg>`;

function buildPanel() {
  const root = $("params"); root.innerHTML = "";
  PANEL.forEach(([title, open, fields], gi) => {
    const d = document.createElement("details");
    d.className = "card"; d.open = open;
    d.innerHTML = `<summary>${chev}${title}<span class="sumv" id="sum_${gi}"></span></summary><div class="body"><div class="grid"></div></div>`;
    const g = d.querySelector(".grid");
    for (const f of fields) {
      if (!f) { g.appendChild(document.createElement("div")); continue; }
      const [key, label, unit, opts] = f;
      const lab = document.createElement("label");
      lab.className = "f" + (FULL.has(key) ? " full" : "");
      lab.innerHTML = `<span>${label}${unit ? ` <span class="u">[${unit}]</span>` : ""}</span>`;
      let el;
      if (opts === "fs" || opts === "loc") {
        el = document.createElement("input"); el.type = "number"; el.step = "any";
        if (opts === "fs") { el.setAttribute("list", "fsList"); el.min = "1000"; }
      } else if (opts === "ends") {
        el = document.createElement("div"); el.className = "chips";
        el.innerHTML = `<label><input type="checkbox" value="local"> Local end</label><label><input type="checkbox" value="remote"> Remote end</label>`;
        el.querySelectorAll("input").forEach((c) => c.addEventListener("change", () => { syncChips(el); onChange(); }));
      } else if (Array.isArray(opts)) {
        el = document.createElement("select");
        for (const o of opts) { const op = document.createElement("option"); if (Array.isArray(o)) { op.value = o[0]; op.textContent = o[1]; } else { op.value = op.textContent = o; } el.appendChild(op); }
        el.addEventListener("change", onChange);
      } else if (key === "station_name") { el = document.createElement("input"); el.type = "text"; }
      else { el = document.createElement("input"); el.type = "number"; el.step = "any"; }
      el.id = "p_" + key; el.dataset.key = key;
      if (el.tagName !== "DIV") el.addEventListener("input", onChange);
      lab.appendChild(el);
      if (opts === "loc") { const h = document.createElement("span"); h.className = "hint2"; h.id = "locPct"; lab.appendChild(h); }
      g.appendChild(lab);
    }
    root.appendChild(d);
  });
  const dl = document.createElement("datalist"); dl.id = "fsList";
  for (const f of FS_OPTIONS) { const o = document.createElement("option"); o.value = f; o.label = fsTxt(f); dl.appendChild(o); }
  root.appendChild(dl);
  const btns = document.createElement("div");
  btns.className = "row"; btns.style.marginBottom = "14px";
  btns.innerHTML = `<button id="btnDefaults">Reset defaults</button><button id="btnLoad">Load settings…</button><button id="btnSave">Save settings</button><input type="file" id="fileLoad" accept=".json" style="display:none">`;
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
function setPanelValues(p) {
  for (const key of Object.keys(E.DEFAULTS)) {
    const el = $("p_" + key); if (!el) continue;
    if (key === "ends") { const ends = String(p.ends).split(",").map((s) => s.trim()); el.querySelectorAll("input").forEach((c) => { c.checked = ends.includes(c.value); }); syncChips(el); }
    else el.value = String(p[key]);
  }
}
function readPanel() {
  const base = {}; const errs = [];
  for (const key of Object.keys(E.DEFAULTS)) {
    const el = $("p_" + key); if (!el) continue;
    if (key === "ends") {
      const v = [...el.querySelectorAll("input:checked")].map((c) => c.value);
      if (!v.length) errs.push("Pick at least one recording end");
      base.ends = v.join(",") || "local";
    } else if (key === "comtrade_rev") base[key] = Number(el.value);
    else if (el.tagName === "SELECT" || el.type === "text") base[key] = el.value;
    else {
      const x = Number(el.value); const bad = el.value === "" || !isFinite(x);
      el.classList.toggle("bad", bad); if (bad) errs.push(`${key} is not a number`);
      base[key] = x;
    }
  }
  return { base, errs };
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
  const t = $("sweepTable"); t.innerHTML = "";
  for (const s of SWEEPS) {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td><input type="checkbox" id="sw_on_${s.key}"></td><td class="lbl">${s.label}</td><td id="sw_cell_${s.key}"></td><td class="hint">${s.hint || ""}</td>`;
    t.appendChild(tr);
    const cell = tr.querySelector(`#sw_cell_${s.key}`);
    if (s.kind === "chips") {
      const c = document.createElement("div"); c.className = "chips"; c.id = "sw_" + s.key;
      for (const o of s.opts) {
        const l = document.createElement("label");
        l.innerHTML = `<input type="checkbox" value="${o}"> ${s.labels ? s.labels[o] : o}`;
        l.querySelector("input").addEventListener("change", () => { syncChips(c); onChange(); });
        c.appendChild(l);
      }
      if (s.key === "fault_type") {
        const b = document.createElement("span"); b.className = "links";
        b.innerHTML = `<a href="#" data-a="all">all</a><a href="#" data-a="lg">1-ph</a><a href="#" data-a="none">none</a>`;
        b.querySelectorAll("a").forEach((a) => a.onclick = (ev) => {
          ev.preventDefault();
          c.querySelectorAll("input").forEach((i) => { i.checked = a.dataset.a === "all" ? true : a.dataset.a === "lg" ? ["AG", "BG", "CG"].includes(i.value) : false; });
          syncChips(c); onChange();
        });
        c.appendChild(b);
      }
      cell.appendChild(c);
    } else {
      const i = document.createElement("input"); i.type = "text"; i.id = "sw_" + s.key; i.addEventListener("input", onChange); cell.appendChild(i);
    }
    $("sw_on_" + s.key).addEventListener("change", onChange);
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
  return { _comment: "Parallel Line Analysis Studio settings (also usable with dcline_comtrade.py --config)", base, sweep, sweep_mode: sweepMode };
}
function applySettings(cfg) {
  const base = Object.assign({}, cfg.base || {});
  if (base.source_mva !== undefined) { base.local_mva = base.remote_mva = base.source_mva; delete base.source_mva; }
  setPanelValues(E.resolveParams(base));
  const sweep = {}, extra = {};
  for (const [k0, v] of Object.entries(cfg.sweep || {})) { const k = SWEEP_ALIASES[k0] || k0; if (SWEEPS.some((s) => s.key === k)) sweep[k] = v; else extra[k] = v; }
  setSweepValues(sweep);
  $("extraSweep").value = Object.keys(extra).length ? JSON.stringify(extra) : "";
  setMode(cfg.sweep_mode || "product");
  onChange();
}
function setMode(m) { sweepMode = m; $("modeSeg").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.m === m)); }
$("modeSeg").querySelectorAll("button").forEach((b) => b.onclick = () => { setMode(b.dataset.m); onChange(); });
function fmtBytes(b) { return b > 1e9 ? (b / 1e9).toFixed(2) + " GB" : b > 1e6 ? (b / 1e6).toFixed(1) + " MB" : (b / 1e3).toFixed(0) + " kB"; }
let secPerMsample = null, netTimer = null;
function onChange() {
  const a = readPanel(), b = readSweep();
  const errs = a.errs.concat(b.errs);
  let cases = [];
  try { BASEP = a.errs.length ? null : E.resolveParams(a.base); } catch (e) { BASEP = null; errs.push(e.message); }
  if (!errs.length) {
    try {
      cases = E.buildCases(a.base, b.sweep, sweepMode);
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
    $("locPct").textContent = `${(100 * BASEP.fault_location_km / BASEP.line_length_km).toFixed(1)} % of the line`;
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
    ["Estimated run time", est === null ? "<span class='small muted'>run a preview first</span>" : est < 90 ? Math.ceil(est) + " s" : (est / 60).toFixed(1) + " min"]]
    .map(([k, v]) => `<div class="kpi"><div class="k">${k}</div><div class="v">${v}</div></div>`).join("");
  const sel = $("caseSel"); const prev = sel.value; sel.innerHTML = "";
  cases.slice(0, 2000).forEach((c, i) => { const o = document.createElement("option"); o.value = i; o.textContent = E.caseName(i + 1, E.resolveParams(c)); sel.appendChild(o); });
  if (cases.length > 2000) { const o = document.createElement("option"); o.disabled = true; o.textContent = `… ${cases.length - 2000} more`; sel.appendChild(o); }
  if (prev !== "" && Number(prev) < Math.min(cases.length, 2000)) sel.value = prev;
  clearTimeout(netTimer); netTimer = setTimeout(renderNetwork, 60);
}

// ------------------------------------------------------------------ display helpers
const cabs = (c) => Math.hypot(c[0], c[1]);
const cang = (c) => Math.atan2(c[1], c[0]) * 180 / Math.PI;
const fx = (x, d) => Number(x).toFixed(d);
const g3 = (x) => String(Number(Number(x).toPrecision(3)));

// ------------------------------------------------------------------ single-line diagram
let SS = null, ssEnd = "local";
$("ssEndSeg").querySelectorAll("button").forEach((b) => b.onclick = () => { ssEnd = b.dataset.e; $("ssEndSeg").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); renderPhasors(); });
const earth = (x, y, st) => `<path class="earth" ${st ? `style="${st}"` : ""} d="M${x} ${y}v8M${x - 10} ${y + 8}h20M${x - 6} ${y + 12}h12M${x - 2} ${y + 16}h4"/>`;
function renderNetwork() {
  if (!BASEP) return;
  const p = BASEP;
  try { SS = E.steadyState(p); } catch (e) { SS = null; $("sld").innerHTML = `<text x="20" y="40" class="flt">${e.message}</text>`; return; }
  const L1y = 140, L2y = 240, xb1 = 230, xb2 = 770, xa = 270, xz = 730;
  const scen = p.scenario, inSvc = scen === "parallel_in_service";
  const d = p.fault_location_km, Ll = p.line_length_km;
  const xf = xa + 20 + (xz - xa - 40) * Math.min(1, Math.max(0, d / Ll));
  const zs = (mva, xr) => { const z = (p.voltage_kv ** 2) / mva, a = Math.atan(xr); return `${g3(z * Math.cos(a))}+j${g3(z * Math.sin(a))} Ω`; };
  const pq = (e) => { let P = 0, Q = 0; for (let i = 0; i < 3; i++) { P += e.V[i][0] * e.I[i][0] + e.V[i][1] * e.I[i][1]; Q += e.V[i][1] * e.I[i][0] - e.V[i][0] * e.I[i][1]; } return [P / 1e6, Q / 1e6]; };
  const [P1, Q1] = pq(SS.pre.local);
  const ends = String(p.ends).split(",");
  const useIN = p.in_channel === "IN";
  const cb = (x, y, closed) => `<rect class="cb ${closed ? "closed" : "open"}" x="${x - 7}" y="${y - 7}" width="14" height="14" rx="2"/>`;
  const ct = (x, y) => `<circle class="ct" cx="${x - 4}" cy="${y}" r="7"/><circle class="ct" cx="${x + 4}" cy="${y}" r="7"/>`;
  let s = `<text class="ttl" x="500" y="20" text-anchor="middle">${p.voltage_kv} kV · ${p.frequency_hz} Hz · ${p.phase_sequence}</text>`;
  // sources
  for (const [side, cx, bx] of [["local", 70, xb1], ["remote", 930, xb2]]) {
    const dir = side === "local" ? 1 : -1, ys = 190;
    s += `<line class="w" x1="${cx + 26 * dir}" y1="${ys}" x2="${bx}" y2="${ys}"/>`;
    const zx = (cx + 26 * dir + bx) / 2;
    s += `<rect class="zbox" x="${zx - 22}" y="${ys - 9}" width="44" height="18" rx="3"/><text class="lbl" x="${zx}" y="${ys + 4}" text-anchor="middle" style="font-size:10.5px">Zs</text>`;
    s += `<circle class="src" cx="${cx}" cy="${ys}" r="26"/><path d="M${cx - 12} ${ys} q6 -12 12 0 t12 0" fill="none" stroke-width="2" style="stroke:var(--ink2)"/>`;
    s += `<line class="w" x1="${cx}" y1="${ys + 26}" x2="${cx}" y2="${ys + 36}"/>${earth(cx, ys + 36)}`;
    const ta = side === "local" ? "start" : "end", tx = side === "local" ? 14 : 986;
    s += `<text class="ttl" x="${tx}" y="104" text-anchor="${ta}">${side === "local" ? "Local source" : "Remote source"}</text>`;
    s += `<text class="val" x="${tx}" y="122" text-anchor="${ta}">${fx(p[side + "_v_pu"], 2)} pu ∠${p[side + "_angle_deg"]}°</text>`;
    s += `<text class="lbl" x="${tx}" y="138" text-anchor="${ta}">${p[side + "_mva"]} MVA · X/R ${p[side + "_xr"]}</text>`;
    s += `<text class="lbl" x="${tx}" y="268" text-anchor="${ta}">Z0/Z1 ${p[side + "_z0_z1"]}</text>`;
    s += `<text class="lbl" x="${tx}" y="284" text-anchor="${ta}">Zs1 ${zs(p[side + "_mva"], p[side + "_xr"])}</text>`;
  }
  // buses
  s += `<line class="bus" x1="${xb1}" y1="110" x2="${xb1}" y2="270"/><line class="bus" x1="${xb2}" y1="110" x2="${xb2}" y2="270"/>`;
  s += `<text class="lbl" x="${xb1}" y="292" text-anchor="middle">Local bus</text><text class="lbl" x="${xb2}" y="292" text-anchor="middle">Remote bus</text>`;
  // L1 (faulted)
  s += `<line class="w" x1="${xb1}" y1="${L1y}" x2="${xb2}" y2="${L1y}"/>` + cb(xb1 + 18, L1y, true) + cb(xb2 - 18, L1y, true) + ct(xa - 2, L1y) + ct(xz + 2, L1y);
  s += `<text class="val" x="${xf > 500 ? 300 : 700}" y="${L1y - 10}" text-anchor="${xf > 500 ? "start" : "end"}">L1 · faulted circuit · P ${fx(P1, 0)} MW, Q ${fx(Q1, 0)} Mvar →</text>`;
  // L2 (parallel)
  const l2cls = inSvc ? "w" : scen === "parallel_out_open" ? "w dim dash" : "w dim";
  s += `<line class="w" x1="${xb1}" y1="${L2y}" x2="${xb1 + 11}" y2="${L2y}"/><line class="w" x1="${xb2 - 11}" y1="${L2y}" x2="${xb2}" y2="${L2y}"/>`;
  s += `<line class="${l2cls}" x1="${xb1 + 25}" y1="${L2y}" x2="${xb2 - 25}" y2="${L2y}"/>` + cb(xb1 + 18, L2y, inSvc) + cb(xb2 - 18, L2y, inSvc) + ct(xa - 2, L2y) + ct(xz + 2, L2y);
  if (scen === "parallel_out_grounded") s += `<line class="w" x1="${xa + 22}" y1="${L2y}" x2="${xa + 22}" y2="${L2y + 10}"/>${earth(xa + 22, L2y + 10)}<line class="w" x1="${xz - 22}" y1="${L2y}" x2="${xz - 22}" y2="${L2y + 10}"/>${earth(xz - 22, L2y + 10)}`;
  s += `<text class="${inSvc ? "val" : "lbl"}" x="500" y="${L2y + 22}" text-anchor="middle">L2 · parallel circuit · ${{ parallel_in_service: "in service", parallel_out_grounded: "out of service, earthed at both ends", parallel_out_open: "out of service, isolated" }[scen]}</text>`;
  // mutual coupling
  const xm = xf < 500 ? 590 : 310, ym = (L1y + L2y) / 2;
  s += `<path class="coup" d="M${xm} ${L1y + 8} C ${xm - 14} ${ym} ${xm - 14} ${ym} ${xm} ${L2y - 8}"/><path class="coup" d="M${xm + 8} ${L1y + 8} C ${xm + 22} ${ym} ${xm + 22} ${ym} ${xm + 8} ${L2y - 8}"/>`;
  s += `<text class="coupt" x="${xm + 26}" y="${L2y - 32}">Z0M ${p.r0m_ohm_km}+j${p.x0m_ohm_km} Ω/km</text><text class="coupt" x="${xm + 26}" y="${L2y - 17}">B0M ${p.b0m_us_km} µS/km</text>`;
  // fault
  s += `<path class="bolt" d="M${xf + 4} ${L1y + 2} l-12 22 h9 l-7 20 l17 -26 h-9 l8 -16 z"/>`;
  if (p.fault_type.endsWith("G")) s += `<line class="w" x1="${xf - 2}" y1="${L1y + 42}" x2="${xf - 2}" y2="${L1y + 48}" style="stroke:var(--fault)"/>${earth(xf - 2, L1y + 48, "stroke:var(--fault)")}`;
  const fa = xf > 500 ? "end" : "start", fxo = xf > 500 ? xf - 18 : xf + 18;
  const ifmax = Math.max(...SS.post.IF.map(cabs));
  s += `<text class="flt" x="${fxo}" y="${L1y + 24}" text-anchor="${fa}">${p.fault_type} · Rf ${p.fault_resistance} Ω · ${p.inception_angle_deg}°</text>`;
  s += `<text class="lbl" x="${fxo}" y="${L1y + 40}" text-anchor="${fa}">${g3(d)} km (${fx(100 * d / Ll, 0)} %) · If ${fx(ifmax / 1e3, 2)} kA</text>`;
  // recorders
  const fsT = fsTxt(p.sampling_rate_hz);
  for (const [end, x] of [["local", xa - 2], ["remote", xz + 2]]) {
    if (!ends.includes(end)) continue;
    const dir = end === "local" ? 1 : -1;
    s += `<path class="sig" d="M${x} ${L1y - 7} V68"/>`;
    s += `<path class="sig" d="M${x + 11 * dir} ${L2y} h${16 * dir} V${L1y + 14} H${x + 27 * dir} V${L1y - 26} H${x + 10 * dir} V68" style="${useIN ? "opacity:.25" : ""}"/>`;
    s += `<rect class="relay" x="${x - 66}" y="30" width="132" height="38" rx="8"/><text class="acc" x="${x}" y="46" text-anchor="middle">Recorder ${end === "local" ? "L" : "R"}</text>`;
    s += `<text class="lbl" x="${x}" y="61" text-anchor="middle" style="font-size:10.5px">3V + 3I + ${useIN ? "IN" : "INp"} · ${fsT}</text>`;
  }
  // line data
  s += `<rect class="pill" x="230" y="318" width="540" height="50" rx="10"/>`;
  s += `<text class="val" x="500" y="338" text-anchor="middle">${Ll} km · Z1 ${p.r1_ohm_km}+j${p.x1_ohm_km} · Z0 ${p.r0_ohm_km}+j${p.x0_ohm_km} Ω/km</text>`;
  s += `<text class="lbl" x="500" y="356" text-anchor="middle">B1 ${p.b1_us_km} µS/km · B0 ${p.b0_us_km} µS/km · record ${p.duration_ms} ms, ${p.prefault_pct} % prefault, ${fsT}</text>`;
  $("sld").innerHTML = s;
  renderPhasors();
}

// ------------------------------------------------------------------ phasor diagrams + table
function phasorSVG(items, title, unit, scaleTxt) {
  const R = 74, c = 100;
  const mx = Math.max(1e-12, ...items.map((it) => cabs(it.v)));
  let s = `<svg viewBox="0 0 200 200"><circle class="ring" cx="${c}" cy="${c}" r="${R}"/><circle class="ring" cx="${c}" cy="${c}" r="${R / 2}"/>`;
  s += `<line class="ax" x1="${c - R - 6}" y1="${c}" x2="${c + R + 6}" y2="${c}"/><line class="ax" x1="${c}" y1="${c - R - 6}" x2="${c}" y2="${c + R + 6}"/>`;
  const placed = [];
  for (const it of items) {
    const m = cabs(it.v) / mx * R, a = Math.atan2(it.v[1], it.v[0]);
    if (m < 1) continue;
    const x = c + m * Math.cos(a), y = c - m * Math.sin(a), col = cssv(it.col);
    const ah = Math.min(9, m * 0.35), aw = 0.42;
    s += `<line x1="${c}" y1="${c}" x2="${x}" y2="${y}" stroke="${col}" stroke-width="2.2" ${it.dash ? 'stroke-dasharray="4 3"' : ""}/>`;
    s += `<path d="M${x} ${y} L${x - ah * Math.cos(a - aw)} ${y + ah * Math.sin(a - aw)} L${x - ah * Math.cos(a + aw)} ${y + ah * Math.sin(a + aw)} Z" fill="${col}"/>`;
    let rr = m + 12, lx = c + rr * Math.cos(a), ly = c - rr * Math.sin(a);
    for (let k = 0; k < 6 && placed.some(([px, py]) => Math.hypot(px - lx, py - ly) < 14); k++) { rr += 13; lx = c + rr * Math.cos(a); ly = c - rr * Math.sin(a); }
    if (lx < 8 || lx > 192 || ly < 10 || ly > 196) { rr = m * 0.55; lx = c + rr * Math.cos(a) + 9 * Math.sin(a); ly = c - rr * Math.sin(a) + 9 * Math.cos(a); }
    placed.push([lx, ly]);
    s += `<text x="${lx}" y="${ly + 3}" text-anchor="middle" style="fill:${col};font-weight:650">${it.n}</text>`;
  }
  s += `</svg>`;
  return `<div class="ph"><div class="t">${title}<span style="float:right;font-weight:400;color:var(--faint)">max ${scaleTxt(mx)} ${unit}</span></div>${s}</div>`;
}
function renderPhasors() {
  if (!SS) return;
  const pre = SS.pre[ssEnd], post = SS.post[ssEnd];
  const V = (e) => [{ n: "A", v: e.V[0], col: "--pa" }, { n: "B", v: e.V[1], col: "--pb" }, { n: "C", v: e.V[2], col: "--pc" }];
  const I = (e) => [{ n: "A", v: e.I[0], col: "--pa" }, { n: "B", v: e.I[1], col: "--pb" }, { n: "C", v: e.I[2], col: "--pc" }, { n: "IN", v: e.IN, col: "--pn2", dash: 1 }, { n: "INp", v: e.INp, col: "--pn", dash: 1 }];
  const kv = (x) => fx(x / 1e3, 1), ka = (x) => fx(x / 1e3, 2);
  const endT = ssEnd === "local" ? "local end" : "remote end";
  $("phWrap").innerHTML = phasorSVG(V(pre), `Prefault voltages · ${endT}`, "kV", kv) + phasorSVG(I(pre), `Prefault currents · ${endT}`, "kA", ka) +
    phasorSVG(V(post), `Fault voltages · ${endT}`, "kV", kv) + phasorSVG(I(post), `Fault currents · ${endT}`, "kA", ka);
  const row = (name, col, a, b, u, d) => `<tr><td><span class="dot" style="background:var(${col})"></span><span class="q">${name}</span></td><td>${fx(cabs(a) * u, d)}</td><td>${fx(cang(a), 1)}°</td><td>${fx(cabs(b) * u, d)}</td><td>${fx(cang(b), 1)}°</td></tr>`;
  const exp = BASEP.in_channel;
  let t = `<tr><th></th><th>Prefault</th><th>∠</th><th>Fault</th><th>∠</th></tr>`;
  t += `<tr class="grp"><td colspan="5">Bus voltages, ${endT} [kV]</td></tr>`;
  ["A", "B", "C"].forEach((ph, i) => { t += row("V" + ph, ["--pa", "--pb", "--pc"][i], pre.V[i], post.V[i], 1e-3, 2); });
  t += `<tr class="grp"><td colspan="5">Currents into the line, ${endT} [A]</td></tr>`;
  ["A", "B", "C"].forEach((ph, i) => { t += row("I" + ph, ["--pa", "--pb", "--pc"][i], pre.I[i], post.I[i], 1, 0); });
  t += row(`IN, faulted line${exp === "IN" ? " ★" : ""}`, "--pn2", pre.IN, post.IN, 1, 0) + row(`INp, parallel line${exp === "INp" ? " ★" : ""}`, "--pn", pre.INp, post.INp, 1, 0);
  t += `<tr class="grp"><td colspan="5">Fault current at the fault point [A]</td></tr>`;
  ["A", "B", "C"].forEach((ph, i) => { t += row("If" + ph, ["--pa", "--pb", "--pc"][i], SS.pre.IF[i], SS.post.IF[i], 1, 0); });
  t += `<tr class="grp"><td colspan="5">★ = residual channel that is exported</td></tr>`;
  $("viTable").innerHTML = t;
  let m = `<tr><th>Line mode</th><th>Speed [km/s]</th><th>Zc [Ω]</th><th>R [Ω/km]</th><th>G [µS/km]</th></tr>`;
  for (const md of SS.modes) m += `<tr><td>${md.name}</td><td>${Math.round(md.v_kms).toLocaleString()}</td><td>${fx(md.Zc, 0)}</td><td>${fx(md.r, 3)}</td><td>${fx(md.g * 1e6, 3)}</td></tr>`;
  const tt = (km) => `${fx(km / SS.modes[2].v_kms * 1e6, 1)} µs`;
  m += `<tr class="grp"><td colspan="5">Aerial travel time: to fault ${tt(BASEP.fault_location_km)}, whole line ${tt(BASEP.line_length_km)}</td></tr>`;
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
  return { V, I: I1, INp: inp, IN1: in1 };
}
function handle(m, post) {
  try {
    if (m.type === "run") {
      let last = 0;
      const ex = DCLineEngine.exportCase(m.idx, m.ov, (f) => { const now = Date.now(); if (now - last > 150) { last = now; post({ type: "progress", id: m.id, f }); } });
      const files = ex.files.map((f) => ({ base: f.base, parts: f.parts.map((p) => ({ ext: p.ext, data: p.data.buffer })) }));
      const tr = []; files.forEach((f) => f.parts.forEach((p) => tr.push(p.data)));
      post({ type: "done", id: m.id, idx: m.idx, name: ex.name, files, msamples: ex.r.N * ex.p.oversample / 1e6 }, tr);
    } else if (m.type === "preview") {
      const t0 = Date.now();
      const p = DCLineEngine.resolveParams(m.ov);
      const r = DCLineEngine.simulate(p, (f) => post({ type: "progress", id: m.id, f }));
      const data = { local: packEnd(r, "local"), remote: packEnd(r, "remote") };
      const bufs = [];
      for (const e of ["local", "remote"]) { const d = data[e]; d.V.concat(d.I, [d.INp, d.IN1]).forEach((a) => bufs.push(a.buffer)); }
      post({ type: "preview", id: m.id, fs: r.fs, N: r.N, tf: r.tf, data, secs: (Date.now() - t0) / 1000, msamples: r.N * p.oversample / 1e6, p }, bufs);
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
let PV = null, view = null, endSel = "local", pvWorker = null;
$("endSeg").querySelectorAll("button").forEach((b) => b.onclick = () => { endSel = b.dataset.e; $("endSeg").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); draw(); });
$("btnPreview").onclick = () => {
  const i = Number($("caseSel").value || 0); const ov = CASES[i]; if (!ov) return;
  if (pvWorker) pvWorker.terminate();
  pvWorker = getWorker();
  $("btnPreview").disabled = true; $("prevInfo").textContent = "Simulating…";
  pvWorker.onmessage = (ev) => {
    const m = ev.data;
    if (m.type === "progress") $("prevInfo").textContent = `Simulating… ${Math.round(m.f * 100)}%`;
    else if (m.type === "preview") {
      PV = m; secPerMsample = m.secs / m.msamples;
      $("prevInfo").textContent = `${E.caseName(i + 1, m.p)} · ${m.N.toLocaleString()} samples at ${fsTxt(m.fs)} · ${m.secs.toFixed(2)} s`;
      if (!view || view.N !== m.N) view = { N: m.N, t0: 0, t1: m.N / m.fs };
      $("btnPreview").disabled = false; pvWorker.terminate(); pvWorker = null; onChange(); draw();
    } else if (m.type === "error") { $("prevInfo").textContent = "Error: " + m.message; $("btnPreview").disabled = false; }
  };
  pvWorker.postMessage({ type: "preview", id: 0, ov });
};
$("caseSel").ondblclick = () => $("btnPreview").click();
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
function plotSpecs() {
  const d = PV.data[endSel], useIN = PV.p.in_channel === "IN";
  return [
    { title: `Voltages · ${endSel} bus`, unit: "kV", series: [[d.V[0], "--pa"], [d.V[1], "--pb"], [d.V[2], "--pc"]] },
    { title: `Currents · faulted circuit, ${endSel} end`, unit: "kA", series: [[d.I[0], "--pa"], [d.I[1], "--pb"], [d.I[2], "--pc"]] },
    { title: `Residual currents · exported: ${useIN ? "IN" : "INp"}`, unit: "kA", series: [[d.IN1, "--pn2", useIN ? 1.8 : 1], [d.INp, "--pn", useIN ? 1 : 1.8]] },
  ];
}
function legendHTML() {
  const useIN = PV ? PV.p.in_channel === "IN" : BASEP && BASEP.in_channel === "IN";
  return `<span><i style="background:var(--pa)"></i>A</span><span><i style="background:var(--pb)"></i>B</span><span><i style="background:var(--pc)"></i>C</span>` +
    `<span><i style="background:var(--pn2)"></i>IN, faulted line${useIN ? " (exported)" : ""}</span><span><i style="background:var(--pn)"></i>INp, parallel line${useIN ? "" : " (exported)"}</span>`;
}
const PAD = { l: 54, r: 12, t: 22, b: 22 };
function draw() {
  $("legend").innerHTML = legendHTML();
  const font = "11px " + cssv("--font");
  for (let k = 0; k < 3; k++) {
    const cv = $("cv" + k); if (!cv.clientWidth) continue;
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); g.font = font;
    if (!PV) { g.fillStyle = cssv("--faint"); if (k === 0) g.fillText("Choose a case and press “Simulate and plot”.", PAD.l, 44); continue; }
    const spec = plotSpecs()[k], fs = PV.fs, N = PV.N;
    const i0 = Math.max(0, Math.floor(view.t0 * fs)), i1 = Math.min(N - 1, Math.ceil(view.t1 * fs));
    const pw = W - PAD.l - PAD.r, ph = H - PAD.t - PAD.b;
    let ymin = Infinity, ymax = -Infinity;
    for (const [a] of spec.series) for (let i = i0; i <= i1; i++) { const v = a[i]; if (v < ymin) ymin = v; if (v > ymax) ymax = v; }
    ymin *= 1e-3; ymax *= 1e-3;
    if (!(ymax > ymin)) { ymin -= 1; ymax += 1; }
    const padY = (ymax - ymin) * 0.07; ymin -= padY; ymax += padY;
    const X = (t) => PAD.l + (t - view.t0) / (view.t1 - view.t0) * pw;
    const Y = (v) => PAD.t + (1 - (v - ymin) / (ymax - ymin)) * ph;
    g.strokeStyle = cssv("--grid"); g.lineWidth = 1; g.fillStyle = cssv("--muted");
    for (const tv of niceTicks(view.t0 * 1e3, view.t1 * 1e3, 10)) {
      const x = X(tv / 1e3); g.beginPath(); g.moveTo(x, PAD.t); g.lineTo(x, PAD.t + ph); g.stroke();
      const s = String(Number(tv.toPrecision(7))), tw = g.measureText(s).width; if (x + tw / 2 <= W - 2) g.fillText(s, x - tw / 2, H - 6);
    }
    for (const yv of niceTicks(ymin, ymax, 5)) { const y = Y(yv); g.beginPath(); g.moveTo(PAD.l, y); g.lineTo(PAD.l + pw, y); g.stroke(); g.fillText(String(Number(yv.toPrecision(4))), 6, y + 4); }
    g.fillStyle = cssv("--ink2"); g.font = "600 " + font; g.fillText(`${spec.title}  [${spec.unit}]`, PAD.l, 14); g.font = font;
    g.fillStyle = cssv("--faint"); g.fillText("time [ms]", W - 62, 14);
    if (PV.tf >= view.t0 && PV.tf <= view.t1) { g.strokeStyle = cssv("--fault"); g.globalAlpha = 0.6; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(X(PV.tf), PAD.t); g.lineTo(X(PV.tf), PAD.t + ph); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; }
    g.save(); g.beginPath(); g.rect(PAD.l, PAD.t, pw, ph); g.clip();
    for (const [a, c, lw] of spec.series) {
      g.strokeStyle = cssv(c); g.lineWidth = lw || 1.2; g.beginPath();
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
    g.restore(); g.strokeStyle = cssv("--line"); g.strokeRect(PAD.l + 0.5, PAD.t + 0.5, pw, ph);
  }
}
window.addEventListener("resize", () => draw());
(function () {
  let drag = null;
  const tAt = (cv, ev) => { const r = cv.getBoundingClientRect(); const pw = r.width - PAD.l - PAD.r; return view.t0 + Math.min(1, Math.max(0, (ev.clientX - r.left - PAD.l) / pw)) * (view.t1 - view.t0); };
  for (let k = 0; k < 3; k++) {
    const cv = $("cv" + k);
    cv.addEventListener("mousedown", (ev) => { if (PV) drag = { cv, t: tAt(cv, ev), x: ev.clientX }; });
    cv.addEventListener("mousemove", (ev) => {
      if (!PV) return;
      const t = tAt(cv, ev), i = Math.min(PV.N - 1, Math.max(0, Math.round(t * PV.fs))), d = PV.data[endSel], f = (x) => (x * 1e-3).toFixed(2);
      $("readout").textContent = `t ${(t * 1e3).toFixed(4)} ms (${((t - PV.tf) * 1e6).toFixed(1)} µs after fault) | V ${f(d.V[0][i])} ${f(d.V[1][i])} ${f(d.V[2][i])} kV | I ${f(d.I[0][i])} ${f(d.I[1][i])} ${f(d.I[2][i])} kA | IN ${f(d.IN1[i])} INp ${f(d.INp[i])} kA`;
      if (drag) { draw(); const g = drag.cv.getContext("2d"), r = drag.cv.getBoundingClientRect(), x0 = drag.x - r.left, x1 = ev.clientX - r.left; g.fillStyle = cssv("--accent-soft"); g.fillRect(Math.min(x0, x1), PAD.t, Math.abs(x1 - x0), r.height - PAD.t - PAD.b); }
    });
    cv.addEventListener("dblclick", () => { if (PV) { view = { N: PV.N, t0: 0, t1: PV.N / PV.fs }; draw(); } });
  }
  window.addEventListener("mouseup", (ev) => {
    if (!drag) return; const t1 = tAt(drag.cv, ev), t0 = drag.t, dx = Math.abs(ev.clientX - drag.x); drag = null;
    if (dx > 4) { view = { N: PV.N, t0: Math.min(t0, t1), t1: Math.max(t0, t1) }; if (view.t1 - view.t0 < 3 / PV.fs) view.t1 = view.t0 + 3 / PV.fs; }
    draw();
  });
})();

// ------------------------------------------------------------------ export
let dirHandle = null, running = false, cancelFlag = false, pool = [], cancelResolve = null;
const canPickDir = typeof window.showDirectoryPicker === "function";
if (!canPickDir) { $("btnFolder").disabled = true; $("folderName").textContent = "(folder export needs Edge or Chrome; a ZIP will be downloaded)"; $("useZip").checked = true; $("useZip").disabled = true; }
$("btnFolder").onclick = async () => {
  try { dirHandle = await window.showDirectoryPicker({ mode: "readwrite", id: "dcline-out" }); $("folderName").textContent = "→ " + dirHandle.name; $("useZip").checked = false; }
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
      log("This browser does not allow web pages to save .cfg files into a folder (Chrome/Edge on Windows). The CFG+DAT files will be downloaded as a ZIP instead. To write straight into the folder, choose “Single .cff file” under Recording → File layout.", "e");
    }
  }
  running = true; cancelFlag = false; $("btnRun").disabled = true; $("btnCancel").disabled = false;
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
    if (sink.zip && done - failed > 0) { const blob = sink.zip.finish(); downloadBlob(blob, `plas_comtrade_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.zip`); log(`ZIP ready (${fmtBytes(blob.size)}).`, "ok"); }
  } catch (e) { log("Write failed: " + e.message, "e"); }
  log(`${cancelFlag ? "Cancelled" : "Finished"}: ${done - failed} ok, ${failed} failed, ${secs.toFixed(1)} s.`, failed || cancelFlag ? "e" : "ok");
  running = false; $("btnCancel").disabled = true; onChange();
};
$("btnCancel").onclick = () => { cancelFlag = true; pool.forEach((w) => { w.terminate(); w.dead = true; }); log("Cancelling…", "e"); if (cancelResolve) cancelResolve(); };

// ------------------------------------------------------------------ init
buildPanel(); buildSweepTable();
applySettings({ base: {}, sweep: {}, sweep_mode: "product" });
setTheme(document.documentElement.dataset.theme || "dark");
