// ============================================================================
// Analysis tab: travelling-wave extraction, arrival detection, Bewley lattice,
// single- and double-ended TW fault location, and DFT phasors over time.
// Works on the case simulated in the Waveforms tab (PV).
// ============================================================================

const TW = {
  // ------------------------------------------------------------ signal processing
  // Clarke (alpha, beta, zero) components of three phase arrays
  clarke(a, b, c) {
    const n = a.length, al = new Float64Array(n), be = new Float64Array(n), ze = new Float64Array(n);
    const k = 1 / Math.sqrt(3);
    for (let i = 0; i < n; i++) {
      al[i] = (2 * a[i] - b[i] - c[i]) / 3;
      be[i] = (b[i] - c[i]) * k;
      ze[i] = (a[i] + b[i] + c[i]) / 3;
    }
    return { alpha: al, beta: be, zero: ze };
  },
  // incremental quantity: x[n] - x[n - one cycle]; removes the steady power-frequency part
  delta(x, nc) {
    const y = new Float64Array(x.length);
    for (let i = nc; i < x.length; i++) y[i] = x[i] - x[i - nc];
    return y;
  },
  // differentiator-smoother: mean of the next k samples minus mean of the previous k.
  // A step becomes a triangle that peaks at the step instant.
  diffSmooth(x, k) {
    const n = x.length, y = new Float64Array(n), cs = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) cs[i + 1] = cs[i] + x[i];
    for (let i = k; i + k <= n; i++) y[i] = ((cs[i + k] - cs[i]) - (cs[i] - cs[i - k])) / k;
    return y;
  },
  // undecimated (a trous) Daubechies-4 wavelet detail at level j, aligned to the input
  DB4_H: [0.2303778133088964, 0.7148465705529154, 0.6308807679298587, -0.0279837694168599,
    -0.1870348117190931, 0.0308413818355607, 0.0328830116668852, -0.0105974017850690],
  swtDetail(x, level) {
    const h = TW.DB4_H, L = h.length, g = h.map((v, i) => (i % 2 ? -1 : 1) * h[L - 1 - i]);
    let a = x;
    let d = null;
    for (let j = 1; j <= level; j++) {
      const s = 1 << (j - 1), n = a.length, na = new Float64Array(n), nd = new Float64Array(n);
      const shift = Math.round((L - 1) * s / 2);
      for (let i = 0; i < n; i++) {
        let sa = 0, sd = 0;
        for (let k = 0; k < L; k++) {
          let idx = i + shift - k * s; if (idx < 0) idx = 0; else if (idx >= n) idx = n - 1;
          sa += h[k] * a[idx]; sd += g[k] * a[idx];
        }
        na[i] = sa / Math.SQRT2; nd[i] = sd / Math.SQRT2;
      }
      a = na; d = nd;
    }
    return d;
  },
  // ------------------------------------------------------------ arrival detection
  // returns [{i, t, amp}] of local maxima of |y| above threshold, after index i0, up to i1
  detect(y, fs, i0, i1, opt) {
    const pre0 = Math.max(0, i0 - Math.round(opt.noiseWin * fs)), pre1 = Math.max(pre0 + 1, i0 - 2);
    let s2 = 0, cnt = 0, peak = 0;
    for (let i = pre0; i < pre1; i++) { s2 += y[i] * y[i]; cnt++; }
    for (let i = i0; i <= i1; i++) peak = Math.max(peak, Math.abs(y[i]));
    const noise = Math.sqrt(s2 / Math.max(1, cnt));
    const thr = Math.max(opt.kNoise * noise, opt.relThr * peak, 1e-12);
    const gap = Math.max(2, Math.round(opt.minGap * fs));
    const out = [];
    for (let i = Math.max(1, i0); i < Math.min(y.length - 1, i1); i++) {
      const v = Math.abs(y[i]);
      if (v < thr || v < Math.abs(y[i - 1]) || v < Math.abs(y[i + 1])) continue;
      // parabolic interpolation of the peak for sub-sample timing
      const ym = Math.abs(y[i - 1]), yp = Math.abs(y[i + 1]), den = ym - 2 * v + yp;
      const off = den !== 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (ym - yp) / den)) : 0;
      const a = { i, t: (i + off) / fs, amp: y[i] };
      const last = out[out.length - 1];
      if (last && i - last.i < gap) { if (Math.abs(a.amp) > Math.abs(last.amp)) out[out.length - 1] = a; continue; }
      out.push(a);
    }
    return { arrivals: out, thr, noise, peak };
  },
  // ------------------------------------------------------------ Bewley lattice (ray tracing)
  // bus at x=0 and x=L, fault at x=d. Waves leave the fault at t0 in both directions; at the
  // buses they reflect; at the fault they reflect and transmit. Returns segments and the
  // arrival times at both buses, with the path, up to tMax.
  lattice(L, d, v, t0, tMax, maxSeg = 400) {
    const segs = [], arr = { local: [], remote: [] };
    const q = [{ x: d, t: t0, dir: -1, path: "F", order: 0 }, { x: d, t: t0, dir: +1, path: "F", order: 0 }];
    const eps = 1e-9 * L;
    while (q.length && segs.length < maxSeg) {
      const r = q.shift();
      // next discontinuity in the direction of travel
      let xe;
      if (r.dir < 0) xe = r.x > d + eps ? d : 0;
      else xe = r.x < d - eps ? d : L;
      const te = r.t + Math.abs(xe - r.x) / v;
      if (te > tMax) { segs.push({ x0: r.x, t0: r.t, x1: r.x + r.dir * (tMax - r.t) * v, t1: tMax, order: r.order, open: true }); continue; }
      segs.push({ x0: r.x, t0: r.t, x1: xe, t1: te, order: r.order });
      if (Math.abs(xe) < eps || Math.abs(xe - L) < eps) {
        const end = Math.abs(xe) < eps ? "local" : "remote", tag = end === "local" ? "L" : "R";
        const path = r.path + tag;
        arr[end].push({ t: te, path, order: r.order });
        q.push({ x: xe, t: te, dir: -r.dir, path, order: r.order + 1 });
      } else {
        // at the fault: reflection and transmission
        q.push({ x: xe, t: te, dir: -r.dir, path: r.path + "F", order: r.order + 1 });
        q.push({ x: xe, t: te, dir: r.dir, path: r.path + "f", order: r.order + 1 });
      }
      q.sort((a, b) => a.t - b.t);
    }
    // merge arrivals that coincide in time (different paths, same length)
    for (const k of ["local", "remote"]) {
      const a = arr[k].sort((x, y) => x.t - y.t), m = [];
      for (const e of a) { const l = m[m.length - 1]; if (l && Math.abs(l.t - e.t) < 1e-9) l.paths.push(e.path); else m.push({ t: e.t, paths: [e.path], order: e.order }); }
      arr[k] = m;
    }
    return { segs, arr };
  },
  // ------------------------------------------------------------ fault location
  doubleEnded(L, v, tL, tR) { return (L + v * (tL - tR)) / 2; },
  // single-ended at one end: first arrival t1 and a later arrival t2. Two readings:
  // the later wave is the reflection from the fault (d = v dt/2) or the reflection from the far bus that
  // came back through the fault (d = L - v dt/2)
  singleEnded(L, v, t1, t2) { const dt = t2 - t1; return { fault: v * dt / 2, far: L - v * dt / 2 }; },
};

// ------------------------------------------------------------------ DFT phasors over time
const DFT = {
  // full-cycle (or half-cycle) recursive-free sliding DFT; returns magnitude (RMS) and angle (deg)
  sliding(x, fs, f0, cycles) {
    const N = Math.max(4, Math.round(cycles * fs / f0)), n = x.length;
    const mag = new Float64Array(n).fill(NaN), ang = new Float64Array(n).fill(NaN);
    const w = 2 * Math.PI * f0 / fs;
    let re = 0, im = 0;
    // running sums with a fixed reference: X(n) = sum x[k] e^{-jwk}; phase referred to absolute time
    const c = new Float64Array(n), s = new Float64Array(n);
    for (let k = 0; k < n; k++) { c[k] = Math.cos(w * k); s[k] = Math.sin(w * k); }
    for (let k = 0; k < n; k++) {
      re += x[k] * c[k]; im -= x[k] * s[k];
      if (k >= N) { re -= x[k - N] * c[k - N]; im += x[k - N] * s[k - N]; }
      if (k >= N - 1) {
        const sc = Math.SQRT2 / N; // peak -> RMS: |X| * 2/N / sqrt2
        mag[k] = Math.hypot(re, im) * sc;
        // rotate to a phasor referred to t = 0 (the same reference as the steady-state view)
        ang[k] = Math.atan2(im, re) * 180 / Math.PI;
      }
    }
    return { mag, ang, N };
  },
};

// ------------------------------------------------------------------ UI
const AN = { res: null, hover: null };
const anOpt = () => ({
  sig: $("anSig").value, mode: $("anMode").value, filt: $("anFilt").value,
  win: Number($("anWin").value) * 1e-6, sens: Number($("anSens").value), v: Number($("anV").value),
});
function anDefaults() {
  if (!BASEP) return;
  try {
    const ss = E.steadyState(BASEP); const ae = ss.modes.filter((m) => m.name.startsWith("Aerial")), vA = ae.reduce((a, m) => a + m.v_kms, 0) / ae.length;
    if (!$("anV").dataset.user) $("anV").value = Math.round(vA);
    if (!$("anWin").dataset.user) $("anWin").value = Math.round(Math.max(300, 1.6 * 2 * BASEP.line_length_km / vA * 1e6) / 50) * 50;
  } catch (e) { /* params invalid; leave as is */ }
}
["anV", "anWin"].forEach((id) => $(id).addEventListener("input", () => { $(id).dataset.user = "1"; runAnalysis(); }));
["anSig", "anMode", "anFilt", "anSens", "anRefl"].forEach((id) => $(id).addEventListener("change", runAnalysis));
$("anSim").onclick = () => $("btnPreview").click();
$("anReset").onclick = () => { delete $("anV").dataset.user; delete $("anWin").dataset.user; anDefaults(); runAnalysis(); };

function twSignal(end, o) {
  const d = PV.data[end], fs = PV.fs, f0 = PV.p.frequency_hz;
  const src = o.sig === "V" ? d.V : d.I;
  const m = TW.clarke(src[0], src[1], src[2]);
  let x;
  if (o.mode === "auto") {
    // the aerial component with the larger incremental energy after the fault
    const i0 = Math.round(PV.tf * fs), i1 = Math.min(PV.N - 1, i0 + Math.round(o.win * fs));
    const en = (a) => { let s = 0; for (let i = i0; i <= i1; i++) { const dd = a[i] - (i >= fs / f0 ? a[i - Math.round(fs / f0)] : 0); s += dd * dd; } return s; };
    x = en(m.alpha) >= en(m.beta) ? m.alpha : m.beta;
  } else x = m[o.mode];
  const dx = TW.delta(x, Math.round(fs / f0));
  if (o.filt === "ds") return TW.diffSmooth(dx, Math.max(1, Math.round(5e-6 * fs)));
  const lev = Number(o.filt.slice(3)) || 1;
  return TW.swtDetail(dx, lev);
}

function runAnalysis() {
  if (!$("tab-an").classList.contains("on")) return;
  if (!PV) { $("anInfo").textContent = "Simulate a case in Waveforms first, or press Simulate here."; AN.res = null; drawLattice(); drawDft(); return; }
  const o = anOpt(), p = PV.p, fs = PV.fs, L = p.line_length_km, v = o.v > 0 ? o.v : 280000;
  const i0 = Math.max(0, Math.round(PV.tf * fs) - 2), i1 = Math.min(PV.N - 1, Math.round((PV.tf + o.win) * fs));
  const sensMap = { 1: [8, 0.30], 2: [6, 0.15], 3: [5, 0.08], 4: [4, 0.04] }[o.sens] || [6, 0.15];
  const detOpt = { noiseWin: 2e-3, kNoise: sensMap[0], relThr: sensMap[1], minGap: Math.max(3 / fs, 4e-6) };
  const res = { L, v, fs, tf: PV.tf, d: p.fault_location_km, ends: {} };
  for (const end of ["local", "remote"]) {
    const y = twSignal(end, o), det = TW.detect(y, fs, i0, i1, detOpt);
    res.ends[end] = { y, ...det };
  }
  // locations
  const aL = res.ends.local.arrivals, aR = res.ends.remote.arrivals;
  if (aL.length && aR.length) res.de = TW.doubleEnded(L, v, aL[0].t, aR[0].t);
  // recorded data: no known fault location, so the lattice is drawn at the double-ended estimate
  if (PV.rec && res.de !== undefined) res.d = Math.min(L, Math.max(0, res.de));
  res.lat = TW.lattice(L, res.d, v, PV.tf, PV.tf + o.win);
  const pickRefl = (arr, other) => {
    if (arr.length < 2) return null;
    const a1 = arr[0], cands = arr.slice(1).filter((a) => Math.abs(a.amp) >= 0.1 * Math.abs(a1.amp));
    const a2 = cands[0] || arr[1];
    const se = TW.singleEnded(L, v, a1.t, a2.t);
    const samePol = Math.sign(a2.amp) === Math.sign(a1.amp);
    let pick;
    const mode = $("anRefl").value;
    if (mode === "near") pick = "fault"; else if (mode === "far") pick = "far";
    else if (other !== undefined) pick = Math.abs(se.fault - other) <= Math.abs(se.far - other) ? "fault" : "far";
    else pick = se.fault <= L / 2 ? "fault" : "far";
    return { a1, a2, ...se, samePol, pick };
  };
  res.seL = pickRefl(aL, res.de);
  // remote end: distances are measured from the remote bus, convert to "from local"
  const seR = pickRefl(aR, res.de !== undefined ? L - res.de : undefined);
  if (seR) res.seR = { ...seR, fault: L - seR.fault, far: L - seR.far };
  AN.res = res;
  renderAnResults(); drawLattice(); drawDft();
}

function renderAnResults() {
  const r = AN.res, us = (t) => ((t - r.tf) * 1e6).toFixed(2) + " µs", km = (x) => x.toFixed(3) + " km";
  const err = (x) => { if (PV.rec) return "<span class='muted'>no reference</span>"; const e = x - r.d; return `<span class="${Math.abs(e) <= r.v / r.fs ? "ok" : "bad"}">${e >= 0 ? "+" : "−"}${Math.abs(e).toFixed(3)} km (${(100 * Math.abs(e) / r.L).toFixed(2)} %)</span>`; };
  const resol = (r.v / r.fs / 2).toFixed(3);
  let h = `<div class="loc-grid">`;
  h += `<div class="loc"><div class="k">Double-ended</div>`;
  if (r.de !== undefined) h += `<div class="v">${km(r.de)}</div><div class="s">d = (L + v·(t<sub>L</sub> − t<sub>R</sub>)) / 2<br>t<sub>L</sub> ${us(r.ends.local.arrivals[0].t)}, t<sub>R</sub> ${us(r.ends.remote.arrivals[0].t)}<br>Error ${err(r.de)}</div>`;
  else h += `<div class="v muted">n/a</div><div class="s">Needs a first arrival at both ends.</div>`;
  h += `</div>`;
  for (const [k, nm] of [["seL", "Single-ended, local"], ["seR", "Single-ended, remote"]]) {
    const s = r[k];
    h += `<div class="loc"><div class="k">${nm}</div>`;
    if (!s) { h += `<div class="v muted">n/a</div><div class="s">Needs two arrivals at this end.</div></div>`; continue; }
    const d = s[s.pick];
    h += `<div class="v">${km(d)}</div><div class="s">Δt = ${((s.a2.t - s.a1.t) * 1e6).toFixed(2)} µs. 2nd wave is ${s.samePol ? "the same" : "opposite"} polarity.<br>`;
    h += `Fault reflection: ${km(s.fault)}${s.pick === "fault" ? " ✓" : ""}<br>Far-bus reflection: ${km(s.far)}${s.pick === "far" ? " ✓" : ""}<br>Error ${err(d)}</div></div>`;
  }
  h += `<div class="loc"><div class="k">${PV.rec ? "Lattice drawn at" : "Reference"}</div><div class="v">${km(r.d)}</div><div class="s">${PV.rec ? "Recorded data: the lattice is drawn at the double-ended estimate." : "Simulated fault location."}<br>v = ${Math.round(r.v).toLocaleString()} km/s, L = ${r.L} km<br>Resolution ±${resol} km (½ sample)</div></div>`;
  h += `</div>`;
  // arrivals table
  const rows = [];
  for (const end of ["local", "remote"]) {
    const th = r.lat.arr[end];
    r.ends[end].arrivals.slice(0, 10).forEach((a, i) => {
      const m = th.reduce((b, e) => (Math.abs(e.t - a.t) < Math.abs(b.t - a.t) ? e : b), th[0] || { t: Infinity, paths: [] });
      const ok = m && Math.abs(m.t - a.t) < Math.max(3 / r.fs, 5e-6);
      rows.push(`<tr><td>${end === "local" ? "Local" : "Remote"}</td><td>${i + 1}</td><td>${us(a.t)}</td><td>${a.amp >= 0 ? "+" : "−"}</td><td>${g3(Math.abs(a.amp))}</td><td>${ok ? m.paths.slice().sort((p, q) => p.length - q.length).slice(0, 2).map(pathTxt).join(", ") + (m.paths.length > 2 ? ` <span class="muted">+${m.paths.length - 2} more</span>` : "") : "<span class='muted'>no lattice match</span>"}</td><td>${ok ? ((a.t - m.t) * 1e6).toFixed(2) + " µs" : ""}</td></tr>`);
    });
  }
  h += `<div class="tbl-scroll"><table class="vi an-tbl"><tr><th>End</th><th>#</th><th>Arrival after fault</th><th>Pol.</th><th>|TW|</th><th>Lattice path</th><th>Δ to lattice</th></tr>${rows.join("")}</table></div>`;
  h += `<p class="note">Path codes: F = launched at the fault, L / R = reflected at the local / remote bus, F after a bus = reflected at the fault, f = passed through the fault.
    Single-ended readings are ambiguous: the second wave is either the reflection from the fault or the reflection from the far bus that came back through the fault. Both readings are listed. The tick marks the one chosen by the setting above. Polarity is shown for reference, but with a parallel line in service it does not reliably tell the two apart.</p>`;
  $("anResults").innerHTML = h;
  $("anInfo").textContent = `${PV.rec ? "Recorded: " + PV.rec : E.caseName(Number($("caseSel").value || 0) + 1, PV.p)}, ${fsTxt(r.fs)}. Threshold local ${g3(r.ends.local.thr)}, remote ${g3(r.ends.remote.thr)}.${!PV.rec && PV.p.fault_circuit === "L2" ? " The fault is on L2, so the waves are read on L1, the recorded circuit, where they arrive through the mutual coupling." : ""}`;
}
function pathTxt(p) { return p.replace(/^F/, "F→").replace(/([LRFf])(?=[LRFf])/g, "$1→"); }

// ------------------------------------------------------------------ lattice drawing
function drawLattice() {
  const cv = $("latCv"); if (!cv.clientWidth) return;
  const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const font = "11px " + cssv("--font"); g.font = font;
  const r = AN.res;
  if (!r) { g.fillStyle = cssv("--faint"); g.fillText("No simulation yet.", 20, 30); return; }
  const narrow = W < 640;
  const padT = 34, padB = 16, axW = 56;
  const trW = narrow ? Math.max(70, W * 0.22) : Math.min(260, W * 0.24);
  const gap = 18;
  const xTL = axW, xLat0 = axW + trW + gap, xLat1 = W - trW - gap - 8, xTR = xLat1 + gap;
  const t0 = r.tf - Math.min(40e-6, 0.06 * (anOpt().win)), t1 = r.tf + anOpt().win;
  const Y = (t) => padT + (t - t0) / (t1 - t0) * (H - padT - padB);
  const X = (x) => xLat0 + x / r.L * (xLat1 - xLat0);
  // headers
  g.fillStyle = cssv("--ink2"); g.font = "600 " + font;
  g.textAlign = "center";
  g.fillText(`Local TW (${$("anSig").value === "V" ? "voltage" : "current"})`, xTL + trW / 2, 14);
  g.fillText("Bewley lattice", (xLat0 + xLat1) / 2, 14);
  g.fillText(`Remote TW`, xTR + trW / 2, 14);
  g.font = font; g.fillStyle = cssv("--faint");
  g.fillText("Local bus", X(0), 28); g.fillText("Remote bus", X(r.L), 28); g.fillText(`fault ${Number(r.d.toFixed(2))} km`, X(r.d), 28);
  g.textAlign = "left";
  // time grid
  g.strokeStyle = cssv("--grid"); g.lineWidth = 1;
  for (const tv of niceTicks((t0 - r.tf) * 1e6, (t1 - r.tf) * 1e6, 10)) {
    const y = Math.round(Y(r.tf + tv * 1e-6)) + 0.5;
    g.beginPath(); g.moveTo(xTL, y); g.lineTo(W - 8, y); g.stroke();
    g.fillStyle = cssv("--faint"); const s = String(Number(tv.toPrecision(6))); g.fillText(s, axW - 6 - g.measureText(s).width, y + 4);
  }
  g.save(); g.translate(12, (padT + H) / 2); g.rotate(-Math.PI / 2); g.fillStyle = cssv("--muted"); g.textAlign = "center"; g.fillText("time after fault inception [µs]", 0, 0); g.restore();
  // bus and fault lines
  g.strokeStyle = cssv("--ink2"); g.lineWidth = 3;
  for (const x of [0, r.L]) { g.beginPath(); g.moveTo(X(x), padT); g.lineTo(X(x), H - padB); g.stroke(); }
  g.strokeStyle = cssv("--fault"); g.lineWidth = 1; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X(r.d), padT); g.lineTo(X(r.d), H - padB); g.stroke(); g.setLineDash([]);
  // estimated locations
  const marks = [];
  if (r.de !== undefined) marks.push([r.de, "DE"]);
  if (r.seL) marks.push([r.seL[r.seL.pick], "SE-L"]);
  if (r.seR) marks.push([r.seR[r.seR.pick], "SE-R"]);
  marks.forEach(([x, lab], k) => {
    if (!(x >= -0.05 * r.L && x <= 1.05 * r.L)) return;
    const px = X(x); g.fillStyle = cssv("--accent");
    g.beginPath(); g.moveTo(px, padT - 2); g.lineTo(px - 4, padT - 9); g.lineTo(px + 4, padT - 9); g.closePath(); g.fill();
    g.font = "10px " + cssv("--font"); g.fillText(lab, px + 5, padT - 3 + (k % 2) * 0); g.font = font;
  });
  // lattice rays
  for (const s of r.lat.segs) {
    const a = Math.max(0.18, 1 - 0.22 * s.order);
    g.strokeStyle = s.order === 0 ? cssv("--accent") : cssv("--ink2"); g.globalAlpha = a; g.lineWidth = s.order === 0 ? 1.8 : 1.1;
    g.beginPath(); g.moveTo(X(s.x0), Y(s.t0)); g.lineTo(X(s.x1), Y(s.t1)); g.stroke();
  }
  g.globalAlpha = 1;
  // fault inception marker
  g.fillStyle = cssv("--fault"); g.beginPath(); g.arc(X(r.d), Y(r.tf), 4, 0, 2 * Math.PI); g.fill();
  // theoretical arrival ticks on the bus lines
  g.fillStyle = cssv("--ink2");
  for (const [end, x] of [["local", 0], ["remote", r.L]]) for (const a of r.lat.arr[end]) { const y = Y(a.t); if (y > H - padB) continue; g.fillRect(X(x) - 5, y - 0.75, 10, 1.5); }
  // TW traces (amplitude horizontal, time down)
  const trace = (end, xc, w) => {
    const e = r.ends[end], y = e.y, fs = r.fs;
    const i0 = Math.max(0, Math.floor(t0 * fs)), i1 = Math.min(y.length - 1, Math.ceil(t1 * fs));
    let mx = 1e-12; for (let i = i0; i <= i1; i++) mx = Math.max(mx, Math.abs(y[i]));
    const A = (v) => xc + v / mx * (w / 2 - 4);
    g.strokeStyle = cssv("--line"); g.lineWidth = 1; g.strokeRect(xc - w / 2 + 0.5, padT + 0.5, w - 1, H - padT - padB - 1);
    g.strokeStyle = cssv("--grid"); g.beginPath(); g.moveTo(xc, padT); g.lineTo(xc, H - padB); g.stroke();
    // threshold band
    g.fillStyle = cssv("--accent-soft"); const tw = e.thr / mx * (w / 2 - 4); g.fillRect(xc - tw, padT, 2 * tw, H - padT - padB);
    g.strokeStyle = cssv(end === "local" ? "--pc" : "--pa"); g.lineWidth = 1.2; g.beginPath();
    const n = i1 - i0 + 1, ph = H - padT - padB;
    if (n <= ph * 2) for (let i = i0; i <= i1; i++) { const yy = Y(i / fs), xx = A(y[i]); if (i === i0) g.moveTo(xx, yy); else g.lineTo(xx, yy); }
    else {
      const per = n / ph;
      for (let py = 0; py < ph; py++) {
        const s = i0 + Math.floor(py * per), ee = Math.min(i1, i0 + Math.floor((py + 1) * per));
        let mn = Infinity, mxv = -Infinity; for (let i = s; i <= ee; i++) { if (y[i] < mn) mn = y[i]; if (y[i] > mxv) mxv = y[i]; }
        const yy = padT + py + 0.5; if (py === 0) g.moveTo(A(mn), yy); else g.lineTo(A(mn), yy); g.lineTo(A(mxv), yy);
      }
    }
    g.stroke();
    // detected arrivals and guide lines to the lattice
    e.arrivals.forEach((a, k) => {
      const yy = Y(a.t); if (yy > H - padB) return;
      g.strokeStyle = cssv("--accent"); g.globalAlpha = k === 0 ? 0.9 : 0.5; g.setLineDash([2, 3]); g.lineWidth = 1;
      g.beginPath(); g.moveTo(A(a.amp), yy); g.lineTo(end === "local" ? X(0) : X(r.L), yy); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
      g.fillStyle = cssv("--accent"); g.beginPath(); g.arc(A(a.amp), yy, k === 0 ? 3.5 : 2.5, 0, 2 * Math.PI); g.fill();
      if (k < 6 && !narrow) { g.fillStyle = cssv("--muted"); g.font = "10px " + cssv("--font"); const s = ((a.t - r.tf) * 1e6).toFixed(1); g.fillText(s, end === "local" ? xc + w / 2 - 4 - g.measureText(s).width : xc - w / 2 + 4, yy - 3); g.font = font; }
    });
  };
  trace("local", xTL + trW / 2, trW);
  trace("remote", xTR + trW / 2, trW);
  // hover readout
  if (AN.hover !== null) { const y = AN.hover; g.strokeStyle = cssv("--muted"); g.globalAlpha = 0.6; g.beginPath(); g.moveTo(xTL, y); g.lineTo(W - 8, y); g.stroke(); g.globalAlpha = 1; }
}
(function () {
  const cv = $("latCv");
  cv.addEventListener("pointermove", (ev) => {
    if (!AN.res) return; const rc = cv.getBoundingClientRect(), y = ev.clientY - rc.top;
    const padT = 34, padB = 16, t0 = AN.res.tf - Math.min(40e-6, 0.06 * anOpt().win), t1 = AN.res.tf + anOpt().win;
    const t = t0 + (y - padT) / (rc.height - padT - padB) * (t1 - t0);
    AN.hover = y; drawLattice();
    $("latRead").textContent = `t = ${((t - AN.res.tf) * 1e6).toFixed(2)} µs after fault. One sample = ${(1e6 / AN.res.fs).toFixed(3)} µs = ${(AN.res.v / AN.res.fs).toFixed(3)} km of travel.`;
  });
  cv.addEventListener("pointerleave", () => { AN.hover = null; drawLattice(); });
})();

// ------------------------------------------------------------------ DFT phasor plots
let dftEnd = "local";
$("dftEndSeg").querySelectorAll("button").forEach((b) => b.onclick = () => { dftEnd = b.dataset.e; $("dftEndSeg").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); drawDft(); });
$("dftCyc").addEventListener("change", drawDft);
function drawDft() {
  const cvs = [$("dftCv0"), $("dftCv1"), $("dftCv2")];
  const font = "11px " + cssv("--font");
  let series = null;
  if (PV) {
    const d = PV.data[dftEnd], fs = PV.fs, f0 = PV.p.frequency_hz, cyc = Number($("dftCyc").value);
    const ph = (x) => DFT.sliding(x, fs, f0, cyc);
    series = { V: d.V.map(ph), I: d.I.map(ph), N: [ph(d.IN1), ph(d.INp)] };
  }
  const specs = [
    { title: "Voltage magnitude", unit: "kV", get: () => series.V.map((s, i) => [s.mag, ["--pa", "--pb", "--pc"][i], 1e-3]) },
    { title: "Current magnitude", unit: "kA", get: () => series.I.map((s, i) => [s.mag, ["--pa", "--pb", "--pc"][i], 1e-3]).concat([[series.N[0].mag, "--pn2", 1e-3], [series.N[1].mag, "--pn", 1e-3]]) },
    { title: "Current angle", unit: "°", get: () => series.I.map((s, i) => [s.ang, ["--pa", "--pb", "--pc"][i], 1]) },
  ];
  cvs.forEach((cv, k) => {
    if (!cv.clientWidth) return;
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); g.font = font;
    if (!series) { if (k === 0) { g.fillStyle = cssv("--faint"); g.fillText("No simulation yet.", PAD.l, 40); } return; }
    const spec = specs[k], ss = spec.get(), fs = PV.fs, N = PV.N, T = N / fs;
    const pw = W - PAD.l - PAD.r, ph = H - PAD.t - PAD.b;
    let ymin = Infinity, ymax = -Infinity;
    for (const [a, , u] of ss) for (let i = 0; i < N; i++) { const v = a[i] * u; if (v < ymin) ymin = v; if (v > ymax) ymax = v; }
    if (k === 2) { ymin = -180; ymax = 180; }
    if (!(ymax > ymin)) { ymin -= 1; ymax += 1; }
    if (k !== 2) { ymin = Math.min(0, ymin); ymax *= 1.08; }
    const X = (t) => PAD.l + t / T * pw, Yv = (v) => PAD.t + (1 - (v - ymin) / (ymax - ymin)) * ph;
    g.strokeStyle = cssv("--grid"); g.fillStyle = cssv("--faint"); g.lineWidth = 1;
    for (const tv of niceTicks(0, T * 1e3, Math.max(4, Math.floor(pw / 70)))) { const x = Math.round(X(tv / 1e3)) + 0.5; g.beginPath(); g.moveTo(x, PAD.t); g.lineTo(x, PAD.t + ph); g.stroke(); const s = String(Number(tv.toPrecision(6))); g.fillText(s, x - g.measureText(s).width / 2, H - 5); }
    const yt = k === 2 ? [-180, -90, 0, 90, 180] : niceTicks(ymin, ymax, 5);
    for (const yv of yt) { const y = Math.round(Yv(yv)) + 0.5; g.beginPath(); g.moveTo(PAD.l, y); g.lineTo(PAD.l + pw, y); g.stroke(); const s = String(Number(yv.toPrecision(4))); g.fillText(s, PAD.l - 6 - g.measureText(s).width, y + 4); }
    g.fillStyle = cssv("--ink2"); g.font = "600 " + font; g.fillText(spec.title, PAD.l, 14); g.font = font; g.fillStyle = cssv("--faint");
    const ut = `${spec.unit}  ·  ms`; g.fillText(ut, W - PAD.r - g.measureText(ut).width, 14);
    g.strokeStyle = cssv("--fault"); g.globalAlpha = 0.55; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(X(PV.tf), PAD.t); g.lineTo(X(PV.tf), PAD.t + ph); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    g.save(); g.beginPath(); g.rect(PAD.l, PAD.t, pw, ph); g.clip();
    for (const [a, c, u] of ss) {
      g.strokeStyle = cssv(c); g.lineWidth = 1.3; g.beginPath();
      const per = N / pw; let started = false, lastAng = null;
      for (let px = 0; px < pw; px++) {
        const i = Math.min(N - 1, Math.floor(px * per)), v = a[i];
        if (!isFinite(v)) { started = false; continue; }
        const x = PAD.l + px + 0.5, y = Yv(v * u);
        if (k === 2 && lastAng !== null && Math.abs(v - lastAng) > 180) started = false; // angle wrap
        if (!started) { g.moveTo(x, y); started = true; } else g.lineTo(x, y);
        lastAng = v;
      }
      g.stroke();
    }
    g.restore(); g.strokeStyle = cssv("--line"); g.strokeRect(PAD.l + 0.5, PAD.t + 0.5, pw - 1, ph - 1);
  });
  if (PV) {
    const cyc = Number($("dftCyc").value), n = Math.round(cyc * PV.fs / PV.p.frequency_hz);
    $("dftInfo").textContent = `${cyc === 1 ? "Full-cycle" : "Half-cycle"} DFT, ${n.toLocaleString()} samples per window. Magnitudes are RMS. Angles are referred to t = 0 of the record. The estimate settles ${(1e3 * cyc / PV.p.frequency_hz).toFixed(0)} ms after the fault.`;
  }
}
window.addEventListener("resize", () => { if ($("tab-an").classList.contains("on")) { drawLattice(); drawDft(); } });
