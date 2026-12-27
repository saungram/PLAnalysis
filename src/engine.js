// ============================================================================
// DCLine engine: double-circuit line fault simulation + COMTRADE writer.
// JavaScript port of dcline_comtrade.py (same model, same results).
// Works in browsers, Web Workers and Node.js.
// ============================================================================
"use strict";

const ENGINE_VERSION = "2.5.0";

const DEFAULTS = {
  voltage_kv: 400.0, frequency_hz: 50.0, phase_sequence: "ABC",
  local_v_pu: 1.00, local_angle_deg: 0.0, local_mva: 5000.0, local_z0_z1: 1.0, local_xr: 10.0, local_xr0: 10.0,
  remote_v_pu: 1.05, remote_angle_deg: -15.0, remote_mva: 5000.0, remote_z0_z1: 1.0, remote_xr: 10.0, remote_xr0: 10.0,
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
  ends: "local,remote", in_channel: "INp", channels: "",
  vt_primary: 400000.0, vt_secondary: 110.0, ct_primary: 2000.0, ct_secondary: 1.0,
  comtrade_format: "ascii", comtrade_rev: 2013, comtrade_layout: "cff",
  negative_mode_r: "clamp", station_name: "PLAS",
  // v2: fault cases
  fault_circuit: "L1", fault_model: "linear", fault_persistence: "permanent", fault_deion_ms: 150.0,
  fault2_type: "none", fault2_circuit: "L2", fault2_location_km: 30.0, fault2_resistance: 0.0, fault2_delay_ms: 0.0, fault2_model: "linear", fault2_persistence: "permanent",
  arc_length_m: 3.0, arc_gradient_v_m: 1500.0, arc_tau_ms: 1.0,
  hif_vp_kv: 20.0, hif_vn_kv: 25.0, hif_rp_ohm: 800.0, hif_rn_ohm: 700.0, hif_var_pct: 10.0, hif_seed: 1,
  // v2: breakers and auto-reclose
  cb_trip: "none", cb_trip_local_ms: 40.0, cb_trip_remote_ms: 60.0, cb_poles: "three",
  ar_mode: "none", ar_dead_ms: 500.0, cb_retrip_ms: 40.0,
  // v2: series compensation
  sc_location: "none", sc_comp_pct: 40.0, sc_mov: "on", sc_rated_ka: 2.0, sc_mov_pu: 2.3,
  // v2: instrument transformers and recorder front end (all off by default)
  ct_model: "ideal", ct_vs_v: 100.0, ct_burden_ohm: 5.0, ct_s: 22.0, ct_remanence_pu: 0.0,
  vt_model: "ideal", cvt_ce_nf: 100.0, cvt_vint_kv: 20.0, cvt_burden_va: 200.0,
  aa_filter: "none", aa_fc_hz: 0.0, rec_decimate: 1,
  adc_bits: 0, adc_v_fs_pu: 2.0, adc_i_fs_pu: 40.0, noise_snr_db: 0.0, noise_seed: 1,
  // v2: line constants from tower geometry (sequence data is used unless line_input says otherwise)
  line_input: "sequence", line_model: "constant",
  geo_phase_xy: "-7.5 38; -9.5 29; -7.5 20; 7.5 38; 9.5 29; 7.5 20", geo_ew_xy: "-6 47; 6 47",
  geo_sag_m: 12.0, geo_bundle: 4, geo_bundle_spacing_m: 0.45,
  geo_cond_diam_mm: 31.8, geo_cond_r_ohm_km: 0.068, geo_cond_gmr_ratio: 0.81,
  geo_ew_bundle: 1, geo_ew_bundle_spacing_m: 0.3, geo_ew_diam_mm: 16.0, geo_ew_r_ohm_km: 0.36, geo_ew_gmr_ratio: 0.5, geo_ew_sag_m: 8.0, earth_rho_ohm_m: 100.0,
};
const STRING_KEYS = new Set(["phase_sequence", "fault_type", "angle_reference", "scenario",
  "ends", "comtrade_format", "comtrade_layout", "negative_mode_r", "station_name", "in_channel",
  "fault_circuit", "fault_model", "fault_persistence", "fault2_type", "fault2_circuit", "fault2_model", "fault2_persistence", "cb_trip", "cb_poles", "ar_mode",
  "sc_location", "sc_mov", "channels", "ct_model", "vt_model", "aa_filter",
  "line_input", "geo_phase_xy", "geo_ew_xy", "line_model"]);

const ALIASES = {
  source_mva: ["local_mva", "remote_mva"], source_xr: ["local_xr", "remote_xr"], source_xr0: ["local_xr0", "remote_xr0"],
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
// inter-circuit faults (circuit "L1L2"): first letter = phase of L1, second = phase of L2, no earth
const INTER_TYPES = ["AA", "AB", "AC", "BA", "BB", "BC", "CA", "CB", "CC"];
const FAULT_CIRCUITS = ["L1", "L2", "L1L2"];
const FAULT_ALIASES = { BA: "AB", CB: "BC", AC: "CA", BAG: "ABG", CBG: "BCG", ACG: "CAG",
  ABCN: "ABCG", LLL: "ABC", LLLG: "ABCG" };
const R_ON = 1e-3;
const BUS_C = 10e-9, BUS_Q = 10;   // bus stray capacitance per phase (F); Q of the bus/source ring after a pole opens

function normaliseFault(ft, circuit) {
  let f = String(ft).toUpperCase().replace(/[-_ ]/g, "");
  if (String(circuit || "").toUpperCase() === "L1L2") {
    if (!INTER_TYPES.includes(f)) throw new Error(`inter-circuit (L1L2) fault type must be one of ${INTER_TYPES.join(", ")} (got ${ft})`);
    return f;
  }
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
  // settings from before 2.1.1 have no Z0 X/R: use the Z1 X/R, as those versions did
  for (const sd of ["local", "remote"]) if (!ov || (ov[sd + "_xr0"] === undefined && ov.source_xr0 === undefined)) p[sd + "_xr0"] = p[sd + "_xr"];
  if (ov && ov.fault_location_pct !== undefined)
    p.fault_location_km = Number(ov.fault_location_pct) / 100 * p.line_length_km;
  p.oversample = Math.max(1, Math.round(p.oversample));
  if (!SCENARIOS[p.scenario]) throw new Error(`unknown scenario ${p.scenario}`);
  if (!["IN", "INP"].includes(p.in_channel.toUpperCase())) throw new Error("in_channel must be IN or INp");
  p.in_channel = p.in_channel.toUpperCase() === "IN" ? "IN" : "INp";
  p.comtrade_rev = Math.round(p.comtrade_rev);
  if (![1999, 2013].includes(p.comtrade_rev)) throw new Error("comtrade_rev must be 1999 or 2013");
  p.comtrade_layout = p.comtrade_layout.toLowerCase();
  if (!["cfg_dat", "cff"].includes(p.comtrade_layout)) throw new Error("comtrade_layout must be cfg_dat or cff");
  if (p.comtrade_layout === "cff") p.comtrade_rev = 2013;
  if (!["sequence", "geometry_transposed", "geometry_untransposed"].includes(p.line_input)) throw new Error("line_input must be sequence, geometry_transposed or geometry_untransposed");
  if (p.line_input !== "sequence") applyGeometry(p);
  if (!["constant", "fd"].includes(p.line_model)) throw new Error("line_model must be constant or fd");
  if (p.line_model === "fd" && p.line_input === "sequence") throw new Error("The frequency-dependent line model needs line data from tower geometry (Line data: Tower geometry)");
  if (!(p.voltage_kv > 0)) throw new Error("System voltage must be > 0 (got " + p.voltage_kv + ")");
  if (!(p.frequency_hz > 0)) throw new Error("Frequency must be > 0 (got " + p.frequency_hz + ")");
  if (!(p.line_length_km > 0)) throw new Error("Line length must be > 0 (got " + p.line_length_km + ")");
  if (!(p.local_mva > 0)) throw new Error("Local source MVA must be > 0 (got " + p.local_mva + ")");
  if (!(p.remote_mva > 0)) throw new Error("Remote source MVA must be > 0 (got " + p.remote_mva + ")");
  if (!(p.local_v_pu >= 0)) throw new Error("Local source voltage must be ≥ 0 (got " + p.local_v_pu + ")");
  if (!(p.remote_v_pu >= 0)) throw new Error("Remote source voltage must be ≥ 0 (got " + p.remote_v_pu + ")");
  if (!(p.local_xr >= 0)) throw new Error("Local X/R must be ≥ 0 (got " + p.local_xr + ")");
  if (!(p.remote_xr >= 0)) throw new Error("Remote X/R must be ≥ 0 (got " + p.remote_xr + ")");
  if (!(p.local_xr0 >= 0)) throw new Error("Local Z0 X/R must be ≥ 0 (got " + p.local_xr0 + ")");
  if (!(p.remote_xr0 >= 0)) throw new Error("Remote Z0 X/R must be ≥ 0 (got " + p.remote_xr0 + ")");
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
  const oneOf = (k, list) => { const v = String(p[k]).toLowerCase(); const hit = list.find((x) => x.toLowerCase() === v); if (!hit) throw new Error(`${k} must be one of ${list.join(", ")} (got ${p[k]})`); p[k] = hit; };
  oneOf("fault_circuit", FAULT_CIRCUITS); oneOf("fault2_circuit", FAULT_CIRCUITS);
  p.fault_type = normaliseFault(p.fault_type, p.fault_circuit);
  oneOf("fault_model", ["linear", "arc", "hif"]); oneOf("fault_persistence", ["permanent", "transient"]);
  oneOf("fault2_model", ["linear", "arc", "hif"]); oneOf("fault2_persistence", ["permanent", "transient"]);
  oneOf("cb_trip", ["none", "local", "remote", "both"]); oneOf("cb_poles", ["three", "single"]); oneOf("ar_mode", ["none", "reclose"]);
  oneOf("sc_location", ["none", "local", "remote", "both"]); oneOf("sc_mov", ["on", "off"]);
  if (String(p.fault2_type).toLowerCase() !== "none") {
    p.fault2_type = normaliseFault(p.fault2_type, p.fault2_circuit);
    if (!(p.fault2_location_km >= 0 && p.fault2_location_km <= p.line_length_km)) throw new Error(`Second fault location must be between 0 and ${p.line_length_km} km`);
    if (!(p.fault2_delay_ms >= 0)) throw new Error("Second fault delay must be ≥ 0");
    if (!(p.fault2_resistance >= 0)) throw new Error("Second fault resistance must be ≥ 0");
  } else p.fault2_type = "none";
  for (const k of ["cb_trip_local_ms", "cb_trip_remote_ms", "ar_dead_ms", "cb_retrip_ms", "fault_deion_ms", "arc_length_m", "arc_gradient_v_m", "arc_tau_ms", "hif_rp_ohm", "hif_rn_ohm", "hif_vp_kv", "hif_vn_kv", "hif_var_pct", "sc_rated_ka", "sc_mov_pu"])
    if (!(p[k] >= 0)) throw new Error(`${k} must be ≥ 0`);
  oneOf("ct_model", ["ideal", "saturating"]); oneOf("vt_model", ["ideal", "cvt"]); oneOf("aa_filter", ["none", "butter2", "butter4"]);
  p.rec_decimate = Math.round(p.rec_decimate); p.adc_bits = Math.round(p.adc_bits);
  if (!(p.rec_decimate >= 1)) throw new Error("Recorder decimation must be a whole number ≥ 1");
  if (!(p.sampling_rate_hz / p.rec_decimate >= 1000)) throw new Error("The recorder rate (sampling rate / decimation) must be at least 1 kHz");
  if (!(p.adc_bits === 0 || (p.adc_bits >= 8 && p.adc_bits <= 32))) throw new Error("ADC bits must be 0 (off) or 8 to 32");
  if (p.aa_filter !== "none" && !(p.aa_fc_hz >= 0 && p.aa_fc_hz < p.sampling_rate_hz / 2)) throw new Error("Anti-alias cut-off must be below half the sampling rate (0 = automatic)");
  for (const k of ["ct_vs_v", "ct_burden_ohm", "ct_s", "cvt_ce_nf", "cvt_vint_kv", "cvt_burden_va", "adc_v_fs_pu", "adc_i_fs_pu"])
    if (!(p[k] > 0)) throw new Error(`${k} must be > 0`);
  if (!(p.ct_remanence_pu > -1 && p.ct_remanence_pu < 1)) throw new Error("CT remanence must be between −1 and 1 (per unit of the saturation flux)");
  if (!(p.noise_snr_db >= 0)) throw new Error("Noise SNR must be ≥ 0 dB (0 = no noise)");
  selectedChannels(p);
  if (p.sc_location !== "none" && !(p.sc_comp_pct > 0 && p.sc_comp_pct < 100)) throw new Error("Series compensation must be between 0 and 100 %");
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


// ---------------------------------------------------------------- line constants from tower geometry
// Carson's earth return through Deri's complex depth p = sqrt(ρ / (jωμ0)); bundles by their equivalent GMR
// and radius; earth wires (continuously earthed) removed by Kron reduction. Results per km at the system frequency.
function parseXY(txt, n) {
  const pts = String(txt || "").split(/[;\n]+/).map((t) => t.trim()).filter(Boolean).map((t) => t.split(/[\s,]+/).map(Number));
  if (pts.some((q) => q.length !== 2 || !q.every(isFinite))) throw new Error(`coordinates must be "x y" pairs separated by ";" (got "${txt}")`);
  if (n !== undefined && pts.length !== n) throw new Error(`expected ${n} conductor positions (A1; B1; C1; A2; B2; C2), got ${pts.length}`);
  return pts;
}
function cmatInv(A) { const n = A.length, cols = []; for (let j = 0; j < n; j++) cols.push(csolve(A, A.map((_, i) => [i === j ? 1 : 0, 0]))); return A.map((_, i) => cols.map((c) => c[i])); }
function cmatMul(A, B) { return A.map((r) => B[0].map((_, j) => r.reduce((s, a, k) => C.add(s, C.mul(a, B[k][j])), [0, 0]))); }
const clog = (z) => [Math.log(C.abs(z)), C.arg(z)];
const csqrt = (z) => { const r = Math.sqrt(C.abs(z)), t = C.arg(z) / 2; return [r * Math.cos(t), r * Math.sin(t)]; };
function lineConstants(p, wAt) {
  const w = wAt || 2 * Math.PI * p.frequency_hz, mu0 = 4e-7 * Math.PI, eps0 = 8.854187817e-12;
  const ph = parseXY(p.geo_phase_xy, 6), ew = parseXY(p.geo_ew_xy);
  const n = Math.max(1, Math.round(p.geo_bundle));
  const rc = p.geo_cond_diam_mm / 2000, A = n > 1 ? p.geo_bundle_spacing_m / (2 * Math.sin(Math.PI / n)) : 0;
  const bund = (x) => (n > 1 ? Math.pow(n * x * Math.pow(A, n - 1), 1 / n) : x);
  const cond = ph.map(([x, y]) => ({ x, h: y - 2 / 3 * p.geo_sag_m, gmr: bund(rc * p.geo_cond_gmr_ratio), r: bund(rc), R: p.geo_cond_r_ohm_km / n / 1000 }))
    .concat(ew.map(([x, y]) => {
      const re = p.geo_ew_diam_mm / 2000, ne = Math.max(1, Math.round(p.geo_ew_bundle || 1));
      const Ae = ne > 1 ? p.geo_ew_bundle_spacing_m / (2 * Math.sin(Math.PI / ne)) : 0, bw = (x0) => (ne > 1 ? Math.pow(ne * x0 * Math.pow(Ae, ne - 1), 1 / ne) : x0);
      return { x, h: y - 2 / 3 * p.geo_ew_sag_m, gmr: bw(re * p.geo_ew_gmr_ratio), r: bw(re), R: p.geo_ew_r_ohm_km / ne / 1000 };
    }));
  if (cond.some((c) => !(c.h > c.r))) throw new Error("every conductor must be above ground after sag");
  for (let i = 0; i < cond.length; i++) for (let j = i + 1; j < cond.length; j++) if (Math.hypot(cond[i].x - cond[j].x, cond[i].h - cond[j].h) < 0.1) throw new Error("two conductors are at the same position");
  const pd = csqrt(C.div([p.earth_rho_ohm_m, 0], [0, w * mu0]));       // complex depth (m)
  const k = w * mu0 / (2 * Math.PI), m = cond.length;
  const Z = [], P = [];
  for (let i = 0; i < m; i++) {
    Z.push([]); P.push([]);
    for (let j = 0; j < m; j++) {
      const a = cond[i], b = cond[j];
      if (i === j) {
        const lz = clog(C.div([2 * a.h + 2 * pd[0], 2 * pd[1]], [a.gmr, 0]));
        Z[i].push([a.R - k * lz[1], k * lz[0]]);
        P[i].push(Math.log(2 * a.h / a.r) / (2 * Math.PI * eps0));
      } else {
        const dx = a.x - b.x, hh = [a.h + b.h + 2 * pd[0], 2 * pd[1]];
        const D2 = C.add(C.mul(hh, hh), [dx * dx, 0]), d = Math.hypot(dx, a.h - b.h);
        const lz = clog(C.div(csqrt(D2), [d, 0]));
        Z[i].push([-k * lz[1], k * lz[0]]);
        P[i].push(Math.log(Math.hypot(dx, a.h + b.h) / d) / (2 * Math.PI * eps0));
      }
    }
  }
  // Kron reduction of the earth wires
  let Zr = Z.slice(0, 6).map((r) => r.slice(0, 6)), Pr = P.slice(0, 6).map((r) => r.slice(0, 6));
  if (m > 6) {
    const Zpe = Z.slice(0, 6).map((r) => r.slice(6)), Zee = Z.slice(6).map((r) => r.slice(6)), Zep = Z.slice(6).map((r) => r.slice(0, 6));
    const X = cmatMul(cmatMul(Zpe, cmatInv(Zee)), Zep);
    Zr = Zr.map((r, i) => r.map((z, j) => C.sub(z, X[i][j])));
    const Pe = rinv(P.slice(6).map((r) => r.slice(6)));
    Pr = Pr.map((r, i) => r.map((x, j) => { let s2 = 0; for (let a = 6; a < m; a++) for (let b = 6; b < m; b++) s2 += P[i][a] * Pe[a - 6][b - 6] * P[b][j]; return x - s2; }));
  }
  // per km
  const Zkm = Zr.map((r) => r.map((z) => [z[0] * 1000, z[1] * 1000])), Pkm = Pr.map((r) => r.map((x) => x / 1000));
  const Ckm = rinv(Pkm);                                                   // F/km
  return { Z: Zkm, P: Pkm, C: Ckm, w };
}
// sequence data of the (ideally transposed) double-circuit line
function geometrySequence(LC) {
  const avg = (f) => { let s0 = [0, 0], n = 0; for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) if (f(i, j)) { s0 = C.add(s0, LC.Z[i][j]); n++; } return [s0[0] / n, s0[1] / n]; };
  const avgC = (f) => { let s0 = 0, n = 0; for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) if (f(i, j)) { s0 += LC.C[i][j]; n++; } return s0 / n; };
  const same = (i, j) => Math.floor(i / 3) === Math.floor(j / 3);
  const Zs = avg((i, j) => i === j), Zm = avg((i, j) => i !== j && same(i, j)), Zmm = avg((i, j) => !same(i, j));
  const Cs = avgC((i, j) => i === j), Cm = avgC((i, j) => i !== j && same(i, j)), Cmm = avgC((i, j) => !same(i, j));
  const w = LC.w, Z1 = C.sub(Zs, Zm), Z0 = C.add(Zs, [2 * Zm[0], 2 * Zm[1]]), Z0M = [3 * Zmm[0], 3 * Zmm[1]];
  return { r1: Z1[0], x1: Z1[1], r0: Z0[0], x0: Z0[1], r0m: Z0M[0], x0m: Z0M[1],
    b1: w * (Cs - Cm) * 1e6, b0: w * (Cs + 2 * Cm) * 1e6, b0m: -3 * w * Cmm * 1e6 };
}
function applyGeometry(p) {
  for (const k of ["geo_sag_m", "geo_ew_sag_m"]) if (!(p[k] >= 0)) throw new Error(`${k} must be ≥ 0`);
  for (const k of ["geo_bundle", "geo_cond_diam_mm", "geo_cond_r_ohm_km", "geo_cond_gmr_ratio", "geo_ew_diam_mm", "geo_ew_r_ohm_km", "geo_ew_gmr_ratio", "earth_rho_ohm_m"])
    if (!(p[k] > 0)) throw new Error(`${k} must be > 0`);
  if (p.geo_bundle > 1 && !(p.geo_bundle_spacing_m > p.geo_cond_diam_mm / 1000)) throw new Error("bundle spacing must be larger than the conductor diameter");
  if (!(p.geo_ew_bundle >= 1)) throw new Error("earth wire sub-conductors must be 1 or more");
  if (p.geo_ew_bundle > 1 && !(p.geo_ew_bundle_spacing_m > p.geo_ew_diam_mm / 1000)) throw new Error("earth wire bundle spacing must be larger than the earth wire diameter");
  const sq = geometrySequence(lineConstants(p)), r6 = (x) => Number(x.toPrecision(6));
  p.r1_ohm_km = r6(sq.r1); p.x1_ohm_km = r6(sq.x1); p.r0_ohm_km = r6(sq.r0); p.x0_ohm_km = r6(sq.x0);
  p.r0m_ohm_km = r6(sq.r0m); p.x0m_ohm_km = r6(sq.x0m); p.b1_us_km = r6(sq.b1); p.b0_us_km = r6(sq.b0); p.b0m_us_km = r6(sq.b0m);
}
// untransposed line: modal decoupling of the full 6×6 matrices. With L x = λ P x and Xᵀ P X = I (generalised
// symmetric eigenproblem), T = X decouples it exactly for a lossless line: ṽ = Tᵀ v, i = T ĩ, modal L = λ, modal C = 1.
// Losses are taken as diag(Tᵀ R T) (the usual constant-parameter approximation).
function symEig(A) { // Jacobi, returns { val, vec (columns) }
  const n = A.length, a = A.map((r) => r.slice()), V = a.map((r, i) => r.map((_, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i][j] * a[i][j];
    if (off < 1e-30 * a.reduce((s2, r, i) => s2 + r[i] * r[i], 0)) break;
    for (let pp = 0; pp < n; pp++) for (let q = pp + 1; q < n; q++) {
      if (Math.abs(a[pp][q]) < 1e-300) continue;
      const th = (a[q][q] - a[pp][pp]) / (2 * a[pp][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), sn = t * c;
      for (let k2 = 0; k2 < n; k2++) { const x = a[k2][pp], y = a[k2][q]; a[k2][pp] = c * x - sn * y; a[k2][q] = sn * x + c * y; }
      for (let k2 = 0; k2 < n; k2++) { const x = a[pp][k2], y = a[q][k2]; a[pp][k2] = c * x - sn * y; a[q][k2] = sn * x + c * y; }
      for (let k2 = 0; k2 < n; k2++) { const x = V[k2][pp], y = V[k2][q]; V[k2][pp] = c * x - sn * y; V[k2][q] = sn * x + c * y; }
    }
  }
  return { val: a.map((r, i) => r[i]), vec: V };
}
function geometryLineModel(p) {
  const LC = lineConstants(p), w = LC.w;
  const R = LC.Z.map((r) => r.map((z) => z[0])), L = LC.Z.map((r) => r.map((z) => z[1] / w));
  const Ls = L.map((r, i) => r.map((x, j) => (x + L[j][i]) / 2)), Ps = LC.P.map((r, i) => r.map((x, j) => (x + LC.P[j][i]) / 2));
  const eP = symEig(Ps), Pmh = Ps.map((_, i) => Ps.map((__, j) => { let s2 = 0; for (let k2 = 0; k2 < 6; k2++) s2 += eP.vec[i][k2] * eP.vec[j][k2] / Math.sqrt(eP.val[k2]); return s2; }));
  const mm = (A, B) => A.map((r) => B[0].map((_, j) => r.reduce((s2, a, k2) => s2 + a * B[k2][j], 0)));
  const eM = symEig(mm(mm(Pmh, Ls), Pmh));
  let X = mm(Pmh, eM.vec);
  // order modes from slowest (largest λ, ground-like) to fastest; sign so that the largest entry is positive
  const ord = eM.val.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
  X = X.map((r) => ord.map((q) => r[q]));
  for (let q = 0; q < 6; q++) { let big = 0; for (let i = 0; i < 6; i++) if (Math.abs(X[i][q]) > Math.abs(big)) big = X[i][q]; if (big < 0) for (let i = 0; i < 6; i++) X[i][q] = -X[i][q]; }
  const lam = ord.map((q) => eM.val[q]);
  const r = [0, 1, 2, 3, 4, 5].map((q) => { let s2 = 0; for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) s2 += X[i][q] * R[i][j] * X[j][q]; return Math.max(0, s2); });
  const tand = p.b1_us_km > 0 ? p.g1_us_km / p.b1_us_km : 0;
  // display scale: |voltage mode vector| / |current mode vector|, so Zc, r and g read in ohms and siemens per km
  const PX = mm(Ps, X), scale = [0, 1, 2, 3, 4, 5].map((q) => Math.hypot(...PX.map((rw) => rw[q])) / Math.hypot(...X.map((rw) => rw[q])));
  return { T: X, r, L: lam, C: [1, 1, 1, 1, 1, 1], g: lam.map(() => tand * w), allModes: true, aerial: 5, scale,
    names: ["Ground (untransposed)", "Inter-circuit (untransposed)", "Aerial 1", "Aerial 2", "Aerial 3", "Aerial 4"] };
}

// ---------------------------------------------------------------- frequency-dependent line (modal, J. Marti type)
// Each mode q: Zc(s) ≈ k0 + Σ k_j / (s + p_j) and A(s) = e^{-γℓ} ≈ e^{-sτ} (c0 + Σ c_i / (s + a_i)), both with
// fixed real poles spread over the band (0.5 Hz to a few times the Nyquist frequency) and least-squares residues.
// The direct term c0 is allowed because the delayed input is already known when it is needed. The transformation stays the constant real T of the line model.
function lsq(Ar, b) { // least squares by Householder QR; Ar: rows × cols
  const m = Ar.length, n = Ar[0].length, A = Ar.map((r) => r.slice()), y = b.slice();
  for (let k = 0; k < n; k++) {
    let nrm = 0; for (let i = k; i < m; i++) nrm += A[i][k] * A[i][k]; nrm = Math.sqrt(nrm); if (nrm === 0) continue;
    const al = A[k][k] > 0 ? -nrm : nrm, v = new Float64Array(m); for (let i = k; i < m; i++) v[i] = A[i][k]; v[k] -= al;
    let vv = 0; for (let i = k; i < m; i++) vv += v[i] * v[i]; if (vv === 0) continue;
    for (let j = k; j < n; j++) { let d = 0; for (let i = k; i < m; i++) d += v[i] * A[i][j]; d = 2 * d / vv; for (let i = k; i < m; i++) A[i][j] -= d * v[i]; }
    let d = 0; for (let i = k; i < m; i++) d += v[i] * y[i]; d = 2 * d / vv; for (let i = k; i < m; i++) y[i] -= d * v[i];
  }
  const x = new Array(n).fill(0);
  for (let k = n - 1; k >= 0; k--) { let t = y[k]; for (let j = k + 1; j < n; j++) t -= A[k][j] * x[j]; x[k] = Math.abs(A[k][k]) > 1e-14 * Math.abs(A[0][0]) ? t / A[k][k] : 0; }
  return x;
}
const logspace = (a, b, n) => Array.from({ length: n }, (_, i) => Math.pow(10, Math.log10(a) + (Math.log10(b) - Math.log10(a)) * i / (n - 1)));
// fit H(jω) ≈ d + Σ r_j / (jω + p_j) at the given frequencies, with fixed real poles (linear least squares)
function rationalFit(freqs, H, poles, withConst, wts) {
  const rows = [], rhs = [];
  freqs.forEach((f, i) => {
    const w = 2 * Math.PI * f, wt = wts ? wts[i] : 1, re = [], im = [];
    if (withConst) { re.push(1 * wt); im.push(0); }
    for (const pp of poles) { const d = pp * pp + w * w; re.push(pp / d * wt); im.push(-w / d * wt); }
    rows.push(re, im); rhs.push(H[i][0] * wt, H[i][1] * wt);
  });
  const n = rows[0].length, sc = []; for (let j = 0; j < n; j++) { let s2 = 0; for (const r of rows) s2 += r[j] * r[j]; sc.push(Math.sqrt(s2) || 1); }
  const As = rows.map((r) => r.map((x, j) => x / sc[j]));
  const x = lsq(As, rhs).map((v, j) => v / sc[j]);
  return withConst ? { d: x[0], r: x.slice(1), p: poles.slice() } : { d: 0, r: x, p: poles.slice() };
}
const ratEval = (F, w) => { let s2 = [F.d, 0]; F.r.forEach((r, j) => { s2 = C.add(s2, C.div([r, 0], [F.p[j], w])); }); return s2; };
// modal series impedance per km at angular frequency w, using the constant T of the line model
function fdModalZ(p, LM, w) {
  const LC = lineConstants(p, w); let Z = LC.Z;
  if (p.line_input === "geometry_transposed") {
    const same = (i, j) => Math.floor(i / 3) === Math.floor(j / 3);
    const avg = (f) => { let s0 = [0, 0], n = 0; for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) if (f(i, j)) { s0 = C.add(s0, Z[i][j]); n++; } return [s0[0] / n, s0[1] / n]; };
    const Zs = avg((i, j) => i === j), Zm = avg((i, j) => i !== j && same(i, j)), Zmm = avg((i, j) => !same(i, j));
    Z = Z.map((r, i) => r.map((_, j) => (i === j ? Zs : same(i, j) ? Zm : Zmm)));
  }
  const T = LM.T;
  return [0, 1, 2, 3, 4, 5].map((q) => { let s2 = [0, 0]; for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) s2 = C.add(s2, [T[i][q] * Z[i][j][0] * T[j][q], T[i][q] * Z[i][j][1] * T[j][q]]); return s2; });
}
function fdPrepare(p, LM, fmax) {
  const fmin = 0.5, freqs = logspace(fmin, fmax, 160);
  const zq = freqs.map((f) => fdModalZ(p, LM, 2 * Math.PI * f));
  const yq = (q, w) => [LM.g[q], w * LM.C[q]];
  const zcPoles = logspace(fmin * 2 * Math.PI, fmax * 2 * Math.PI * 3, Math.round(3 * Math.log10(3 * fmax / fmin)) + 1);
  const modes = [];
  for (let q = 0; q < 6; q++) {
    const gam = freqs.map((f, i) => csqrt(C.mul(zq[i][q], yq(q, 2 * Math.PI * f))));
    const Zc = freqs.map((f, i) => csqrt(C.div(zq[i][q], yq(q, 2 * Math.PI * f))));
    const zf = rationalFit(freqs, Zc, zcPoles, true, Zc.map((z) => 1 / C.abs(z)));
    let err = 0; freqs.forEach((f, i) => { err = Math.max(err, C.abs(C.sub(ratEval(zf, 2 * Math.PI * f), Zc[i])) / C.abs(Zc[i])); });
    modes.push({ freqs, gam, Zc: zf, zcErr: err });
  }
  return { modes, fmin, fmax };
}
// propagation fit for one section length (km)
function fdSection(FD, q, len) {
  const md = FD.modes[q], freqs = md.freqs, wmax = 2 * Math.PI * FD.fmax;
  const tau = len * md.gam[md.gam.length - 1][1] / wmax;          // phase delay at the top of the band
  const P = freqs.map((f, i) => { const w = 2 * Math.PI * f, g = md.gam[i]; const A = C.mul([Math.exp(-g[0] * len), 0], C.exp(-g[1] * len)); return C.mul(A, C.exp(w * tau)); });
  const poles = logspace(FD.fmin * 2 * Math.PI, FD.fmax * 2 * Math.PI * 4, Math.round(5 * Math.log10(4 * FD.fmax / FD.fmin)) + 1);
  const F = rationalFit(freqs, P, poles, true, null);
  let err = 0; freqs.forEach((f, i) => { err = Math.max(err, C.abs(C.sub(ratEval(F, 2 * Math.PI * f), P[i]))); });
  return { tau, A: F, aErr: err };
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

function sectionYPhasor(sec, w, LM) {
  const y11 = [], y12 = [];
  if (sec.fd) {
    for (let q = 0; q < 6; q++) {
      const Zc = ratEval(LM.fd.modes[q].Zc, w), A = C.mul(ratEval(sec.fd[q].A, w), C.exp(-w * sec.fd[q].tau));
      const A2 = C.mul(A, A), den = C.mul(Zc, C.sub([1, 0], A2));
      y11.push(C.div(C.add([1, 0], A2), den)); y12.push(C.div(C.mul([-2, 0], A), den));
    }
    return { y11, y12 };
  }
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

function sourceRL(mva, z0z1, xr, kv, w, xr0) {
  const z1m = kv * kv / mva;
  const ang = xr > 0 ? Math.atan(xr) : Math.PI / 2;
  const xz = xr0 === undefined ? xr : xr0, ang0 = xz > 0 ? Math.atan(xz) : Math.PI / 2;   // |Z0| = Z0/Z1 · |Z1|, angle from the Z0 X/R
  const z1 = [z1m * Math.cos(ang), z1m * Math.sin(ang)];
  const z0 = [z1m * z0z1 * Math.cos(ang0), z1m * z0z1 * Math.sin(ang0)];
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

// ---------------------------------------------------------------- line model (modal data)
// Returns the modal transform T (phase = T · modal, for currents; modal = Tᵀ · phase, for voltages)
// and per-km modal r, L, C, g. Sequence data gives the exact transform of a transposed double circuit.
function lineModel(p) {
  if (p.line_input === "geometry_untransposed") return geometryLineModel(p);
  const mp = modeParams(p);
  return { T: modalT(), r: mp.r, L: mp.L, C: mp.C, g: modeConductance(p),
    names: ["Common ground", "Inter-circuit", "Aerial", "Aerial", "Aerial", "Aerial"], aerial: 2 };
}

function makeSection(LM, k, m, len) {
  const sec = { k, m, len, R: LM.r.map((x) => x * len), Zc: LM.L.map((l, q) => Math.sqrt(l / LM.C[q])),
    tau: LM.L.map((l, q) => len * Math.sqrt(l * LM.C[q])), Gh: LM.g.map((g) => g * len / 2) };
  if (LM.fd) {
    sec.fd = [0, 1, 2, 3, 4, 5].map((q) => fdSection(LM.fd, q, len));
    sec.tau = sec.fd.map((x) => x.tau); sec.Gh = [0, 0, 0, 0, 0, 0]; sec.R = [0, 0, 0, 0, 0, 0];
  }
  return sec;
}

// ---------------------------------------------------------------- faults, breakers, series capacitors
function faultList(p) {
  const mk = (type, circuit, loc, rf, delay, label, model, persist) => {
    const cc = String(circuit).toUpperCase();
    const ft = normaliseFault(type, cc);
    const base = { type: ft, loc, rf, delay, label, model: String(model || "linear").toLowerCase(), transient: String(persist).toLowerCase() === "transient" };
    // inter-circuit: circuit 12, phases = [L1 phase], phases2 = [L2 phase]
    if (cc === "L1L2") return { ...base, circuit: 12, phases: ["ABC".indexOf(ft[0])], phases2: ["ABC".indexOf(ft[1])], ground: false, inter: true };
    const phases = ft === "ABCG" ? [0, 1, 2] : ft.replace(/G$/, "").split("").map((c) => "ABC".indexOf(c));
    return { ...base, circuit: cc === "L2" ? 2 : 1, phases, ground: ft.endsWith("G") };
  };
  const out = [mk(p.fault_type, p.fault_circuit, p.fault_location_km, p.fault_resistance, 0, "F1", p.fault_model, p.fault_persistence)];
  if (String(p.fault2_type).toLowerCase() !== "none")
    out.push(mk(p.fault2_type, p.fault2_circuit, p.fault2_location_km, p.fault2_resistance, p.fault2_delay_ms * 1e-3, "F2", p.fault2_model, p.fault2_persistence));
  return out;
}

// does fault f touch circuit c (1 or 2), and which of its phases
const faultOn = (f, c) => f.circuit === c || (f.inter && (c === 1 || c === 2));
const faultPh = (f, c) => (f.inter ? (c === 1 ? f.phases : c === 2 ? f.phases2 : []) : f.circuit === c ? f.phases : []);
const circName = (c) => (c === 12 ? "L1L2" : "L" + c);

// Network description shared by the phasor solver and the time-domain solver.
// Node groups (3 nodes each): LB, RB buses; E{c}{L|R} line side of the breaker of circuit c;
// S{c}{L|R} line conductor end (after a series capacitor, if any); P{k}_{c} fault points.
function buildNetwork(p, dt) {
  const w = 2 * Math.PI * p.frequency_hz;
  const Ll = p.line_length_km;
  const LM = lineModel(p);
  if (p.line_model === "fd") LM.fd = fdPrepare(p, LM, Math.min(2e6, 0.5 / dt));
  let vmax = 0;
  for (let q = 0; q < 6; q++) vmax = Math.max(vmax, 1 / Math.sqrt(LM.L[q] * LM.C[q]));
  const lmin = 1.05 * vmax * dt;
  if (Ll < lmin) throw new Error("line too short for the time step");
  const faults = faultList(p);
  for (const f of faults) if (!(f.loc >= 0 && f.loc <= Ll)) throw new Error("fault location outside the line");
  const outOfService = p.scenario !== "parallel_in_service";
  const tripEnds = { none: [], local: ["L"], remote: ["R"], both: ["L", "R"] }[p.cb_trip] || [];
  const faultCircuits = new Set(faults.flatMap((f) => (f.inter ? [1, 2] : [f.circuit])));
  const scEnds = { none: [], local: ["L"], remote: ["R"], both: ["L", "R"] }[p.sc_location] || [];

  const alias = {}, groups = ["LB", "RB"];
  const breakers = [];
  for (const c of [1, 2]) for (const e of ["L", "R"]) {
    const g = `E${c}${e}`, bus = e === "L" ? "LB" : "RB";
    groups.push(g);
    const operates = tripEnds.includes(e) && faultCircuits.has(c) && !(c === 2 && outOfService);
    if (c === 2 && outOfService) { if (p.scenario === "parallel_out_grounded") alias[g] = "GND"; }
    else if (!operates) alias[g] = bus;
    else breakers.push({ c, e, bus, g });
    const s = `S${c}${e}`;
    if (scEnds.includes(e)) groups.push(s); else alias[s] = g;
  }
  // fault points (merged when closer than one travel step); faults at a line end sit on the line conductor end
  const pts = [];
  let endFault = null;
  faults.forEach((f) => {
    const c0 = f.inter ? 1 : f.circuit;
    if (f.loc < lmin) { f.grp = `S${c0}L`; if (f.inter) f.grp2 = "S2L"; endFault = endFault || "local"; }
    else if (Ll - f.loc < lmin) { f.grp = `S${c0}R`; if (f.inter) f.grp2 = "S2R"; endFault = endFault || "remote"; }
    else {
      let pt = pts.find((q) => Math.abs(q.x - f.loc) < lmin);
      if (!pt) { pt = { x: f.loc }; pts.push(pt); }
      f.pt = pt;
    }
  });
  pts.sort((a, b) => a.x - b.x);
  pts.forEach((pt, k) => { pt.id = k; groups.push(`P${k}_1`, `P${k}_2`); });
  faults.forEach((f) => { if (f.pt) { f.grp = `P${f.pt.id}_${f.inter ? 1 : f.circuit}`; if (f.inter) f.grp2 = `P${f.pt.id}_2`; } });

  const res = (g) => { let n = 0; while (alias[g] && n++ < 10) g = alias[g]; return g; };
  const idx = {}; let nn = 0;
  for (const g of groups) if (res(g) === g) { idx[g] = [nn, nn + 1, nn + 2]; nn += 3; }
  const allNames = groups.concat(["S1L", "S1R", "S2L", "S2R", "E1L", "E1R", "E2L", "E2R"]);
  for (const g of allNames) { const r = res(g); idx[g] = r === "GND" ? [-1, -1, -1] : idx[r]; }
  const cat = (a, b) => idx[a].concat(idx[b]);
  const xs = [0].concat(pts.map((q) => q.x), [Ll]);
  const ends = [cat("S1L", "S2L")].concat(pts.map((q) => cat(`P${q.id}_1`, `P${q.id}_2`)), [cat("S1R", "S2R")]);
  const sections = [];
  for (let j = 0; j + 1 < xs.length; j++) sections.push(makeSection(LM, ends[j], ends[j + 1], xs[j + 1] - xs[j]));
  for (const s of sections) {
    const y = sectionYPhasor(s, w, LM);
    s.y11b = y.y11; s.y12 = y.y12;
    s.y11 = y.y11.map((v, q) => [v[0] + s.Gh[q], v[1]]);   // Bergeron + lumped shunt G
  }
  const kv = p.voltage_kv * 1e3;
  const src = [];
  for (const [side, bus] of [["local", "LB"], ["remote", "RB"]]) {
    const { R, L } = sourceRL(p[side + "_mva"] * 1e6, p[side + "_z0_z1"], p[side + "_xr"], kv, w, p[side + "_xr0"]);
    const Em = p[side + "_v_pu"] * kv / Math.sqrt(3);
    const sh = phaseShifts(p.phase_sequence);
    const E = sh.map((s) => { const a = p[side + "_angle_deg"] * Math.PI / 180 + s; return [Em * Math.cos(a), Em * Math.sin(a)]; });
    src.push({ bus: idx[bus], R, L, E });
  }
  // breakers: per-phase switches between the bus and the line side
  const sw = breakers.map((b) => ({ ...b, a: idx[b.bus], b: idx[b.g], closed: [true, true, true] }));
  // series capacitors (+ MOV) between E and S of each circuit at the chosen ends
  const caps = [];
  if (scEnds.length) {
    const Xc = p.sc_comp_pct / 100 * p.x1_ohm_km * Ll / scEnds.length;
    if (!(Xc > 0)) throw new Error("series compensation needs a positive degree of compensation");
    const Cap = 1 / (w * Xc);
    const vpl = p.sc_mov_pu * Math.SQRT2 * p.sc_rated_ka * 1e3 * Xc;
    for (const c of [1, 2]) for (const e of scEnds) caps.push({ c, e, a: idx[`E${c}${e}`], b: idx[`S${c}${e}`], C: Cap, Xc, vpl });
  }
  // fault elements
  for (const f of faults) {
    if (f.inter) {
      // 6 nodes (L1 A B C, L2 A B C), one branch Rf between the two faulted phases
      f.nodes = idx[f.grp].concat(idx[f.grp2]);
      const g = 1 / Math.max(f.rf, R_ON), a = f.phases[0], b = 3 + f.phases2[0];
      f.Y = [0, 1, 2, 3, 4, 5].map((i) => [0, 1, 2, 3, 4, 5].map((j) => ((i === a && j === a) || (i === b && j === b) ? g : (i === a && j === b) || (i === b && j === a) ? -g : 0)));
    } else {
      f.nodes = idx[f.grp];
      f.Y = faultY(f.type, f.rf);
    }
  }
  return { p, dt, w, nn, idx, sections, T: LM.T, LM, src, sw, caps, faults, Yf: faults[0].Y, fnodes: faults[0].nodes, endFault, pts };
}

// ---------------------------------------------------------------- phasor solution
// state: { faults: bool[] (fault k on), sw: closed-state arrays (default: as built) }
function phasorSolve(net, withFault, rot, state) {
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
  const branch = (a, b, y) => {
    const st = (i, j, v) => { if (i >= 0 && j >= 0) Y[i][j] = C.add(Y[i][j], v); };
    st(a, a, y); st(b, b, y); st(a, b, [-y[0], -y[1]]); st(b, a, [-y[0], -y[1]]);
  };
  net.sw.forEach((s, k) => { for (let i = 0; i < 3; i++) { const closed = state && state.sw ? state.sw[k][i] : s.closed[i]; if (closed) branch(s.a[i], s.b[i], [1 / R_ON, 0]); } });
  for (const cp of net.caps) for (let i = 0; i < 3; i++) branch(cp.a[i], cp.b[i], [0, net.w * cp.C]);
  net.faults.forEach((f, k) => {
    const on = state && state.faults ? state.faults[k] : withFault;
    if (on) stampC(f.nodes, f.nodes, f.Y.map((r) => r.map((x) => [x, 0])));
  });
  return csolve(Y, I);
}
const nodeV = (V, nodes) => nodes.map((a) => (a >= 0 ? V[a] : [0, 0]));
const toModal = (T, v) => { const out = []; for (let q = 0; q < 6; q++) { let s = [0, 0]; for (let i = 0; i < 6; i++) s = C.add(s, [T[i][q] * v[i][0], T[i][q] * v[i][1]]); out.push(s); } return out; };
const toPhase = (T, v) => { const out = []; for (let i = 0; i < 6; i++) { let s = [0, 0]; for (let q = 0; q < 6; q++) s = C.add(s, [T[i][q] * v[q][0], T[i][q] * v[q][1]]); out.push(s); } return out; };

// ---------------------------------------------------------------- steady state (50 Hz phasors)
// Returns RMS phasors [re,im] referenced to the local source phase-A EMF (0 deg).
// The fault state uses linear faults (arcing and high-impedance faults are approximated by Rf).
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
    const end = (Vb, I, Vl) => ({ V: Vb, VL: Vl.slice(0, 3), VL2: Vl.slice(3, 6), I: I.slice(0, 3), I2: I.slice(3, 6), IN: sum3(I.slice(0, 3)), INp: sum3(I.slice(3, 6)) });
    const VFa = nodeV(V, net.fnodes), VF = VFa.slice(0, 3);   // inter-circuit fault: L1 side
    const IF = [0, 1, 2].map((i) => { let s = [0, 0]; for (let j = 0; j < VFa.length; j++) s = C.add(s, [net.Yf[i][j] * VFa[j][0], net.Yf[i][j] * VFa[j][1]]); return s; });
    return { local: end(nodeV(V, net.idx.LB), Ik, nodeV(V, net.idx.S1L.concat(net.idx.S2L))), remote: end(nodeV(V, net.idx.RB), Im, nodeV(V, net.idx.S1R.concat(net.idx.S2R))), VF, IF };
  };
  const LM = net.LM;
  const seen = new Set();
  const modes = [];
  LM.names.forEach((name, q) => {
    if (LM.T === undefined) return;
    const key = name; if (name === "Aerial" && seen.has(key) && !LM.allModes) return; seen.add(key);
    const sc = LM.scale ? LM.scale[q] : 1;
    modes.push({ name, v_kms: 1 / Math.sqrt(LM.L[q] * LM.C[q]), Zc: Math.sqrt(LM.L[q] / LM.C[q]) * sc, r: LM.r[q] * sc, g: LM.g[q] / sc });
  });
  const post = phasorSolve(net, true, 0);
  return { pre: one(phasorSolve(net, false, 0)), post: one(post), modes, endFault: net.endFault };
}

// ---------------------------------------------------------------- small dense helpers
function solveSmall(A, b) { // real Gauss elimination, A k×k (array of arrays), returns x
  const k = b.length, M = A.map((r, i) => r.slice().concat([b[i]]));
  for (let c = 0; c < k; c++) {
    let piv = c; for (let r = c + 1; r < k; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    [M[c], M[piv]] = [M[piv], M[c]];
    const d = M[c][c] || 1e-300;
    for (let r = c + 1; r < k; r++) { const f = M[r][c] / d; if (f) for (let j = c; j <= k; j++) M[r][j] -= f * M[c][j]; }
  }
  const x = new Array(k);
  for (let r = k - 1; r >= 0; r--) { let s = M[r][k]; for (let j = r + 1; j < k; j++) s -= M[r][j] * x[j]; x[r] = s / (M[r][r] || 1e-300); }
  return x;
}
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }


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
  const events = [];
  const ev = (n, text) => events.push({ t: n * dt, text });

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

  // ---- frequency-dependent line: per pole exponential recursive convolution (input linear over a step)
  const FDL = net.LM.fd ? { } : null;
  if (FDL) {
    const disc = (pp) => { const a = pp * dt, al = Math.exp(-a); return { al, k1: ((1 - al) / a - al) / pp, k2: (1 - (1 - al) / a) / pp }; };
    const z = net.LM.fd.modes.map((md) => { const F = md.Zc, d = F.p.map(disc); return { d: F.d, r: F.r, dd: d, Zeq: F.d + F.r.reduce((a, r, j) => a + r * d[j].k2, 0) }; });
    const a = []; net.sections.forEach((sec) => sec.fd.forEach((x) => { a.push({ c0: x.A.d, c: x.A.r, dd: x.A.p.map(disc) }); }));
    FDL.z = z; FDL.a = a;
    const nz = z[0].r.length, na = a[0].c.length;
    FDL.nz = nz; FDL.na = na;
    FDL.wk = new Float64Array(S * 6 * nz); FDL.wm = new Float64Array(S * 6 * nz); FDL.ikp = new Float64Array(S * 6); FDL.imp = new Float64Array(S * 6);
    FDL.yk = new Float64Array(S * 6 * na); FDL.ym = new Float64Array(S * 6 * na); FDL.ukp = new Float64Array(S * 6); FDL.ump = new Float64Array(S * 6);
    FDL.ehk = new Float64Array(S * 6); FDL.ehm = new Float64Array(S * 6);
    FDL.bFk = new Float64Array(S * 6 * NB); FDL.bFm = new Float64Array(S * 6 * NB);
    for (let si = 0; si < S; si++) for (let q = 0; q < 6; q++) Zinv[si * 6 + q] = 1 / z[q].Zeq;
  }

  // ---- switching state: breaker poles + linear faults on/off
  const nF = net.faults.length;
  const linearFault = net.faults.map((f) => f.model === "linear");
  const st = { sw: net.sw.map((s) => s.closed.slice()), faults: net.faults.map(() => false) };
  // source damping (see srcHist): off until the first breaker pole moves, so cases without switching are unchanged
  let srcOn = false; const srcK = [Infinity, Infinity], srcA = [1, 1];
  const Gcap = net.caps.map((cp) => 2 * cp.C / dt);
  const buildG = () => {
    const G = Array.from({ length: nn }, () => new Array(nn).fill(0));
    const stamp = (a, b, M) => { for (let i = 0; i < a.length; i++) if (a[i] >= 0) for (let j = 0; j < b.length; j++) if (b[j] >= 0) G[a[i]][b[j]] += M[i][j]; };
    const branch = (a, b, y) => { if (a >= 0) G[a][a] += y; if (b >= 0) G[b][b] += y; if (a >= 0 && b >= 0) { G[a][b] -= y; G[b][a] -= y; } };
    net.sections.forEach((s, si) => {
      const M = []; for (let i = 0; i < 6; i++) { M.push([]); for (let j = 0; j < 6; j++) { let x = 0; for (let q = 0; q < 6; q++) x += T[i][q] * T[j][q] * (Zinv[si * 6 + q] + s.Gh[q]); M[i].push(x); } }
      stamp(s.k, s.k, M); stamp(s.m, s.m, M);
    });
    net.src.forEach((sr, k) => stamp(sr.bus, sr.bus, rinv(sr.R.map((r, i) => r.map((x, j) => x + srcA[k] * 2 * sr.L[i][j] / dt)))));
    if (srcOn) for (const sr of net.src) for (const b of sr.bus) if (b >= 0) G[b][b] += 2 * BUS_C / dt;
    net.sw.forEach((s, k) => { for (let i = 0; i < 3; i++) if (st.sw[k][i]) branch(s.a[i], s.b[i], 1 / R_ON); });
    net.caps.forEach((cp, k) => { for (let i = 0; i < 3; i++) branch(cp.a[i], cp.b[i], Gcap[k]); });
    net.faults.forEach((f, k) => { if (st.faults[k] && linearFault[k]) stamp(f.nodes, f.nodes, f.Y); });
    return G;
  };
  const flat = (M) => { const a = new Float64Array(nn * nn); M.forEach((r, i) => r.forEach((x, j) => { a[i * nn + j] = x; })); return a; };

  // ---- nonlinear ports (compensation method): MOVs across series capacitors, arcing / high-impedance faults
  const ports = [];
  net.caps.forEach((cp, k) => {
    if (String(p.sc_mov).toLowerCase() === "off") return;
    for (let i = 0; i < 3; i++) ports.push({ kind: "mov", a: cp.a[i], b: cp.b[i], vpl: cp.vpl, cap: k, ph: i, active: true });
  });
  const rng = mulberry32((p.hif_seed | 0) || 1);
  net.faults.forEach((f, k) => {
    if (linearFault[k]) return;
    const mkp = (a, b, ph, rs) => ports.push({ kind: f.model, fault: k, a, b, ph, rs, active: false, g: 1e3,
      rp: p.hif_rp_ohm, rn: p.hif_rn_ohm, lastSign: 0 });
    if (f.inter) mkp(f.nodes[f.phases[0]], f.nodes[3 + f.phases2[0]], f.phases[0], f.rf);
    else if (f.ground) for (const ph of f.phases) mkp(f.nodes[ph], -1, ph, f.rf);
    else for (let j = 0; j + 1 < f.phases.length; j++) mkp(f.nodes[f.phases[j]], f.nodes[f.phases[j + 1]], f.phases[j], f.rf / 2);
  });
  const nP = ports.length;
  const Ua = p.arc_gradient_v_m * p.arc_length_m, tauA = p.arc_tau_ms * 1e-3, kA = 1 - Math.exp(-dt / Math.max(tauA, 1e-9));
  const vp = p.hif_vp_kv * 1e3, vnn = p.hif_vn_kv * 1e3, varH = p.hif_var_pct / 100;
  const hfun = (pt, v) => {
    if (!pt.active) return [0, 0];
    if (pt.kind === "mov") { const x = Math.abs(v) / pt.vpl, i = 1e4 * Math.pow(x, 30); return [Math.sign(v) * i, 30 * i / Math.max(Math.abs(v), 1e-9)]; }
    if (pt.kind === "arc") { const ge = pt.g / (1 + pt.g * pt.rs); return [ge * v, ge]; }
    // high-impedance fault (Emanuel): two diode branches with DC sources
    if (v > vp) return [(v - vp) / pt.rp, 1 / pt.rp];
    if (v < -vnn) return [(v + vnn) / pt.rn, 1 / pt.rn];
    return [0, 0];
  };
  const gcache = new Map();
  let Gc = null;
  const stateKey = () => st.sw.map((a) => a.map((x) => (x ? 1 : 0)).join("")).join("|") + "/" + st.faults.map((x) => (x ? 1 : 0)).join("") + (srcOn ? "/d" : "");
  const selectG = () => {
    const key = stateKey();
    if (!gcache.has(key)) {
      const Ginv = flat(rinv(buildG()));
      // port matrices: GA = Ginv·A (nn×nP), Zp = Aᵀ·Ginv·A
      const GA = new Float64Array(nn * Math.max(nP, 1)), Zp = [];
      ports.forEach((pt, j) => { for (let i = 0; i < nn; i++) GA[i * nP + j] = (pt.a >= 0 ? Ginv[i * nn + pt.a] : 0) - (pt.b >= 0 ? Ginv[i * nn + pt.b] : 0); });
      ports.forEach((pi, i) => { Zp.push(ports.map((pj, j) => (pi.a >= 0 ? GA[pi.a * nP + j] : 0) - (pi.b >= 0 ? GA[pi.b * nP + j] : 0))); });
      gcache.set(key, { Ginv, GA, Zp });
    }
    Gc = gcache.get(key);
  };

  // ---- history buffers [s][q][NB]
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
      if (FDL) {
        // discrete steady state of the convolution states: x_n = al x_{n-1} + r (k1 u_{n-1} + k2 u_n)
        const sq = si * 6 + q, zq = FDL.z[q], aq = FDL.a[sq], ejw = C.exp(-w * dt);
        const H = (d) => C.div(C.add([d.k2, 0], C.mul([d.k1, 0], ejw)), C.sub([1, 0], C.mul([d.al, 0], ejw)));
        const Zc = ratEval(net.LM.fd.modes[q].Zc, w);
        const Fk = C.add(Vk[q], C.mul(Zc, Ik)), Fm = C.add(Vm[q], C.mul(Zc, Im));
        for (let j = -NB + 1; j <= 0; j++) { const o = sq * NB + mod(j, NB); FDL.bFk[o] = re(Fk, j * dt); FDL.bFm[o] = re(Fm, j * dt); }
        zq.dd.forEach((d, j) => { const h = H(d); FDL.wk[sq * FDL.nz + j] = re(C.mul([zq.r[j], 0], C.mul(h, Ik)), 0); FDL.wm[sq * FDL.nz + j] = re(C.mul([zq.r[j], 0], C.mul(h, Im)), 0); });
        FDL.ikp[sq] = re(Ik, 0); FDL.imp[sq] = re(Im, 0);
        const tq = net.sections[si].fd[q].tau, Uk = C.mul(Fm, C.exp(-w * tq)), Um = C.mul(Fk, C.exp(-w * tq));
        aq.dd.forEach((d, i) => { const h = H(d); FDL.yk[sq * FDL.na + i] = re(C.mul([aq.c[i], 0], C.mul(h, Uk)), 0); FDL.ym[sq * FDL.na + i] = re(C.mul([aq.c[i], 0], C.mul(h, Um)), 0); });
        FDL.ukp[sq] = re(Uk, 0); FDL.ump[sq] = re(Um, 0);
      }
    }
  });
  // ---- capacitors: trapezoidal companion i = Gc·v + Ih, initialised from the phasor solution
  const capIh = net.caps.map(() => new Float64Array(3));
  const busIh = new Float64Array(6);   // bus stray capacitance history (active after the first pole movement)
  net.caps.forEach((cp, k) => {
    for (let i = 0; i < 3; i++) {
      const va = cp.a[i] >= 0 ? V0[cp.a[i]] : [0, 0], vb = cp.b[i] >= 0 ? V0[cp.b[i]] : [0, 0];
      const vab = C.sub(va, vb), ic = C.mul([0, w * cp.C], vab);
      // Ih for step 1 = -(Gc·v(0) + i(0))
      capIh[k][i] = -(Gcap[k] * re(vab, 0) + re(ic, 0));
    }
  });
  // ---- sources
  const sbus = new Int32Array(6), Gs = new Float64Array(18), Ls2 = new Float64Array(18), Rs = new Float64Array(18);
  const Wl = new Float64Array(6), uxp = new Float64Array(6);
  // once a breaker pole has moved, each source inductance gets a damping resistor Rp = k·2L/dt in parallel
  // (EMTP practice): it stops the trapezoidal chatter when a source is left on an isolated bus.
  const srcHist = (k) => { for (let i = 0; i < 3; i++) { let ri = 0, li = 0; for (let j = 0; j < 3; j++) { ri += Rs[k * 9 + i * 3 + j] * iprev[k * 3 + j]; li += Ls2[k * 9 + i * 3 + j] * iprev[k * 3 + j]; } uxp[k * 3 + i] = uprev[k * 3 + i] - ri; Wl[k * 3 + i] = li - uxp[k * 3 + i] / srcK[k]; } };
  const iprev = new Float64Array(6), uprev = new Float64Array(6), Eph = [];
  const setSrcG = () => net.src.forEach((sr, k) => {
    const g = rinv(sr.R.map((r, i) => r.map((x, j) => x + srcA[k] * 2 * sr.L[i][j] / dt)));
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) Gs[k * 9 + i * 3 + j] = g[i][j];
  });
  setSrcG();
  net.src.forEach((sr, k) => {
    for (let i = 0; i < 3; i++) {
      sbus[k * 3 + i] = sr.bus[i];
      for (let j = 0; j < 3; j++) { Ls2[k * 9 + i * 3 + j] = 2 * sr.L[i][j] / dt; Rs[k * 9 + i * 3 + j] = sr.R[i][j]; }
    }
    const Er = sr.E.map((e) => C.mul(e, C.exp(rot)));
    Eph.push(Er);
    const Vb = nodeV(V0, sr.bus);
    const U = Er.map((e, i) => C.sub(e, Vb[i]));
    const Is = csolve(sr.R.map((r, i) => r.map((x, j) => [x, w * sr.L[i][j]])), U);
    for (let i = 0; i < 3; i++) { iprev[k * 3 + i] = re(Is[i], 0); uprev[k * 3 + i] = re(U[i], 0); }
    srcHist(k);
  });
  const Emag = [], Eang = [];
  for (let k = 0; k < 2; k++) for (let i = 0; i < 3; i++) { Emag.push(sq2 * C.abs(Eph[k][i])); Eang.push(C.arg(Eph[k][i])); }

  // ---- outputs (decimated by os)
  const nOut = Nout;
  const arr3 = () => [0, 1, 2].map(() => new Float64Array(nOut));
  const out = { VL: arr3(), VR: arr3(), IK: [0, 1, 2, 3, 4, 5].map(() => new Float64Array(nOut)), IM: [0, 1, 2, 3, 4, 5].map(() => new Float64Array(nOut)),
    VLl: arr3(), VRl: arr3(), VF: net.faults.map(() => arr3()), IF: net.faults.map(() => arr3()),
    VCap: net.caps.map(() => arr3()), IMov: net.caps.map(() => arr3()) };
  const LB = net.idx.LB, RB = net.idx.RB, S1L = net.idx.S1L, S1R = net.idx.S1R;
  const sL = net.sections[S - 1], s0 = net.sections[0];
  const nodeRe = (nodes, t) => nodes.map((a) => (a >= 0 ? re(V0[a], t) : 0));
  { // sample 0 from phasor
    const vl = nodeV(V0, LB), vr = nodeV(V0, RB);
    for (let i = 0; i < 3; i++) { out.VL[i][0] = re(vl[i], 0); out.VR[i][0] = re(vr[i], 0); }
    const a = nodeRe(S1L, 0), b = nodeRe(S1R, 0); for (let i = 0; i < 3; i++) { out.VLl[i][0] = a[i]; out.VRl[i][0] = b[i]; }
    net.faults.forEach((f, k) => { const v = nodeRe(f.nodes, 0); for (let i = 0; i < 3; i++) out.VF[k][i][0] = v[i]; });
    net.caps.forEach((cp, k) => { const va = nodeRe(cp.a, 0), vb = nodeRe(cp.b, 0); for (let i = 0; i < 3; i++) out.VCap[k][i][0] = va[i] - vb[i]; });
    const Vk0 = toModal(T, nodeV(V0, s0.k)), Vm0 = toModal(T, nodeV(V0, s0.m));
    const Ik = toPhase(T, Vk0.map((v, q) => C.add(C.mul(s0.y11[q], v), C.mul(s0.y12[q], Vm0[q]))));
    const VkL = toModal(T, nodeV(V0, sL.k)), VmL = toModal(T, nodeV(V0, sL.m));
    const Im = toPhase(T, VmL.map((v, q) => C.add(C.mul(sL.y11[q], v), C.mul(sL.y12[q], VkL[q]))));
    for (let i = 0; i < 6; i++) { out.IK[i][0] = re(Ik[i], 0); out.IM[i][0] = re(Im[i], 0); }
  }

  // ---- breaker logic
  const cbOps = net.sw.map((s) => ({ ...s, cmd: null, toOpen: [false, false, false], prevI: [0, 0, 0], openT: [null, null, null], reclosed: false, retrip: false, lock: false }));
  const tripDelay = (e) => (e === "L" ? p.cb_trip_local_ms : p.cb_trip_remote_ms) * 1e-3;
  const nOn = net.faults.map((f) => nf + Math.round(f.delay / dt));
  const faultOff = net.faults.map(() => null);
  const transient = net.faults.some((f) => f.transient);
  const ar = String(p.ar_mode).toLowerCase() === "reclose";
  const phasesOnCircuit = (c) => { const s = new Set(); net.faults.forEach((f, k) => { if (st.faults[k]) faultPh(f, c).forEach((x) => s.add(x)); }); return s; };
  const NAMES = { L: "Local", R: "Remote" };

  const Hk = new Float64Array(S * 6), Hm = new Float64Array(S * 6), Iinj = new Float64Array(nn), v = new Float64Array(nn);
  const hs = new Float64Array(6), En = new Float64Array(6);
  const pv = new Float64Array(nP), pi = new Float64Array(nP), v0p = new Float64Array(nP);
  const progEvery = Math.max(1, Math.floor(N / 50));
  selectG();
  for (let n = 1; n < N; n++) {
    const t = n * dt;
    // ---- events taking effect at this step
    let changed = false;
    net.faults.forEach((f, k) => {
      if (n === nOn[k]) { st.faults[k] = true; changed = true; ports.forEach((pt) => { if (pt.fault === k) { pt.active = true; pt.g = 1e3; } }); ev(n, `${f.label} ${f.type} on ${circName(f.circuit)} at ${fmtG(f.loc)} km`); }
      if (faultOff[k] !== null && n >= faultOff[k] && st.faults[k]) { st.faults[k] = false; changed = true; ports.forEach((pt) => { if (pt.fault === k) pt.active = false; }); faultOff[k] = null; ev(n, `${f.label} extinguished`); }
    });
    for (const cb of cbOps) {
      if (cb.lock) continue;
      // trip command (first trip after the fault, or re-trip after reclosing onto a fault)
      if (cb.cmd === null && n === nf + Math.round(tripDelay(cb.e) / dt)) {
        const ph = phasesOnCircuit(cb.c);
        const single = String(p.cb_poles).toLowerCase() === "single" && ph.size === 1 && net.faults.some((f, k) => st.faults[k] && faultOn(f, cb.c) && (f.ground || f.inter));
        cb.toOpen = [0, 1, 2].map((i) => (single ? ph.has(i) : true));
        cb.cmd = n; ev(n, `${NAMES[cb.e]} CB L${cb.c} trip (${single ? "single-pole " + "ABC"[[...ph][0]] : "three-pole"})`);
      }
    }
    if (changed) selectG();
    for (let k = 0; k < 6; k++) En[k] = Emag[k] * Math.cos(w * t + Eang[k]);
    if (FDL) for (let sq = 0; sq < S * 6; sq++) {
      const nq = n0[sq], base = sq * NB, q = sq % 6;
      const j0 = base + mod(n - nq, NB), j1 = base + mod(n - nq - 1, NB), fa = 1 - fr[sq], fb = fr[sq];
      const uk = fa * FDL.bFm[j0] + fb * FDL.bFm[j1], um = fa * FDL.bFk[j0] + fb * FDL.bFk[j1];
      const aq = FDL.a[sq], zq = FDL.z[q], na = FDL.na, nz = FDL.nz;
      let Bk = aq.c0 * uk, Bm = aq.c0 * um;
      for (let i = 0; i < na; i++) {
        const d = aq.dd[i], ci = aq.c[i], o = sq * na + i;
        FDL.yk[o] = d.al * FDL.yk[o] + ci * (d.k1 * FDL.ukp[sq] + d.k2 * uk); Bk += FDL.yk[o];
        FDL.ym[o] = d.al * FDL.ym[o] + ci * (d.k1 * FDL.ump[sq] + d.k2 * um); Bm += FDL.ym[o];
      }
      FDL.ukp[sq] = uk; FDL.ump[sq] = um;
      let ek = 0, em = 0;
      for (let j = 0; j < nz; j++) { const d = zq.dd[j], o = sq * nz + j; ek += d.al * FDL.wk[o] + zq.r[j] * d.k1 * FDL.ikp[sq]; em += d.al * FDL.wm[o] + zq.r[j] * d.k1 * FDL.imp[sq]; }
      FDL.ehk[sq] = ek; FDL.ehm[sq] = em;
      Hk[sq] = -(ek + Bk) * Zinv[sq]; Hm[sq] = -(em + Bm) * Zinv[sq];
    }
    else for (let sq = 0; sq < S * 6; sq++) {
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
        for (let j = 0; j < 3; j++) acc += Gs[k * 9 + i * 3 + j] * srcA[k] * (Wl[k * 3 + j] + uxp[k * 3 + j]);
        hs[k * 3 + i] = acc;
      }
      for (let i = 0; i < 3; i++) {
        let acc = hs[k * 3 + i];
        for (let j = 0; j < 3; j++) acc += Gs[k * 9 + i * 3 + j] * En[k * 3 + j];
        const bn = sbus[k * 3 + i];
        if (bn >= 0) Iinj[bn] += acc;
      }
    }
    for (let k = 0; k < net.caps.length; k++) for (let i = 0; i < 3; i++) {
      const a = net.caps[k].a[i], b = net.caps[k].b[i], ih = capIh[k][i];
      if (a >= 0) Iinj[a] -= ih; if (b >= 0) Iinj[b] += ih;
    }
    if (srcOn) for (let j = 0; j < 6; j++) { const bn = sbus[j]; if (bn >= 0) Iinj[bn] -= busIh[j]; }
    const G = Gc.Ginv;
    for (let i = 0; i < nn; i++) { let acc = 0; const r = i * nn; for (let j = 0; j < nn; j++) acc += G[r + j] * Iinj[j]; v[i] = acc; }
    // ---- nonlinear ports: Newton on the port voltages, then correct all node voltages
    if (nP) {
      let any = false;
      for (let j = 0; j < nP; j++) {
        const pt = ports[j];
        v0p[j] = (pt.a >= 0 ? v[pt.a] : 0) - (pt.b >= 0 ? v[pt.b] : 0);
        if (pt.active && (pt.kind !== "mov" || Math.abs(v0p[j]) > 0.6 * pt.vpl || Math.abs(pi[j]) > 1e-3)) any = true;
      }
      if (any) {
        const Zp = Gc.Zp;
        for (let j = 0; j < nP; j++) pv[j] = ports[j].active ? (ports[j].kind === "mov" ? Math.max(-1.1 * ports[j].vpl, Math.min(1.1 * ports[j].vpl, v0p[j])) : v0p[j]) : v0p[j];
        for (let it = 0; it < 60; it++) {
          const hv = ports.map((pt, j) => hfun(pt, pv[j]));
          const F = new Array(nP), J = [];
          let nr = 0;
          for (let i = 0; i < nP; i++) {
            let s = pv[i] - v0p[i]; for (let j = 0; j < nP; j++) s += Zp[i][j] * hv[j][0];
            F[i] = -s; nr = Math.max(nr, Math.abs(s));
            J.push(ports.map((_, j) => (i === j ? 1 : 0) + Zp[i][j] * hv[j][1]));
          }
          if (nr < 1e-6 * Math.max(1, ...Array.from(v0p, Math.abs))) break;
          const dx = solveSmall(J, F);
          for (let j = 0; j < nP; j++) {
            let d = dx[j];
            if (ports[j].kind === "mov") d = Math.max(-0.05 * ports[j].vpl, Math.min(0.05 * ports[j].vpl, d));
            pv[j] += d;
          }
        }
        for (let j = 0; j < nP; j++) pi[j] = hfun(ports[j], pv[j])[0];
        const GA = Gc.GA;
        for (let i = 0; i < nn; i++) { let acc = 0; for (let j = 0; j < nP; j++) acc += GA[i * nP + j] * pi[j]; v[i] -= acc; }
      } else for (let j = 0; j < nP; j++) pi[j] = 0;
      // arc conductance dynamics and HIF randomness
      for (let j = 0; j < nP; j++) {
        const pt = ports[j]; if (!pt.active) continue;
        if (pt.kind === "arc") { const gst = Math.abs(pi[j]) / Ua; pt.g = Math.max(1e-8, pt.g + (gst - pt.g) * kA); }
        else if (pt.kind === "hif") { const sg = Math.sign(pv[j]); if (sg !== 0 && sg !== pt.lastSign) { pt.lastSign = sg; pt.rp = p.hif_rp_ohm * (1 + varH * (2 * rng() - 1)); pt.rn = p.hif_rn_ohm * (1 + varH * (2 * rng() - 1)); } }
      }
    }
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
        if (FDL) {
          const ik = bik[o], im = bim[o], zq = FDL.z[q], nz = FDL.nz;
          for (let j = 0; j < nz; j++) { const d = zq.dd[j], oo = sq * nz + j; FDL.wk[oo] = d.al * FDL.wk[oo] + zq.r[j] * (d.k1 * FDL.ikp[sq] + d.k2 * ik); FDL.wm[oo] = d.al * FDL.wm[oo] + zq.r[j] * (d.k1 * FDL.imp[sq] + d.k2 * im); }
          FDL.ikp[sq] = ik; FDL.imp[sq] = im;
          FDL.bFk[o] = vk + zq.Zeq * ik + FDL.ehk[sq]; FDL.bFm[o] = vm + zq.Zeq * im + FDL.ehm[sq];
        }
      }
    }
    for (let k = 0; k < 2; k++) {
      for (let i = 0; i < 3; i++) { const bn = sbus[k * 3 + i]; uprev[k * 3 + i] = En[k * 3 + i] - (bn >= 0 ? v[bn] : 0); }
      for (let i = 0; i < 3; i++) { let acc = hs[k * 3 + i]; for (let j = 0; j < 3; j++) acc += Gs[k * 9 + i * 3 + j] * uprev[k * 3 + j]; iprev[k * 3 + i] = acc; }
      srcHist(k);
    }
    const capI = net.caps.map(() => [0, 0, 0]);
    for (let k = 0; k < net.caps.length; k++) for (let i = 0; i < 3; i++) {
      const a = net.caps[k].a[i], b = net.caps[k].b[i];
      const vab = (a >= 0 ? v[a] : 0) - (b >= 0 ? v[b] : 0), ic = Gcap[k] * vab + capIh[k][i];
      capI[k][i] = ic; capIh[k][i] = -Gcap[k] * vab - ic;
    }
    // ---- breaker poles: open at the first current zero after the trip command; reclose after the dead time
    let swChanged = false;
    cbOps.forEach((cb, k) => {
      for (let i = 0; i < 3; i++) {
        if (!st.sw[k][i]) continue;
        const a = cb.a[i], b = cb.b[i];
        const ii = ((a >= 0 ? v[a] : 0) - (b >= 0 ? v[b] : 0)) / R_ON;
        if (cb.cmd !== null && cb.toOpen[i] && n > cb.cmd && (ii === 0 || Math.sign(ii) !== Math.sign(cb.prevI[i]))) {
          st.sw[k][i] = false; swChanged = true; cb.openT[i] = n;
          ev(n, `${NAMES[cb.e]} CB L${cb.c} pole ${"ABC"[i]} open`);
        }
        cb.prevI[i] = ii;
      }
      if (cb.cmd !== null && [0, 1, 2].every((i) => !cb.toOpen[i] || !st.sw[k][i]) && !cb.done) {
        cb.done = true; cb.lastOpen = n;
        if (ar && !cb.retrip) cb.closeAt = n + Math.round(p.ar_dead_ms * 1e-3 / dt);
        else cb.lock = true;
      }
      if (cb.closeAt && n === cb.closeAt) {
        for (let i = 0; i < 3; i++) if (cb.toOpen[i]) st.sw[k][i] = true;
        swChanged = true; cb.closeAt = null; ev(n, `${NAMES[cb.e]} CB L${cb.c} reclose`);
        // re-trip if a fault is still present on this circuit
        if (net.faults.some((f, j) => st.faults[j] && faultOn(f, cb.c))) {
          cb.retrip = true; cb.done = false; cb.cmd = n + Math.round(p.cb_retrip_ms * 1e-3 / dt);
          cb.toOpen = [true, true, true]; ev(n, `${NAMES[cb.e]} CB L${cb.c} closed onto a fault, re-trip follows`);
          cb.pendingCmd = true;
        } else { cb.cmd = null; cb.toOpen = [false, false, false]; cb.lock = true; ev(n, `${NAMES[cb.e]} CB L${cb.c} reclose successful`); }
      }
      if (cb.pendingCmd && n === cb.cmd) { cb.pendingCmd = false; ev(n, `${NAMES[cb.e]} CB L${cb.c} re-trip (three-pole)`); }
    });
    // transient faults go out once every pole feeding them is open (+ de-ionisation time)
    if (swChanged && transient) {
      net.faults.forEach((f, k) => {
        if (!f.transient || !st.faults[k] || faultOff[k] !== null) return;
        const feeders = cbOps.map((cb, j) => ({ cb, j })).filter(({ cb }) => faultOn(f, cb.c));
        if (feeders.length < 2) return; // needs both ends able to open
        const iso = feeders.every(({ cb, j }) => faultPh(f, cb.c).every((ph) => !st.sw[j][ph]));
        if (iso) faultOff[k] = n + Math.max(1, Math.round(p.fault_deion_ms * 1e-3 / dt));
      });
    }
    if (srcOn) for (let j = 0; j < 6; j++) { const bn = sbus[j]; if (bn >= 0) { const vb = v[bn], ic = 2 * BUS_C / dt * vb + busIh[j]; busIh[j] = -2 * BUS_C / dt * vb - ic; } }
    if (swChanged && !srcOn) {
      // first pole movement: switch on source damping and bus stray capacitance (C starts charged, i = 0), so that a
      // pole interrupting the last connection of a bus sees a realistic TRV instead of an ideal inductive chop
      // Rp = BUS_Q·sqrt(L/C) across each source inductance, written as Rp = k·2L/dt
      srcOn = true;
      net.src.forEach((sr, k) => { const Ls = (sr.L[0][0] + sr.L[1][1] + sr.L[2][2]) / 3; srcK[k] = BUS_Q * Math.sqrt(Ls / BUS_C) / (2 * Ls / dt); srcA[k] = srcK[k] / (srcK[k] + 1); });
      setSrcG(); srcHist(0); srcHist(1);
      for (let j = 0; j < 6; j++) { const bn = sbus[j]; busIh[j] = bn >= 0 ? -2 * BUS_C / dt * v[bn] : 0; }
    }
    if (swChanged) selectG();
    if (n % os === 0) {
      const m = n / os;
      for (let i = 0; i < 3; i++) {
        out.VL[i][m] = LB[i] >= 0 ? v[LB[i]] : 0; out.VR[i][m] = RB[i] >= 0 ? v[RB[i]] : 0;
        out.VLl[i][m] = S1L[i] >= 0 ? v[S1L[i]] : 0; out.VRl[i][m] = S1R[i] >= 0 ? v[S1R[i]] : 0;
      }
      net.faults.forEach((f, k) => {
        const vf = f.nodes.map((a) => (a >= 0 ? v[a] : 0));
        for (let i = 0; i < 3; i++) out.VF[k][i][m] = vf[i];
        if (linearFault[k]) { for (let i = 0; i < 3; i++) { let s = 0; if (st.faults[k]) for (let j = 0; j < vf.length; j++) s += f.Y[i][j] * vf[j]; out.IF[k][i][m] = s; } }
        else {
          const ii = [0, 0, 0];
          ports.forEach((pt, j) => { if (pt.fault !== k) return; if (pt.b < 0 || f.inter) ii[pt.ph] += pi[j]; else { ii[pt.ph] += pi[j]; const nx = f.phases[f.phases.indexOf(pt.ph) + 1]; ii[nx] -= pi[j]; } });
          for (let i = 0; i < 3; i++) out.IF[k][i][m] = ii[i];
        }
      });
      net.caps.forEach((cp, k) => { for (let i = 0; i < 3; i++) { out.VCap[k][i][m] = (cp.a[i] >= 0 ? v[cp.a[i]] : 0) - (cp.b[i] >= 0 ? v[cp.b[i]] : 0); } });
      ports.forEach((pt, j) => { if (pt.kind === "mov") out.IMov[pt.cap][pt.ph][m] = pi[j]; });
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
  return applyInstruments({ p, fs, N: nOut, tf, nFault: Math.floor(nf / os), net, events,
    V_local: out.VL, V_remote: out.VR, Vline_local: out.VLl, Vline_remote: out.VRl,
    I1_local: out.IK.slice(0, 3), I2_local: out.IK.slice(3, 6),
    I1_remote: out.IM.slice(0, 3), I2_remote: out.IM.slice(3, 6),
    VF: out.VF, IF: out.IF, faults: net.faults.map((f) => ({ label: f.label, type: f.type, circuit: f.circuit, loc: f.loc })),
    VCap: out.VCap, IMov: out.IMov, caps: net.caps.map((c) => ({ c: c.c, e: c.e })) });
}

// ---------------------------------------------------------------- instrument transformers and recorder front end
// Post-processing of the simulated primary quantities, in this order: CT / CVT, anti-alias filter, decimation to the
// recorder rate, noise, ADC. Outputs stay in primary units (secondary × ratio), so channel scaling is unchanged.
function instrumentsOn(p) {
  return p.ct_model !== "ideal" || p.vt_model !== "ideal" || p.aa_filter !== "none" || p.rec_decimate > 1 || p.adc_bits > 0 || p.noise_snr_db > 0;
}
// fundamental phasor of the first cycle (the prefault is a clean steady state): x(t) = Re(X e^{jωt})
function firstCyclePhasor(a, fs, f0) {
  const n = Math.max(2, Math.round(fs / f0)), w = 2 * Math.PI * f0; let re = 0, im = 0;
  for (let k = 0; k < n && k < a.length; k++) { re += a[k] * Math.cos(w * k / fs); im -= a[k] * Math.sin(w * k / fs); }
  return [2 * re / n, 2 * im / n];
}
// CT with a saturating core (IEEE PSRC style): flux λ' = Rb·i2, i2 = i1/N − im(λ), im = 10 A·|λ/λs|^S, λs = √2·Vs/ω
function ctSaturate(i1, fs, p) {
  const N = p.ct_primary / p.ct_secondary, Rb = p.ct_burden_ohm, S = p.ct_s, w = 2 * Math.PI * p.frequency_hz, dt = 1 / fs;
  const ls = Math.SQRT2 * p.ct_vs_v / w, Ie = 10;
  const im = (l) => { const x = Math.abs(l / ls); return Math.sign(l) * Ie * Math.pow(x, S); };
  const dim = (l) => { const x = Math.abs(l / ls); return Ie * S * Math.pow(x, S - 1) / ls; };
  const ph = firstCyclePhasor(i1, fs, p.frequency_hz);
  let lam = Rb * ph[1] / N / w + p.ct_remanence_pu * ls;
  const out = new Float64Array(i1.length);
  let i2p = i1[0] / N - im(lam);
  for (let n = 0; n < i1.length; n++) {
    const is = i1[n] / N, l0 = lam, h = dt / 2 * Rb;
    let l = l0;
    for (let it = 0; it < 30; it++) {
      const F = l - l0 - h * (is - im(l) + i2p), dF = 1 + h * dim(l), d = F / dF;
      l -= d; if (Math.abs(d) < 1e-12 * (Math.abs(l) + ls)) break;
    }
    lam = l; const i2 = is - im(l); i2p = i2; out[n] = i2 * N;
  }
  return out;
}
// CVT: divider equivalent Ce, tuning reactor Lc (Q 20), stray Cp at the intermediate transformer, resistive burden Rb.
// States x = [vCe, iL, vo] on the intermediate-voltage side; trapezoidal with a steady-state (phasor) start.
function cvtResponse(v, fs, p) {
  const w = 2 * Math.PI * p.frequency_hz, dt = 1 / fs;
  const vph = p.voltage_kv * 1e3 / Math.sqrt(3), vint = p.cvt_vint_kv * 1e3 / Math.sqrt(3), k = vint / vph;
  const Ce = p.cvt_ce_nf * 1e-9, Lc = 1 / (w * w * Ce), Rc = w * Lc / 20, Cp = 2e-9, Rb = vint * vint / p.cvt_burden_va;
  const A = [[0, 1 / Ce, 0], [-1 / Lc, -Rc / Lc, -1 / Lc], [0, 1 / Cp, -1 / (Rb * Cp)]], B = [0, 1 / Lc, 0];
  // discrete matrices: x_n = M (P x_{n-1} + dt/2 B (u_n + u_{n-1}))
  const I3 = (i, j) => (i === j ? 1 : 0);
  const Mi = A.map((r, i) => r.map((a, j) => I3(i, j) - dt / 2 * a)), P = A.map((r, i) => r.map((a, j) => I3(i, j) + dt / 2 * a));
  const M = rinv(Mi);
  // steady state: (jωI − A) X = B U
  const U = firstCyclePhasor(v, fs, p.frequency_hz).map((x) => x * k);
  const Z = A.map((r, i) => r.map((a, j) => [-a, i === j ? w : 0]));
  const X = csolve(Z, B.map((b) => C.mul([b, 0], U)));
  let x = X.map((c) => c[0]);
  const out = new Float64Array(v.length); let up = v[0] * k;
  for (let n = 0; n < v.length; n++) {
    const u = v[n] * k, y = [0, 0, 0];
    for (let i = 0; i < 3; i++) { let a = dt / 2 * B[i] * (u + up); for (let j = 0; j < 3; j++) a += P[i][j] * x[j]; y[i] = a; }
    const xn = [0, 0, 0]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) xn[i] += M[i][j] * y[j];
    x = xn; up = u; out[n] = x[2] / k;
  }
  return out;
}
// Butterworth low pass as cascaded biquads (bilinear transform, pre-warped), started from the steady prefault cycle
function butterworth(a, fs, fc, order, f0) {
  const K = Math.tan(Math.PI * fc / fs), secs = [];
  for (let m = 0; m < order / 2; m++) {
    const q = 1 / (2 * Math.cos(Math.PI * (2 * m + 1) / (2 * order))), n = 1 / (1 + K / q + K * K);
    secs.push({ b0: K * K * n, b1: 2 * K * K * n, b2: K * K * n, a1: 2 * (K * K - 1) * n, a2: (1 - K / q + K * K) * n, z1: 0, z2: 0 });
  }
  const step = (x) => { for (const s of secs) { const y = s.b0 * x + s.z1; s.z1 = s.b1 * x - s.a1 * y + s.z2; s.z2 = s.b2 * x - s.a2 * y; x = y; } return x; };
  const cyc = Math.max(1, Math.round(fs / f0)), warm = Math.min(a.length, cyc);
  for (let r = 0; r < 20; r++) for (let n = 0; n < warm; n++) step(a[n]);   // settle on the periodic prefault cycle
  const out = new Float64Array(a.length); for (let n = 0; n < a.length; n++) out[n] = step(a[n]);
  return out;
}
function applyInstruments(r) {
  const p = r.p;
  if (!instrumentsOn(p)) return r;
  const fs = r.fs, d = p.rec_decimate, fs2 = fs / d, N2 = Math.floor(r.N / d);
  const fc = p.aa_fc_hz > 0 ? p.aa_fc_hz : fs2 / 4, ord = p.aa_filter === "butter4" ? 4 : 2;
  const rng = mulberry32((p.noise_seed | 0) || 1);
  const gauss = () => { let u = 0, v = 0; while (u === 0) u = rng(); v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const vRated = p.voltage_kv * 1e3 / Math.sqrt(3), iRated = p.ct_primary;
  const chain = (a, kind) => {
    let x = a;
    if (kind === "V" && p.vt_model === "cvt") x = cvtResponse(x, fs, p);
    if (kind === "I" && p.ct_model === "saturating") x = ctSaturate(x, fs, p);
    if (p.aa_filter !== "none") x = butterworth(x, fs, fc, ord, p.frequency_hz);
    if (d > 1) { const y = new Float64Array(N2); for (let n = 0; n < N2; n++) y[n] = x[n * d]; x = y; } else if (x === a) x = Float64Array.from(a);
    if (kind === "raw") return x;
    const rated = kind === "V" ? vRated : iRated;
    if (p.noise_snr_db > 0) { const sg = rated / Math.pow(10, p.noise_snr_db / 20); for (let n = 0; n < x.length; n++) x[n] += sg * gauss(); }
    if (p.adc_bits > 0) {
      const FS = Math.SQRT2 * rated * (kind === "V" ? p.adc_v_fs_pu : p.adc_i_fs_pu), q = 2 * FS / Math.pow(2, p.adc_bits);
      for (let n = 0; n < x.length; n++) x[n] = Math.max(-FS, Math.min(FS - q, Math.round(x[n] / q) * q));
    }
    return x;
  };
  const m3 = (arr, kind) => arr.map((a) => chain(a, kind));
  const o = Object.assign({}, r, { fs: fs2, N: N2, nFault: Math.floor(r.nFault / d), simFs: fs,
    V_local: m3(r.V_local, "V"), V_remote: m3(r.V_remote, "V"), Vline_local: m3(r.Vline_local, "V"), Vline_remote: m3(r.Vline_remote, "V"),
    I1_local: m3(r.I1_local, "I"), I2_local: m3(r.I2_local, "I"), I1_remote: m3(r.I1_remote, "I"), I2_remote: m3(r.I2_remote, "I"),
    VF: r.VF.map((f) => m3(f, "raw")), IF: r.IF.map((f) => m3(f, "raw")), VCap: r.VCap.map((c) => m3(c, "raw")), IMov: r.IMov.map((c) => m3(c, "raw")) });
  return o;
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

function headerText(p, end, events) {
  const keys = ["fault_type", "fault_circuit", "fault_resistance", "fault_location_km", "fault_model", "fault_persistence", "inception_angle_deg", "angle_reference", "scenario",
    "fault2_type", "fault2_circuit", "fault2_location_km", "fault2_delay_ms", "fault2_model", "fault2_persistence", "cb_trip", "cb_poles", "ar_mode", "sc_location", "sc_comp_pct",
    "local_mva", "remote_mva", "local_xr", "remote_xr", "local_xr0", "remote_xr0", "line_length_km", "line_input", "line_model", "sampling_rate_hz", "duration_ms", "prefault_pct"];
  const fmtv = (v) => (typeof v === "number" ? (Number.isInteger(v) ? v.toFixed(1) : String(v)) : String(v));
  const lines = [`Parallel Line Analysis Studio / dcline_comtrade.py v${ENGINE_VERSION}`, `Simulated record, ${end} end of circuit L1`]
    .concat(keys.filter((k) => !(k.startsWith("fault2_") && k !== "fault2_type" && p.fault2_type === "none")).map((k) => `${k} = ${fmtv(p[k])}`));
  if (instrumentsOn(p)) lines.push(...["ct_model", "ct_vs_v", "ct_burden_ohm", "ct_s", "ct_remanence_pu", "vt_model", "cvt_ce_nf", "cvt_vint_kv", "cvt_burden_va",
    "aa_filter", "aa_fc_hz", "rec_decimate", "adc_bits", "adc_v_fs_pu", "adc_i_fs_pu", "noise_snr_db", "noise_seed"].map((k) => `${k} = ${fmtv(p[k])}`));
  if (events && events.length) lines.push("events:", ...events.map((e) => `  ${(e.t * 1e3).toFixed(3)} ms  ${e.text}`));
  return lines.join("\n") + "\n";
}

function caseName(idx, p) {
  const g = (x) => fmtG(x).replace(".", "p");
  const mva = p.local_mva === p.remote_mva ? fmtG(p.local_mva) : `${fmtG(p.local_mva)}-${fmtG(p.remote_mva)}`;
  return `C${pad(idx, 5)}_${p.fault_type}${String(p.fault_circuit).toUpperCase() === "L1L2" ? "-L1L2" : ""}_${fmtG(p.inception_angle_deg)}deg_Rf${g(p.fault_resistance)}_${SCEN_SHORT[p.scenario]}_${mva}MVA_${g(p.fault_location_km)}km`;
}

// Every channel a record can hold. ids are stable and used in the "channels" parameter.
const CHANNEL_INFO = [
  ["VA", "Bus voltage A", "V"], ["VB", "Bus voltage B", "V"], ["VC", "Bus voltage C", "V"],
  ["VAl", "Line-side voltage A (L1)", "V"], ["VBl", "Line-side voltage B (L1)", "V"], ["VCl", "Line-side voltage C (L1)", "V"],
  ["IA", "L1 current A", "A"], ["IB", "L1 current B", "A"], ["IC", "L1 current C", "A"], ["IN", "L1 residual current", "A"],
  ["IAp", "L2 current A", "A"], ["IBp", "L2 current B", "A"], ["ICp", "L2 current C", "A"], ["INp", "L2 residual current", "A"],
  ["VFA", "Fault-point voltage A", "V"], ["VFB", "Fault-point voltage B", "V"], ["VFC", "Fault-point voltage C", "V"],
  ["IFA", "Fault current A", "A"], ["IFB", "Fault current B", "A"], ["IFC", "Fault current C", "A"],
  ["VSCA", "Series capacitor voltage A", "V"], ["VSCB", "Series capacitor voltage B", "V"], ["VSCC", "Series capacitor voltage C", "V"],
  ["IMOVA", "MOV current A", "A"], ["IMOVB", "MOV current B", "A"], ["IMOVC", "MOV current C", "A"],
];
const CHANNEL_IDS = CHANNEL_INFO.map((c) => c[0]);
function selectedChannels(p) {
  const raw = String(p.channels || "").split(/[,;\s]+/).filter(Boolean);
  if (!raw.length) return ["VA", "VB", "VC", "IA", "IB", "IC", String(p.in_channel).toUpperCase() === "IN" ? "IN" : "INp"];
  const out = [];
  for (const c of raw) { const id = CHANNEL_IDS.find((x) => x.toLowerCase() === c.toLowerCase()); if (!id) throw new Error(`unknown channel ${c}`); if (!out.includes(id)) out.push(id); }
  return out;
}
function channelData(r, end, id) {
  const L = end === "local";
  const V = L ? r.V_local : r.V_remote, Vl = L ? r.Vline_local : r.Vline_remote;
  const I1 = L ? r.I1_local : r.I1_remote, I2 = L ? r.I2_local : r.I2_remote;
  const sum = (a) => { const o = new Float64Array(r.N); for (let k = 0; k < r.N; k++) o[k] = a[0][k] + a[1][k] + a[2][k]; return o; };
  const ph = "ABC".indexOf(id.slice(-1));
  const zero = () => new Float64Array(r.N);
  const cap = () => { const k = r.caps.findIndex((c) => c.c === 1 && c.e === (L ? "L" : "R")); return k; };
  if (/^V[ABC]$/.test(id)) return V[ph];
  if (/^V[ABC]l$/.test(id)) return Vl["ABC".indexOf(id[1])];
  if (/^I[ABC]$/.test(id)) return I1[ph];
  if (/^I[ABC]p$/.test(id)) return I2["ABC".indexOf(id[1])];
  if (id === "IN") return sum(I1);
  if (id === "INp") return sum(I2);
  if (/^VF[ABC]$/.test(id)) return r.VF[0][ph];
  if (/^IF[ABC]$/.test(id)) { if (r.IF.length === 1) return r.IF[0][ph]; const o = zero(); for (const f of r.IF) for (let k = 0; k < r.N; k++) o[k] += f[ph][k]; return o; }
  if (/^VSC[ABC]$/.test(id)) { const k = cap(); return k < 0 ? zero() : r.VCap[k][ph]; }
  if (/^IMOV[ABC]$/.test(id)) { const k = cap(); return k < 0 ? zero() : r.IMov[k][ph]; }
  throw new Error(`unknown channel ${id}`);
}
function caseChannels(r, end) {
  const p = r.p;
  const vt = [p.vt_primary, p.vt_secondary], ct = [p.ct_primary, p.ct_secondary];
  return selectedChannels(p).map((id) => {
    const info = CHANNEL_INFO.find((c) => c[0] === id), unit = info[2];
    const last = id.replace(/[lp]$/, "").slice(-1);
    const phs = "ABC".includes(last) ? last : "N";
    const rr = unit === "V" ? vt : ct;
    return { name: id, ph: phs, unit, data: channelData(r, end, id), pri: rr[0], sec: rr[1] };
  });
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
    if (p.comtrade_layout === "cff") files.push({ base, parts: [{ ext: "cff", data: packCff(cfg, dat, p.comtrade_format, headerText(p, end, r.events)) }] });
    else files.push({ base, parts: [{ ext: "cfg", data: new TextEncoder().encode(cfg) }, { ext: "dat", data: dat }] });
  }
  return { name, p, r, files };
}

// ---------------------------------------------------------------- sweeps
function buildCases(base, sweep, mode, opts) {
  const keys = Object.keys(sweep || {});
  const vals = keys.map((k) => (Array.isArray(sweep[k]) ? sweep[k] : [sweep[k]]));
  if (!keys.length) return [Object.assign({}, base)];
  let combos = [];
  if (mode === "montecarlo") {
    // random cases: a numeric sweep is a range (uniform between its lowest and highest value), a list is picked from
    const n = Math.round((opts && opts.n) || 100), rng = mulberry32(((opts && opts.seed) | 0) || 1);
    if (!(n >= 1 && n <= 200000)) throw new Error("Monte Carlo case count must be between 1 and 200000");
    const num = vals.map((vs) => vs.length > 1 && vs.every((v) => typeof v === "number" || (typeof v === "string" && v.trim() !== "" && !isNaN(Number(v)))));
    for (let c = 0; c < n; c++) combos.push(vals.map((vs, i) => {
      if (num[i]) { const xs = vs.map(Number), lo = Math.min(...xs), hi = Math.max(...xs); return Number((lo + (hi - lo) * rng()).toPrecision(5)); }
      return vs[Math.min(vs.length - 1, Math.floor(rng() * vs.length))];
    }));
  } else if (mode === "oat") {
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

// ---------------------------------------------------------------- network stages (prefault, faults, trips, dead time, reclose ...)
// Runs a short, low-rate simulation of the base case with ideal instrument transformers, splits it at the
// switching events and returns one-cycle DFT phasors (RMS) of bus voltage and line currents at the end of
// each stage, the breaker pole states and the active faults.
function networkStages(base) {
  const p0 = resolveParams(base);
  const ms = (x) => Number(x) || 0;
  const trips = p0.cb_trip === "none" ? 0 : Math.max(ms(p0.cb_trip_local_ms), ms(p0.cb_trip_remote_ms));
  const f2 = p0.fault2_type && p0.fault2_type !== "none" ? ms(p0.fault2_delay_ms) : 0;
  const ar = p0.cb_trip !== "none" && p0.ar_mode === "reclose" ? ms(p0.ar_dead_ms) + Math.max(ms(p0.cb_retrip_ms), trips) + 60 : 0;
  const pre = 40, dur = pre + Math.max(trips, f2) + ar + 160;
  const p = resolveParams(Object.assign({}, base, { sampling_rate_hz: 50000, oversample: 1, duration_ms: dur, prefault_pct: 100 * pre / dur,
    ct_model: "ideal", vt_model: "ideal", aa_filter: "none", adc_bits: 0, noise_snr_db: 0, rec_decimate: 1 }));
  const r = simulate(p);
  const fs = r.fs, w = 2 * Math.PI * p.frequency_hz, Nc = Math.round(fs / p.frequency_hz), T = r.N / fs;
  const dft = (x, te) => {
    let k1 = Math.min(r.N, Math.round(te * fs)), k0 = Math.max(0, k1 - Nc); k1 = k0 + Nc; if (k1 > r.N) { k1 = r.N; k0 = k1 - Nc; }
    let re = 0, im = 0; for (let k = k0; k < k1; k++) { const a = w * k / fs; re += x[k] * Math.cos(a); im -= x[k] * Math.sin(a); }
    return [re * Math.SQRT2 / Nc, im * Math.SQRT2 / Nc];
  };
  const stages = stageList(r.events, r.faults, T);
  stages.forEach((sg, i) => {
    const nx = stages[i + 1];
    const span = sg.t1 - sg.t0, te = nx ? sg.t1 - 0.0005 : Math.min(T, sg.t0 + 0.15);
    sg.approx = i > 0 && te - sg.t0 < 1 / p.frequency_hz;
    sg.te = te;
    const ph = (V, I1, I2) => ({ V: V.map((x) => dft(x, te)), I: I1.map((x) => dft(x, te)), I2: I2.map((x) => dft(x, te)) });
    sg.local = ph(r.V_local, r.I1_local, r.I2_local); sg.remote = ph(r.V_remote, r.I1_remote, r.I2_remote);
    sg.span = span;
  });
  return { tf: r.tf, stages, faults: r.faults };
}
// Split a simulation's event list into stages (prefault, faults, trips, dead time, reclose ...), with the
// breaker poles open and the faults active during each stage. Used by the network view and the playback bar.
function stageList(events, faults, T) {
  const kind = (t) => /pole [ABC] open/.test(t) ? "open" : / reclose$/.test(t) ? "close" : / extinguished$/.test(t) ? "ext" : /^F\d .* on L[\dL]+ at/.test(t) ? "fault" : null;
  const evs = events.filter((e) => kind(e.text));
  const clusters = [];
  for (const e of evs) { const c = clusters[clusters.length - 1]; if (c && e.t - c.t < 0.010) c.ev.push(e); else clusters.push({ t: e.t, ev: [e] }); }
  const st = { cb: {}, faults: faults.map(() => false), reclosed: false };
  const snap = () => ({ cb: JSON.parse(JSON.stringify(st.cb)), faults: st.faults.slice() });
  const stages = [{ key: "pre", t0: 0, t1: clusters.length ? clusters[0].t : T, ...snap(), ev: [] }];
  clusters.forEach((c, i) => {
    for (const e of c.ev) {
      const m = e.text.match(/^(Local|Remote) CB L(\d)/), k = kind(e.text);
      if (m) { const id = m[1].toLowerCase() + m[2]; st.cb[id] = st.cb[id] || []; if (k === "open") { const ph = e.text.match(/pole ([ABC]) open/)[1]; if (!st.cb[id].includes(ph)) st.cb[id].push(ph); } if (k === "close") { st.cb[id] = []; st.reclosed = true; } }
      if (k === "fault") st.faults[faults.findIndex((f) => e.text.startsWith(f.label + " "))] = true;
      if (k === "ext") st.faults[faults.findIndex((f) => e.text.startsWith(f.label + " "))] = false;
    }
    stages.push({ key: "s" + i, t0: c.t, t1: i + 1 < clusters.length ? clusters[i + 1].t : T, ...snap(), ev: c.ev.map((e) => e.text), reclosedBefore: st.reclosed });
  });
  // titles
  const ends = (evl) => { const L = evl.some((t) => t.startsWith("Local")), R = evl.some((t) => t.startsWith("Remote")); return L && R ? "Both Ends" : L ? "Local" : "Remote"; };
  stages.forEach((sg, i) => {
    const k = sg.ev.map(kind), nx = stages[i + 1];
    if (i === 0) sg.title = "Prefault";
    else if (k.includes("fault")) sg.title = sg.ev.filter((t) => kind(t) === "fault").map((t) => "Fault " + t.slice(1, 2)).join(" + ");
    else if (k.includes("close")) sg.title = `${ends(sg.ev)} Reclose`;
    else if (k.includes("open")) {
      const re = stages.slice(0, i).some((x) => x.ev.some((t) => kind(t) === "close"));
      const anyClosed = Object.values(sg.cb).some((o) => o.length < 3) || false;
      const later = stages.slice(i + 1), firstNonExt = later.find((x) => x.ev.some((t) => kind(t) !== "ext"));
      sg.title = firstNonExt && firstNonExt.ev.some((t) => kind(t) === "close") ? "Dead Time" : `${ends(sg.ev)} ${re ? "Re-Trip" : "Trip"}`;
      if (!nx && !anyClosed && sg.faults.some((f) => f)) sg.title = `${ends(sg.ev)} ${re ? "Re-Trip" : "Trip"}, Line Open`;
    } else if (k.includes("ext")) sg.title = i > 0 && stages[i - 1].title === "Dead Time" ? "Dead Time, Fault Extinguished" : "Fault Extinguished";
  });
  return stages;
}

const DCLineEngine = { ENGINE_VERSION, DEFAULTS, ALIASES, SCENARIOS, SCEN_SHORT, FAULT_TYPES, INTER_TYPES, FAULT_CIRCUITS, resolveParams,
  simulate, steadyState, networkStages, stageList, writeComtrade, packCff, caseName, exportCase, buildCases, normaliseFault, modeParams,
  CHANNEL_INFO, selectedChannels, channelData, lineConstants, geometrySequence, lineModel, fdPrepare, fdSection };
if (typeof module !== "undefined" && module.exports) module.exports = DCLineEngine;
if (typeof self !== "undefined") self.DCLineEngine = DCLineEngine;
