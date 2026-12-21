// ============================================================================
// DCLine engine: double-circuit line fault simulation + COMTRADE writer.
// JavaScript port of dcline_comtrade.py (same model, same results).
// Works in browsers, Web Workers and Node.js.
// ============================================================================
"use strict";

const ENGINE_VERSION = "1.4.0";

const DEFAULTS = {
  voltage_kv: 400.0, frequency_hz: 50.0, phase_sequence: "ABC",
  local_v_pu: 1.00, local_angle_deg: 0.0, local_mva: 5000.0, local_z0_z1: 1.0, local_xr: 10.0,
  remote_v_pu: 1.05, remote_angle_deg: -15.0, remote_mva: 5000.0, remote_z0_z1: 1.0, remote_xr: 10.0,
  line_length_km: 100.0,
  r1_ohm_km: 0.015, x1_ohm_km: 0.25,
  r0_ohm_km: 0.20, x0_ohm_km: 0.75,
  r0m_ohm_km: 0.10, x0m_ohm_km: 0.50,
  b1_us_km: 5.00, b0_us_km: 3.00, b0m_us_km: 2.0,
  g1_us_km: 0.1, g0_us_km: 0.1, g0m_us_km: 0.0,
  fault_type: "AG", fault_resistance: 0.0, fault_location_km: 30.0,
  inception_angle_deg: 60.0, angle_reference: "faulted_phase",
  scenario: "parallel_in_service",
  duration_ms: 200.0, prefault_pct: 30.0, sampling_rate_hz: 200000.0, oversample: 1,
  ends: "local,remote", in_channel: "INp",
  vt_primary: 400000.0, vt_secondary: 110.0, ct_primary: 2000.0, ct_secondary: 1.0,
  comtrade_format: "ascii", comtrade_rev: 2013, comtrade_layout: "cff",
  negative_mode_r: "clamp", station_name: "DCLINE_SIM",
};
const STRING_KEYS = new Set(["phase_sequence", "fault_type", "angle_reference", "scenario",
  "ends", "comtrade_format", "comtrade_layout", "negative_mode_r", "station_name", "in_channel"]);

const ALIASES = {
  source_mva: ["local_mva", "remote_mva"], source_xr: ["local_xr", "remote_xr"],
  source_z0_z1: ["local_z0_z1", "remote_z0_z1"], rf: ["fault_resistance"],
  angle: ["inception_angle_deg"], switching_angle: ["inception_angle_deg"],
  location: ["fault_location_km"],
};

const SCENARIOS = {
  parallel_in_service: "Parallel circuit in service",
  parallel_out_grounded: "Parallel circuit out of service, earthed at both ends",
  parallel_out_open: "Parallel circuit out of service, isolated",
};
const SCEN_SHORT = { parallel_in_service: "PIS", parallel_out_grounded: "POG", parallel_out_open: "POO" };
const FAULT_TYPES = ["AG", "BG", "CG", "AB", "BC", "CA", "ABG", "BCG", "CAG", "ABC", "ABCG"];
const FAULT_ALIASES = { BA: "AB", CB: "BC", AC: "CA", BAG: "ABG", CBG: "BCG", ACG: "CAG",
  ABCN: "ABCG", LLL: "ABC", LLLG: "ABCG" };
const R_ON = 1e-3;

function normaliseFault(ft) {
  let f = String(ft).toUpperCase().replace(/[-_ ]/g, "");
  f = FAULT_ALIASES[f] || f;
  if (!FAULT_TYPES.includes(f)) throw new Error(`unknown fault type ${ft}`);
  return f;
}

function resolveParams(ov) {
  const p = Object.assign({}, DEFAULTS);
  for (const [k, v] of Object.entries(ov || {})) {
    if (k === "fault_location_pct" || k.startsWith("_")) continue;
    if (ALIASES[k]) for (const kk of ALIASES[k]) p[kk] = v;
    else if (k in DEFAULTS) p[k] = v;
    else throw new Error(`unknown parameter ${k}`);
  }
  for (const k of Object.keys(DEFAULTS)) {
    if (!STRING_KEYS.has(k)) {
      const x = Number(p[k]);
      if (!isFinite(x)) throw new Error(`parameter ${k} must be a number (got ${p[k]})`);
      p[k] = x;
    } else p[k] = String(p[k]);
  }
  if (ov && ov.fault_location_pct !== undefined)
    p.fault_location_km = Number(ov.fault_location_pct) / 100 * p.line_length_km;
  p.fault_type = normaliseFault(p.fault_type);
  p.oversample = Math.max(1, Math.round(p.oversample));
  if (!SCENARIOS[p.scenario]) throw new Error(`unknown scenario ${p.scenario}`);
  if (!["IN", "INP"].includes(p.in_channel.toUpperCase())) throw new Error("in_channel must be IN or INp");
  p.in_channel = p.in_channel.toUpperCase() === "IN" ? "IN" : "INp";
  p.comtrade_rev = Math.round(p.comtrade_rev);
  if (![1999, 2013].includes(p.comtrade_rev)) throw new Error("comtrade_rev must be 1999 or 2013");
  p.comtrade_layout = p.comtrade_layout.toLowerCase();
  if (!["cfg_dat", "cff"].includes(p.comtrade_layout)) throw new Error("comtrade_layout must be cfg_dat or cff");
  if (p.comtrade_layout === "cff") p.comtrade_rev = 2013;
  if (!(p.voltage_kv > 0)) throw new Error("System voltage must be > 0 (got " + p.voltage_kv + ")");
  if (!(p.frequency_hz > 0)) throw new Error("Frequency must be > 0 (got " + p.frequency_hz + ")");
  if (!(p.line_length_km > 0)) throw new Error("Line length must be > 0 (got " + p.line_length_km + ")");
  if (!(p.local_mva > 0)) throw new Error("Local source MVA must be > 0 (got " + p.local_mva + ")");
  if (!(p.remote_mva > 0)) throw new Error("Remote source MVA must be > 0 (got " + p.remote_mva + ")");
  if (!(p.local_v_pu >= 0)) throw new Error("Local source voltage must be ≥ 0 (got " + p.local_v_pu + ")");
  if (!(p.remote_v_pu >= 0)) throw new Error("Remote source voltage must be ≥ 0 (got " + p.remote_v_pu + ")");
  if (!(p.local_xr >= 0)) throw new Error("Local X/R must be ≥ 0 (got " + p.local_xr + ")");
  if (!(p.remote_xr >= 0)) throw new Error("Remote X/R must be ≥ 0 (got " + p.remote_xr + ")");
  if (!(p.local_z0_z1 > 0)) throw new Error("Local Z0/Z1 must be > 0 (got " + p.local_z0_z1 + ")");
  if (!(p.remote_z0_z1 > 0)) throw new Error("Remote Z0/Z1 must be > 0 (got " + p.remote_z0_z1 + ")");
  if (!(p.x1_ohm_km > 0)) throw new Error("X1 must be > 0 (got " + p.x1_ohm_km + ")");
  if (!(p.x0_ohm_km > 0)) throw new Error("X0 must be > 0 (got " + p.x0_ohm_km + ")");
  if (!(p.r1_ohm_km >= 0)) throw new Error("R1 must be ≥ 0 (got " + p.r1_ohm_km + ")");
  if (!(p.r0_ohm_km >= 0)) throw new Error("R0 must be ≥ 0 (got " + p.r0_ohm_km + ")");
  if (!(p.b1_us_km > 0)) throw new Error("B1 must be > 0 (got " + p.b1_us_km + ")");
  if (!(p.b0_us_km > 0)) throw new Error("B0 must be > 0 (got " + p.b0_us_km + ")");
  if (!(p.g1_us_km >= 0)) throw new Error("G1 must be ≥ 0 (got " + p.g1_us_km + ")");
  if (!(p.g0_us_km >= 0)) throw new Error("G0 must be ≥ 0 (got " + p.g0_us_km + ")");
  if (!(p.fault_resistance >= 0)) throw new Error("Fault resistance must be ≥ 0 (got " + p.fault_resistance + ")");
  if (!(p.duration_ms > 0)) throw new Error("Duration must be > 0 (got " + p.duration_ms + ")");
  if (!(p.prefault_pct >= 0)) throw new Error("Prefault must be ≥ 0 (got " + p.prefault_pct + ")");
  if (!(p.sampling_rate_hz >= 1000)) throw new Error("Sampling rate must be ≥ 1000 (got " + p.sampling_rate_hz + ")");
  if (!(p.vt_primary > 0)) throw new Error("VT primary must be > 0 (got " + p.vt_primary + ")");
  if (!(p.vt_secondary > 0)) throw new Error("VT secondary must be > 0 (got " + p.vt_secondary + ")");
  if (!(p.ct_primary > 0)) throw new Error("CT primary must be > 0 (got " + p.ct_primary + ")");
  if (!(p.ct_secondary > 0)) throw new Error("CT secondary must be > 0 (got " + p.ct_secondary + ")");
  if (!(p.prefault_pct < 100)) throw new Error("Prefault must be below 100 % of the record");
  if (!(p.fault_location_km >= 0 && p.fault_location_km <= p.line_length_km)) throw new Error(`Fault location must be between 0 and ${p.line_length_km} km (got ${p.fault_location_km})`);
  if (!(p.b0m_us_km < p.b0_us_km)) throw new Error("B0M must be smaller than B0");
  if (!(p.sampling_rate_hz <= 1e7)) throw new Error("Sampling rate must be at most 10 MHz");
  return p;
}

// ---------------------------------------------------------------- complex utils
const C = {
  mul: (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]],
  div: (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; },
  add: (a, b) => [a[0] + b[0], a[1] + b[1]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1]],
  exp: (th) => [Math.cos(th), Math.sin(th)],
  abs: (a) => Math.hypot(a[0], a[1]),
  arg: (a) => Math.atan2(a[1], a[0]),
};

function csolve(A, b) { // A: n x n array of [re,im]; b: n of [re,im]  (Gauss, partial pivot)
  const n = b.length;
  const M = A.map((r, i) => r.map((x) => [x[0], x[1]]).concat([[b[i][0], b[i][1]]]));
  for (let c = 0; c < n; c++) {
    let piv = c, best = C.abs(M[c][c]);
    for (let r = c + 1; r < n; r++) { const v = C.abs(M[r][c]); if (v > best) { best = v; piv = r; } }
    if (best === 0) throw new Error("singular network matrix");
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = C.div(M[r][c], M[c][c]);
      if (f[0] === 0 && f[1] === 0) continue;
      for (let k = c; k <= n; k++) M[r][k] = C.sub(M[r][k], C.mul(f, M[c][k]));
    }
  }
  const x = new Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s = C.sub(s, C.mul(M[r][k], x[k]));
    x[r] = C.div(s, M[r][r]);
  }
  return x;
}

function rinv(A) { // real matrix inverse (Gauss-Jordan)
  const n = A.length;
  const M = A.map((r, i) => r.slice().concat(Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))));
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (M[piv][c] === 0) throw new Error("singular matrix");
    [M[c], M[piv]] = [M[piv], M[c]];
    const d = M[c][c];
    for (let k = 0; k < 2 * n; k++) M[c][k] /= d;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c];
      if (f === 0) continue;
      for (let k = 0; k < 2 * n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r) => r.slice(n));
}

function cinv3(Z) { // 3x3 complex inverse via solving with identity columns
  const cols = [0, 1, 2].map((j) => csolve(Z, [0, 1, 2].map((i) => [i === j ? 1 : 0, 0])));
  return [0, 1, 2].map((i) => [0, 1, 2].map((j) => cols[j][i]));
}

// ---------------------------------------------------------------- line model
function modalT() {
  const s2 = Math.sqrt(2), s6 = Math.sqrt(6);
  const cols = [[1, 1, 1, 1, 1, 1].map((x) => x / s6), [1, 1, 1, -1, -1, -1].map((x) => x / s6),
    [1, -1, 0, 0, 0, 0].map((x) => x / s2), [1, 1, -2, 0, 0, 0].map((x) => x / s6),
    [0, 0, 0, 1, -1, 0].map((x) => x / s2), [0, 0, 0, 1, 1, -2].map((x) => x / s6)];
  const T = [];
  for (let i = 0; i < 6; i++) T.push(cols.map((c) => c[i]));
  return T; // T[i][q]
}

function modeParams(p) {
  const w = 2 * Math.PI * p.frequency_hz;
  const zr = [p.r0_ohm_km + p.r0m_ohm_km, p.r0_ohm_km - p.r0m_ohm_km, p.r1_ohm_km, p.r1_ohm_km, p.r1_ohm_km, p.r1_ohm_km];
  const zx = [p.x0_ohm_km + p.x0m_ohm_km, p.x0_ohm_km - p.x0m_ohm_km, p.x1_ohm_km, p.x1_ohm_km, p.x1_ohm_km, p.x1_ohm_km];
  const b = [p.b0_us_km - p.b0m_us_km, p.b0_us_km + p.b0m_us_km, p.b1_us_km, p.b1_us_km, p.b1_us_km, p.b1_us_km].map((x) => x * 1e-6);
  const L = zx.map((x) => x / w), Cc = b.map((x) => x / w);
  if (L.some((x) => x <= 0) || Cc.some((x) => x <= 0)) throw new Error("non-physical modal line parameters (check X0M < X0, B0M < B0)");
  let r = zr;
  if (r.some((x) => x < 0)) {
    if (p.negative_mode_r === "error") throw new Error("negative modal resistance (R0M > R0)");
    r = r.map((x) => Math.max(x, 0));
  }
  return { r, L, C: Cc };
}

function modeConductance(p) {
  const g = [p.g0_us_km - p.g0m_us_km, p.g0_us_km + p.g0m_us_km, p.g1_us_km, p.g1_us_km, p.g1_us_km, p.g1_us_km].map((x) => x * 1e-6);
  if (g.some((x) => x < 0)) throw new Error("negative modal shunt conductance (check G0M <= G0)");
  return g;
}

function makeSection(p, k, m, len) {
  const { r, L, C: Cc } = modeParams(p);
  return { k, m, len, R: r.map((x) => x * len), Zc: L.map((l, q) => Math.sqrt(l / Cc[q])),
    tau: L.map((l, q) => len * Math.sqrt(l * Cc[q])), Gh: modeConductance(p).map((g) => g * len / 2) };
}

function sectionYPhasor(sec, w) {
  const y11 = [], y12 = [];
  const mm = (A, B) => [[C.add(C.mul(A[0][0], B[0][0]), C.mul(A[0][1], B[1][0])), C.add(C.mul(A[0][0], B[0][1]), C.mul(A[0][1], B[1][1]))],
    [C.add(C.mul(A[1][0], B[0][0]), C.mul(A[1][1], B[1][0])), C.add(C.mul(A[1][0], B[0][1]), C.mul(A[1][1], B[1][1]))]];
  for (let q = 0; q < 6; q++) {
    const th = w * sec.tau[q] / 2, Zc = sec.Zc[q], R = sec.R[q];
    const Lh = [[[Math.cos(th), 0], [0, Zc * Math.sin(th)]], [[0, Math.sin(th) / Zc], [Math.cos(th), 0]]];
    const S = (x) => [[[1, 0], [x, 0]], [[0, 0], [1, 0]]];
    const M = mm(mm(mm(mm(S(R / 4), Lh), S(R / 2)), Lh), S(R / 4));
    y11.push(C.div(M[1][1], M[0][1]));
    y12.push(C.div([-1, 0], M[0][1]));
  }
  return { y11, y12 };
}

function phaseShifts(seq) {
  seq = seq.toUpperCase();
  if (seq === "ABC") return [0, -120, 120].map((d) => d * Math.PI / 180);
  if (seq === "ACB") return [0, 120, -120].map((d) => d * Math.PI / 180);
  throw new Error("phase_sequence must be ABC or ACB");
}

function sourceRL(mva, z0z1, xr, kv, w) {
  const z1m = kv * kv / mva;
  const ang = xr > 0 ? Math.atan(xr) : Math.PI / 2;
  const z1 = [z1m * Math.cos(ang), z1m * Math.sin(ang)];
  const z0 = [z1[0] * z0z1, z1[1] * z0z1];
  const zs = [(z0[0] + 2 * z1[0]) / 3, (z0[1] + 2 * z1[1]) / 3];
  const zm = [(z0[0] - z1[0]) / 3, (z0[1] - z1[1]) / 3];
  const R = [], L = [];
  for (let i = 0; i < 3; i++) {
    R.push([]); L.push([]);
    for (let j = 0; j < 3; j++) { const z = i === j ? zs : zm; R[i].push(z[0]); L[i].push(z[1] / w); }
  }
  return { R, L };
}

function faultY(ftype, rf) {
  const ft = normaliseFault(ftype);
  let grounded = ft.endsWith("G");
  const phases = ft === "ABCG" ? [0, 1, 2] : ft.replace(/G$/, "").split("").map((c) => "ABC".indexOf(c));
  const y = [0, 0, 0];
  let yg;
  if (grounded) { for (const ph of phases) y[ph] = 1 / R_ON; yg = 1 / Math.max(rf, R_ON); }
  else { for (const ph of phases) y[ph] = 1 / Math.max(rf / 2, R_ON); yg = 0; }
  const sy = y[0] + y[1] + y[2] + yg;
  return [0, 1, 2].map((i) => [0, 1, 2].map((j) => (i === j ? y[i] : 0) - y[i] * y[j] / sy));
}

function buildNetwork(p, dt) {
  const w = 2 * Math.PI * p.frequency_hz;
  const Ll = p.line_length_km, d = p.fault_location_km;
  if (!(d >= 0 && d <= Ll)) throw new Error("fault location outside the line");
  const alias = {};
  if (p.scenario === "parallel_in_service") { alias.L2L = "LB"; alias.L2R = "RB"; }
  else if (p.scenario === "parallel_out_grounded") { alias.L2L = "GND"; alias.L2R = "GND"; }
  const mp = modeParams(p);
  let vmax = 0;
  for (let q = 0; q < 6; q++) vmax = Math.max(vmax, 1 / Math.sqrt(mp.L[q] * mp.C[q]));
  const lmin = 1.05 * vmax * dt;
  let endFault = null;
  if (d < lmin) { alias.F1 = "LB"; alias.F2 = "L2L"; endFault = "local"; }
  else if (Ll - d < lmin) { alias.F1 = "RB"; alias.F2 = "L2R"; endFault = "remote"; }
  if (Ll < lmin) throw new Error("line too short for the time step");
  const res = (g) => { let n = 0; while (alias[g] && n++ < 10) g = alias[g]; return g; };
  const groups = ["LB", "RB", "F1", "F2", "L2L", "L2R"];
  const idx = {}; let nn = 0;
  for (const g of groups) { if (res(g) === g) { idx[g] = [nn, nn + 1, nn + 2]; nn += 3; } }
  for (const g of groups) { const r = res(g); idx[g] = r === "GND" ? [-1, -1, -1] : idx[r]; }
  const cat = (a, b) => idx[a].concat(idx[b]);
  const sections = endFault === null
    ? [makeSection(p, cat("LB", "L2L"), cat("F1", "F2"), d), makeSection(p, cat("F1", "F2"), cat("RB", "L2R"), Ll - d)]
    : [makeSection(p, cat("LB", "L2L"), cat("RB", "L2R"), Ll)];
  for (const s of sections) {
    const y = sectionYPhasor(s, w);
    s.y11b = y.y11; s.y12 = y.y12;
    s.y11 = y.y11.map((v, q) => [v[0] + s.Gh[q], v[1]]);   // Bergeron + lumped shunt G
  }
  const kv = p.voltage_kv * 1e3;
  const src = [];
  for (const [side, bus] of [["local", "LB"], ["remote", "RB"]]) {
    const { R, L } = sourceRL(p[side + "_mva"] * 1e6, p[side + "_z0_z1"], p[side + "_xr"], kv, w);
    const Em = p[side + "_v_pu"] * kv / Math.sqrt(3);
    const sh = phaseShifts(p.phase_sequence);
    const E = sh.map((s) => { const a = p[side + "_angle_deg"] * Math.PI / 180 + s; return [Em * Math.cos(a), Em * Math.sin(a)]; });
    src.push({ bus: idx[bus], R, L, E });
  }
  return { p, dt, w, nn, idx, sections, T: modalT(), src, Yf: faultY(p.fault_type, p.fault_resistance), fnodes: idx.F1, endFault };
}

function phasorSolve(net, withFault, rot) {
  const n = net.nn, T = net.T;
  const Y = Array.from({ length: n }, () => Array.from({ length: n }, () => [0, 0]));
  const I = Array.from({ length: n }, () => [0, 0]);
  const stampC = (a, b, M) => { for (let i = 0; i < a.length; i++) if (a[i] >= 0) for (let j = 0; j < b.length; j++) if (b[j] >= 0) Y[a[i]][b[j]] = C.add(Y[a[i]][b[j]], M[i][j]); };
  const TdT = (diag) => { const M = []; for (let i = 0; i < 6; i++) { M.push([]); for (let j = 0; j < 6; j++) { let s = [0, 0]; for (let q = 0; q < 6; q++) s = C.add(s, [T[i][q] * T[j][q] * diag[q][0], T[i][q] * T[j][q] * diag[q][1]]); M[i].push(s); } } return M; };
  for (const s of net.sections) {
    const M11 = TdT(s.y11), M12 = TdT(s.y12);
    stampC(s.k, s.k, M11); stampC(s.m, s.m, M11); stampC(s.k, s.m, M12); stampC(s.m, s.k, M12);
  }
  const er = C.exp(rot);
  for (const sr of net.src) {
    const Z = sr.R.map((r, i) => r.map((x, j) => [x, net.w * sr.L[i][j]]));
    const Ys = cinv3(Z);
    stampC(sr.bus, sr.bus, Ys);
    const E = sr.E.map((e) => C.mul(e, er));
    for (let i = 0; i < 3; i++) {
      if (sr.bus[i] < 0) continue;
      let s = [0, 0];
      for (let j = 0; j < 3; j++) s = C.add(s, C.mul(Ys[i][j], E[j]));
      I[sr.bus[i]] = C.add(I[sr.bus[i]], s);
    }
  }
  if (withFault) stampC(net.fnodes, net.fnodes, net.Yf.map((r) => r.map((x) => [x, 0])));
  return csolve(Y, I);
}
const nodeV = (V, nodes) => nodes.map((a) => (a >= 0 ? V[a] : [0, 0]));
const toModal = (T, v) => { const out = []; for (let q = 0; q < 6; q++) { let s = [0, 0]; for (let i = 0; i < 6; i++) s = C.add(s, [T[i][q] * v[i][0], T[i][q] * v[i][1]]); out.push(s); } return out; };
const toPhase = (T, v) => { const out = []; for (let i = 0; i < 6; i++) { let s = [0, 0]; for (let q = 0; q < 6; q++) s = C.add(s, [T[i][q] * v[q][0], T[i][q] * v[q][1]]); out.push(s); } return out; };

// ---------------------------------------------------------------- steady state (50 Hz phasors)
// Returns RMS phasors [re,im] referenced to the local source phase-A EMF (0 deg).
function steadyState(p) {
  const dt = 1 / (p.sampling_rate_hz * Math.max(1, p.oversample | 0));
  const net = buildNetwork(p, dt), T = net.T;
  const s0 = net.sections[0], sL = net.sections[net.sections.length - 1];
  const one = (V) => {
    const Vk0 = toModal(T, nodeV(V, s0.k)), Vm0 = toModal(T, nodeV(V, s0.m));
    const Ik = toPhase(T, Vk0.map((v, q) => C.add(C.mul(s0.y11[q], v), C.mul(s0.y12[q], Vm0[q]))));
    const VkL = toModal(T, nodeV(V, sL.k)), VmL = toModal(T, nodeV(V, sL.m));
    const Im = toPhase(T, VmL.map((v, q) => C.add(C.mul(sL.y11[q], v), C.mul(sL.y12[q], VkL[q]))));
    const sum3 = (a) => C.add(C.add(a[0], a[1]), a[2]);
    const end = (Vb, I) => ({ V: Vb, I: I.slice(0, 3), IN: sum3(I.slice(0, 3)), INp: sum3(I.slice(3, 6)) });
    const VF = nodeV(V, net.fnodes);
    const IF = [0, 1, 2].map((i) => { let s = [0, 0]; for (let j = 0; j < 3; j++) s = C.add(s, [net.Yf[i][j] * VF[j][0], net.Yf[i][j] * VF[j][1]]); return s; });
    return { local: end(nodeV(V, net.idx.LB), Ik), remote: end(nodeV(V, net.idx.RB), Im), VF, IF };
  };
  const mp = modeParams(p);
  const modes = ["Common ground", "Inter-circuit", "Aerial"].map((name, i) => {
    const q = i === 2 ? 2 : i;
    return { name, v_kms: 1 / Math.sqrt(mp.L[q] * mp.C[q]), Zc: Math.sqrt(mp.L[q] / mp.C[q]), r: mp.r[q], g: modeConductance(p)[q] };
  });
  return { pre: one(phasorSolve(net, false, 0)), post: one(phasorSolve(net, true, 0)), modes, endFault: net.endFault };
}

// ---------------------------------------------------------------- simulation
function simulate(p, onProgress) {
  const fs = p.sampling_rate_hz, os = Math.max(1, p.oversample | 0);
  const dt = 1 / (fs * os);
  const Tdur = p.duration_ms * 1e-3;
  const Nout = Math.round(Tdur * fs), N = Nout * os;
  let nf = Math.round(p.prefault_pct / 100 * Tdur / dt);
  nf = Math.min(Math.max(nf, 1), N - 1);
  const tf = nf * dt;
  const net = buildNetwork(p, dt);
  const w = net.w, T = net.T;

  let V0 = phasorSolve(net, false, 0);
  let ref;
  if (p.angle_reference === "bus_A") ref = nodeV(V0, net.idx.LB)[0];
  else if (p.angle_reference === "faulted_phase") ref = nodeV(V0, net.fnodes)["ABC".indexOf(p.fault_type[0])];
  else throw new Error("angle_reference must be faulted_phase or bus_A");
  const theta = p.inception_angle_deg * Math.PI / 180;
  const rot = theta - Math.PI / 2 - C.arg(ref) - w * tf;
  V0 = phasorSolve(net, false, rot);

  const S = net.sections.length, nn = net.nn;
  const kn = new Int32Array(S * 6), mn = new Int32Array(S * 6);
  const Zinv = new Float64Array(S * 6), hh = new Float64Array(S * 6), n0 = new Int32Array(S * 6), fr = new Float64Array(S * 6);
  net.sections.forEach((s, si) => {
    for (let i = 0; i < 6; i++) { kn[si * 6 + i] = s.k[i]; mn[si * 6 + i] = s.m[i]; }
    for (let q = 0; q < 6; q++) {
      const Z = s.Zc[q] + s.R[q] / 4;
      Zinv[si * 6 + q] = 1 / Z;
      hh[si * 6 + q] = (s.Zc[q] - s.R[q] / 4) / (s.Zc[q] + s.R[q] / 4);
      const nt = s.tau[q] / dt;
      n0[si * 6 + q] = Math.floor(nt); fr[si * 6 + q] = nt - Math.floor(nt);
      if (n0[si * 6 + q] < 1) throw new Error("section travel time shorter than time step");
    }
  });
  let NB = 0; for (const x of n0) NB = Math.max(NB, x); NB += 4;

  const Gmat = (withFault) => {
    const G = Array.from({ length: nn }, () => new Array(nn).fill(0));
    const stamp = (a, b, M) => { for (let i = 0; i < a.length; i++) if (a[i] >= 0) for (let j = 0; j < b.length; j++) if (b[j] >= 0) G[a[i]][b[j]] += M[i][j]; };
    net.sections.forEach((s, si) => {
      const M = []; for (let i = 0; i < 6; i++) { M.push([]); for (let j = 0; j < 6; j++) { let x = 0; for (let q = 0; q < 6; q++) x += T[i][q] * T[j][q] * (Zinv[si * 6 + q] + s.Gh[q]); M[i].push(x); } }
      stamp(s.k, s.k, M); stamp(s.m, s.m, M);
    });
    for (const sr of net.src) stamp(sr.bus, sr.bus, rinv(sr.R.map((r, i) => r.map((x, j) => x + 2 * sr.L[i][j] / dt))));
    if (withFault) stamp(net.fnodes, net.fnodes, net.Yf);
    return G;
  };
  const flat = (M) => { const a = new Float64Array(nn * nn); M.forEach((r, i) => r.forEach((x, j) => { a[i * nn + j] = x; })); return a; };
  const Gpre = flat(rinv(Gmat(false))), Gpost = flat(rinv(Gmat(true)));

  // history buffers [s][q][NB]
  const bvk = new Float64Array(S * 6 * NB), bvm = new Float64Array(S * 6 * NB), bik = new Float64Array(S * 6 * NB), bim = new Float64Array(S * 6 * NB);
  const sq2 = Math.SQRT2;
  const re = (X, t) => sq2 * (X[0] * Math.cos(w * t) - X[1] * Math.sin(w * t));
  const mod = (a, b) => ((a % b) + b) % b;
  net.sections.forEach((s, si) => {
    const Vk = toModal(T, nodeV(V0, s.k)), Vm = toModal(T, nodeV(V0, s.m));
    for (let q = 0; q < 6; q++) {
      const Ik = C.add(C.mul(s.y11b[q], Vk[q]), C.mul(s.y12[q], Vm[q]));
      const Im = C.add(C.mul(s.y11b[q], Vm[q]), C.mul(s.y12[q], Vk[q]));
      for (let j = -NB + 1; j <= 0; j++) {
        const t = j * dt, o = (si * 6 + q) * NB + mod(j, NB);
        bvk[o] = re(Vk[q], t); bvm[o] = re(Vm[q], t); bik[o] = re(Ik, t); bim[o] = re(Im, t);
      }
    }
  });
  // sources
  const sbus = new Int32Array(6), Gs = new Float64Array(18), Bs = new Float64Array(18);
  const Ere = [], iprev = new Float64Array(6), uprev = new Float64Array(6), Eph = [];
  net.src.forEach((sr, k) => {
    const g = rinv(sr.R.map((r, i) => r.map((x, j) => x + 2 * sr.L[i][j] / dt)));
    for (let i = 0; i < 3; i++) {
      sbus[k * 3 + i] = sr.bus[i];
      for (let j = 0; j < 3; j++) { Gs[k * 9 + i * 3 + j] = g[i][j]; Bs[k * 9 + i * 3 + j] = 2 * sr.L[i][j] / dt - sr.R[i][j]; }
    }
    const Er = sr.E.map((e) => C.mul(e, C.exp(rot)));
    Eph.push(Er);
    const Vb = nodeV(V0, sr.bus);
    const U = Er.map((e, i) => C.sub(e, Vb[i]));
    const Is = csolve(sr.R.map((r, i) => r.map((x, j) => [x, w * sr.L[i][j]])), U);
    for (let i = 0; i < 3; i++) { iprev[k * 3 + i] = re(Is[i], 0); uprev[k * 3 + i] = re(U[i], 0); }
  });
  // EMF samples via rotation recurrence (cos/sin of w*n*dt)
  const Emag = [], Eang = [];
  for (let k = 0; k < 2; k++) for (let i = 0; i < 3; i++) { Emag.push(sq2 * C.abs(Eph[k][i])); Eang.push(C.arg(Eph[k][i])); }

  // outputs (decimated by os)
  const nOut = Nout;
  const out = { VL: [0, 1, 2].map(() => new Float64Array(nOut)), VR: [0, 1, 2].map(() => new Float64Array(nOut)),
    IK: [0, 1, 2, 3, 4, 5].map(() => new Float64Array(nOut)), IM: [0, 1, 2, 3, 4, 5].map(() => new Float64Array(nOut)) };
  const LB = net.idx.LB, RB = net.idx.RB;
  const sL = net.sections[S - 1], s0 = net.sections[0];
  { // sample 0 from phasor
    const vl = nodeV(V0, LB), vr = nodeV(V0, RB);
    for (let i = 0; i < 3; i++) { out.VL[i][0] = re(vl[i], 0); out.VR[i][0] = re(vr[i], 0); }
    const Vk0 = toModal(T, nodeV(V0, s0.k)), Vm0 = toModal(T, nodeV(V0, s0.m));
    const Ik = toPhase(T, Vk0.map((v, q) => C.add(C.mul(s0.y11[q], v), C.mul(s0.y12[q], Vm0[q]))));
    const VkL = toModal(T, nodeV(V0, sL.k)), VmL = toModal(T, nodeV(V0, sL.m));
    const Im = toPhase(T, VmL.map((v, q) => C.add(C.mul(sL.y11[q], v), C.mul(sL.y12[q], VkL[q]))));
    for (let i = 0; i < 6; i++) { out.IK[i][0] = re(Ik[i], 0); out.IM[i][0] = re(Im[i], 0); }
  }

  const Hk = new Float64Array(S * 6), Hm = new Float64Array(S * 6), Iinj = new Float64Array(nn), v = new Float64Array(nn);
  const hs = new Float64Array(6), En = new Float64Array(6);
  const progEvery = Math.max(1, Math.floor(N / 50));
  for (let n = 1; n < N; n++) {
    const t = n * dt;
    for (let k = 0; k < 6; k++) En[k] = Emag[k] * Math.cos(w * t + Eang[k]);
    for (let sq = 0; sq < S * 6; sq++) {
      const nq = n0[sq], base = sq * NB;
      const j0 = base + mod(n - nq, NB), j1 = base + mod(n - nq - 1, NB);
      const a = 1 - fr[sq], b = fr[sq];
      const vk = a * bvk[j0] + b * bvk[j1], vm = a * bvm[j0] + b * bvm[j1];
      const ik = a * bik[j0] + b * bik[j1], im = a * bim[j0] + b * bim[j1];
      const h = hh[sq], z = Zinv[sq];
      const fm = -vm * z - h * im, fk = -vk * z - h * ik;
      Hk[sq] = 0.5 * (1 + h) * fm + 0.5 * (1 - h) * fk;
      Hm[sq] = 0.5 * (1 + h) * fk + 0.5 * (1 - h) * fm;
    }
    Iinj.fill(0);
    for (let s = 0; s < S; s++) {
      for (let i = 0; i < 6; i++) {
        let acck = 0, accm = 0;
        const Ti = T[i];
        for (let q = 0; q < 6; q++) { acck += Ti[q] * Hk[s * 6 + q]; accm += Ti[q] * Hm[s * 6 + q]; }
        const a = kn[s * 6 + i], b = mn[s * 6 + i];
        if (a >= 0) Iinj[a] -= acck;
        if (b >= 0) Iinj[b] -= accm;
      }
    }
    for (let k = 0; k < 2; k++) {
      for (let i = 0; i < 3; i++) {
        let acc = 0;
        for (let j = 0; j < 3; j++) {
          let t2 = 0;
          for (let l = 0; l < 3; l++) t2 += Bs[k * 9 + j * 3 + l] * iprev[k * 3 + l];
          acc += Gs[k * 9 + i * 3 + j] * (uprev[k * 3 + j] + t2);
        }
        hs[k * 3 + i] = acc;
      }
      for (let i = 0; i < 3; i++) {
        let acc = hs[k * 3 + i];
        for (let j = 0; j < 3; j++) acc += Gs[k * 9 + i * 3 + j] * En[k * 3 + j];
        const bn = sbus[k * 3 + i];
        if (bn >= 0) Iinj[bn] += acc;
      }
    }
    const G = n < nf ? Gpre : Gpost;
    for (let i = 0; i < nn; i++) { let acc = 0; const r = i * nn; for (let j = 0; j < nn; j++) acc += G[r + j] * Iinj[j]; v[i] = acc; }
    const pidx = n % NB;
    for (let s = 0; s < S; s++) {
      for (let q = 0; q < 6; q++) {
        let vk = 0, vm = 0;
        for (let i = 0; i < 6; i++) {
          const a = kn[s * 6 + i], b = mn[s * 6 + i];
          if (a >= 0) vk += T[i][q] * v[a];
          if (b >= 0) vm += T[i][q] * v[b];
        }
        const o = (s * 6 + q) * NB + pidx, sq = s * 6 + q;
        bvk[o] = vk; bvm[o] = vm;
        bik[o] = vk * Zinv[sq] + Hk[sq];
        bim[o] = vm * Zinv[sq] + Hm[sq];
      }
    }
    for (let k = 0; k < 2; k++) {
      for (let i = 0; i < 3; i++) { const bn = sbus[k * 3 + i]; uprev[k * 3 + i] = En[k * 3 + i] - (bn >= 0 ? v[bn] : 0); }
      for (let i = 0; i < 3; i++) { let acc = hs[k * 3 + i]; for (let j = 0; j < 3; j++) acc += Gs[k * 9 + i * 3 + j] * uprev[k * 3 + j]; iprev[k * 3 + i] = acc; }
    }
    if (n % os === 0) {
      const m = n / os;
      for (let i = 0; i < 3; i++) { out.VL[i][m] = LB[i] >= 0 ? v[LB[i]] : 0; out.VR[i][m] = RB[i] >= 0 ? v[RB[i]] : 0; }
      const p0 = pidx, pL = (S - 1) * 6 * NB + pidx;
      for (let i = 0; i < 6; i++) {
        let a1 = 0, a2 = 0;
        for (let q = 0; q < 6; q++) {
          a1 += T[i][q] * (bik[q * NB + p0] + s0.Gh[q] * bvk[q * NB + p0]);
          a2 += T[i][q] * (bim[pL + q * NB] + sL.Gh[q] * bvm[pL + q * NB]);
        }
        out.IK[i][m] = a1; out.IM[i][m] = a2;
      }
    }
    if (onProgress && n % progEvery === 0) onProgress(n / N);
  }
  return { p, fs, N: nOut, tf, nFault: Math.floor(nf / os), net,
    V_local: out.VL, V_remote: out.VR,
    I1_local: out.IK.slice(0, 3), I2_local: out.IK.slice(3, 6),
    I1_remote: out.IM.slice(0, 3), I2_remote: out.IM.slice(3, 6) };
}

// ---------------------------------------------------------------- COMTRADE
function pad(n, w) { return String(n).padStart(w, "0"); }
function fmtG(x) { // like Python %g (6 significant)
  if (x === 0) return "0";
  const s = Number(x.toPrecision(6));
  return String(s);
}
function fmtE(x) { return x.toExponential(9).replace(/e([+-])(\d)$/, "e$10$2"); }

function writeComtrade(station, dev, fs, freq, channels, trigS, fmt, rev) {
  fmt = String(fmt).toLowerCase();
  if (!["ascii", "binary", "binary32", "float32"].includes(fmt)) throw new Error("bad COMTRADE format");
  rev = (fmt === "binary32" || fmt === "float32") ? 2013 : (Number(rev) === 1999 ? 1999 : 2013);
  const N = channels[0].data.length, nA = channels.length;
  const timemult = fs <= 1e6 ? 1.0 : 1e6 / fs;
  const ts = (n) => (fs <= 1e6 ? Math.round(n * 1e6 / fs) : n);
  const lim = fmt === "binary32" ? 2147483647 : fmt === "ascii" ? 99998 : 32767;
  const rows = [], scaled = [];
  channels = channels.slice();
  channels.forEach((ch, i) => {
    let a = 1, mn = 0, mx = 0;
    if (fmt !== "float32") {
      let peak = 0; for (let k = 0; k < N; k++) peak = Math.max(peak, Math.abs(ch.data[k]));
      if (peak < 1e-6) { ch = Object.assign({}, ch, { data: new Float64Array(N) }); channels[i] = ch; peak = 0; }  // numerically zero channel
      a = peak > 0 ? peak / lim : 1; mn = -lim; mx = lim;
    }
    scaled.push(a);
    rows.push(`${i + 1},${ch.name},${ch.ph},,${ch.unit},${fmtE(a)},0.000000,0,${mn},${mx},${fmtG(ch.pri)},${fmtG(ch.sec)},P`);
  });
  const t0 = Date.UTC(2026, 0, 1);
  const tstr = (sec) => {
    const d = new Date(t0 + Math.floor(sec * 1000));
    const us = Math.round(sec * 1e6) % 1000000;
    return `${pad(d.getUTCDate(), 2)}/${pad(d.getUTCMonth() + 1, 2)}/${d.getUTCFullYear()},${pad(d.getUTCHours(), 2)}:${pad(d.getUTCMinutes(), 2)}:${pad(d.getUTCSeconds(), 2)}.${pad(us, 6)}`;
  };
  const lines = [`${station},${dev},${rev}`, `${nA},${nA}A,0D`, ...rows, fmtG(freq), "1",
    `${fs.toFixed(6)},${N}`, tstr(0), tstr(trigS), fmt.toUpperCase(), String(Number(timemult.toPrecision(9)))];
  if (rev === 2013) lines.push("+0h00,+0h00", "0,0");
  const cfg = lines.join("\r\n") + "\r\n";
  let dat;
  if (fmt === "ascii") {
    const parts = [];
    for (let n = 0; n < N; n++) {
      let s = `${n + 1},${ts(n)}`;
      for (let c = 0; c < nA; c++) s += "," + Math.round(channels[c].data[n] / scaled[c]);
      parts.push(s);
    }
    dat = new TextEncoder().encode(parts.join("\r\n") + "\r\n");
  } else {
    const vb = fmt === "binary" ? 2 : 4, rec = 8 + vb * nA;
    const buf = new ArrayBuffer(rec * N), dv = new DataView(buf);
    for (let n = 0; n < N; n++) {
      let o = n * rec;
      dv.setUint32(o, n + 1, true); dv.setUint32(o + 4, ts(n), true); o += 8;
      for (let c = 0; c < nA; c++) {
        const x = channels[c].data[n];
        if (fmt === "binary") dv.setInt16(o, Math.round(x / scaled[c]), true);
        else if (fmt === "binary32") dv.setInt32(o, Math.round(x / scaled[c]), true);
        else dv.setFloat32(o, x, true);
        o += vb;
      }
    }
    dat = new Uint8Array(buf);
  }
  return { cfg, dat };
}

function packCff(cfg, dat, fmt, hdr) {
  let h = (hdr || "").replace(/\r\n/g, "\n").replace(/\n/g, "\r\n");
  if (h && !h.endsWith("\r\n")) h += "\r\n";
  let head = "--- file type: CFG ---\r\n" + cfg + "--- file type: INF ---\r\n" + "--- file type: HDR ---\r\n" + h;
  head += fmt.toLowerCase() === "ascii" ? "--- file type: DAT ASCII ---\r\n" : `--- file type: DAT ${fmt.toUpperCase()}: ${dat.length} ---\r\n`;
  const hb = new TextEncoder().encode(head);
  const out = new Uint8Array(hb.length + dat.length);
  out.set(hb, 0); out.set(dat, hb.length);
  return out;
}

function headerText(p, end) {
  const keys = ["fault_type", "fault_resistance", "fault_location_km", "inception_angle_deg", "angle_reference", "scenario",
    "local_mva", "remote_mva", "local_xr", "remote_xr", "line_length_km", "sampling_rate_hz", "duration_ms", "prefault_pct", "in_channel"];
  const fmtv = (v) => (typeof v === "number" ? (Number.isInteger(v) ? v.toFixed(1) : String(v)) : String(v));
  return [`Parallel Line Analysis Studio / dcline_comtrade.py v${ENGINE_VERSION}`, `Simulated record, ${end} end of the faulted circuit (L1)`]
    .concat(keys.map((k) => `${k} = ${fmtv(p[k])}`)).join("\n") + "\n";
}

function caseName(idx, p) {
  const g = (x) => fmtG(x).replace(".", "p");
  const mva = p.local_mva === p.remote_mva ? fmtG(p.local_mva) : `${fmtG(p.local_mva)}-${fmtG(p.remote_mva)}`;
  return `C${pad(idx, 5)}_${p.fault_type}_${fmtG(p.inception_angle_deg)}deg_Rf${g(p.fault_resistance)}_${SCEN_SHORT[p.scenario]}_${mva}MVA_${g(p.fault_location_km)}km`;
}

function caseChannels(r, end) {
  const p = r.p;
  const V = end === "local" ? r.V_local : r.V_remote;
  const I1 = end === "local" ? r.I1_local : r.I1_remote;
  const I2 = end === "local" ? r.I2_local : r.I2_remote;
  const useIN = String(p.in_channel).toUpperCase() === "IN";
  const Ires = useIN ? I1 : I2;
  const inres = new Float64Array(r.N);
  for (let k = 0; k < r.N; k++) inres[k] = Ires[0][k] + Ires[1][k] + Ires[2][k];
  const vt = [p.vt_primary, p.vt_secondary], ct = [p.ct_primary, p.ct_secondary];
  const mk = (name, ph, unit, data, rr) => ({ name, ph, unit, data, pri: rr[0], sec: rr[1] });
  return [mk("VA", "A", "V", V[0], vt), mk("VB", "B", "V", V[1], vt), mk("VC", "C", "V", V[2], vt),
    mk("IA", "A", "A", I1[0], ct), mk("IB", "B", "A", I1[1], ct), mk("IC", "C", "A", I1[2], ct),
    useIN ? mk("IN", "N", "A", inres, ct) : mk("INp", "N", "A", inres, ct)];
}

// Simulates one case and returns the COMTRADE files: [{name, cfg, dat}]
function exportCase(idx, overrides, onProgress) {
  const p = resolveParams(overrides);
  const name = caseName(idx, p);
  const r = simulate(p, onProgress);
  const files = [];
  const ends = String(p.ends).split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  for (const end of ends) {
    if (end !== "local" && end !== "remote") throw new Error("ends must be local and/or remote");
    const { cfg, dat } = writeComtrade(p.station_name, `L1_${end.toUpperCase()}`, r.fs, p.frequency_hz,
      caseChannels(r, end), r.tf, p.comtrade_format, p.comtrade_rev);
    const base = `${name}_${end[0].toUpperCase()}`;
    if (p.comtrade_layout === "cff") files.push({ base, parts: [{ ext: "cff", data: packCff(cfg, dat, p.comtrade_format, headerText(p, end)) }] });
    else files.push({ base, parts: [{ ext: "cfg", data: new TextEncoder().encode(cfg) }, { ext: "dat", data: dat }] });
  }
  return { name, p, r, files };
}

// ---------------------------------------------------------------- sweeps
function buildCases(base, sweep, mode) {
  const keys = Object.keys(sweep || {});
  const vals = keys.map((k) => (Array.isArray(sweep[k]) ? sweep[k] : [sweep[k]]));
  if (!keys.length) return [Object.assign({}, base)];
  let combos = [];
  if (mode === "oat") {
    const rb = resolveParams(base);
    const baseVal = (kk) => {
      if (kk in base) return base[kk];
      if (kk === "fault_location_pct") return 100 * rb.fault_location_km / rb.line_length_km;
      return ALIASES[kk] ? rb[ALIASES[kk][0]] : rb[kk];
    };
    const seen = new Set();
    keys.forEach((k, i) => {
      for (const v of vals[i]) {
        const c = keys.map(baseVal);
        c[i] = v;
        const key = JSON.stringify(c.map((x) => (typeof x === "number" || (typeof x === "string" && x.trim() !== "" && !isNaN(Number(x))) ? Number(x) : x)));
        if (!seen.has(key)) { seen.add(key); combos.push(c); }
      }
    });
  } else {
    combos = [[]];
    for (const vs of vals) { const nx = []; for (const c of combos) for (const v of vs) nx.push(c.concat([v])); combos = nx; }
  }
  return combos.map((c) => { const d = Object.assign({}, base); keys.forEach((k, i) => { d[k] = c[i]; }); return d; });
}

const DCLineEngine = { ENGINE_VERSION, DEFAULTS, ALIASES, SCENARIOS, SCEN_SHORT, FAULT_TYPES, resolveParams,
  simulate, steadyState, writeComtrade, packCff, caseName, exportCase, buildCases, normaliseFault, modeParams };
if (typeof module !== "undefined" && module.exports) module.exports = DCLineEngine;
if (typeof self !== "undefined") self.DCLineEngine = DCLineEngine;
