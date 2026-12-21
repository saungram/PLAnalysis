
// ------------------------------------------------------------------ recorded COMTRADE: overlay and stand-alone view
// sample index range of a record that covers [t0, t1] on its own time axis
function recIdx(rec, t0, t1) {
  const t = rec.t, N = rec.N;
  const find = (x) => { if (rec.uniform) return Math.round((x - t[0]) * rec.fs); let lo = 0, hi = N - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t[m] <= x) lo = m; else hi = m; } return lo; };
  return [Math.max(0, find(t0) - 1), Math.min(N - 1, find(t1) + 1)];
}
// overlay series for one plot: [{ rec, a, col, off }] where off maps record time to simulation time
function recOverlay(end, k) {
  if (!PV || PV.rec) return [];
  const out = [];
  for (const rec of RECS) {
    if (!rec.show || rec.end !== end) continue;
    const off = PV.tf - rec.trig + (rec.shift || 0) / 1e3, m = rec.map, ch = (j) => (j >= 0 ? rec.chans[j].data : null);
    const add = (j, col) => { const a = ch(j); if (a) out.push({ rec, a, col, off }); };
    if (k === 0) m.V.forEach((j, i) => add(j, ["--pa", "--pb", "--pc"][i]));
    else if (k === 1) m.I.forEach((j, i) => add(j, ["--pa", "--pb", "--pc"][i]));
    else { add(m.IN, "--pn2"); add(m.INp, "--pn"); }
  }
  return out;
}
function recLabel(r) { return `${r.name}`; }
function renderRecList() {
  const el = $("recList");
  el.innerHTML = RECS.map((r, i) => {
    const m = r.map, nV = m.V.filter((j) => j >= 0).length, nI = m.I.filter((j) => j >= 0).length;
    const miss = nV < 3 || nI < 3 ? ` <span class="warn">only ${nV} V and ${nI} I phases found</span>` : "";
    return `<div class="rec" data-i="${i}">
      <label class="chk"><input type="checkbox" data-a="show" ${r.show ? "checked" : ""}></label>
      <div class="rn"><b title="${r.name}">${recLabel(r)}</b><span class="muted small">${r.station ? r.station + " · " : ""}${r.rev} ${r.ft.toLowerCase()} · ${fsTxt(r.fs)} · ${(r.N / r.fs * 1e3).toFixed(0)} ms · ${r.chans.length} analog · trigger ${(r.trig * 1e3).toFixed(2)} ms${miss}</span></div>
      <span class="in endsel"><select data-a="end" aria-label="Line end"><option value="local" ${r.end === "local" ? "selected" : ""}>Local end</option><option value="remote" ${r.end === "remote" ? "selected" : ""}>Remote end</option></select></span>
      <label class="small muted shift">Shift <span class="in"><input type="number" step="0.001" data-a="shift" value="${r.shift || 0}"><em>ms</em></span></label>
      <button class="ghost" data-a="del" aria-label="Remove">✕</button></div>`;
  }).join("");
  $("btnRecOnly").style.display = RECS.length ? "" : "none";
  $("recHint").style.display = RECS.length ? "none" : "";
  el.querySelectorAll(".rec").forEach((row) => {
    const r = RECS[Number(row.dataset.i)];
    row.querySelectorAll("[data-a]").forEach((c) => {
      const a = c.dataset.a;
      if (a === "del") c.onclick = () => { RECS.splice(RECS.indexOf(r), 1); renderRecList(); if (PV && PV.rec) recView(); else draw(); };
      else c.addEventListener(a === "shift" ? "input" : "change", () => {
        if (a === "show") r.show = c.checked; else if (a === "end") r.end = c.value; else r.shift = Number(c.value) || 0;
        if (PV && PV.rec) recView(); else draw();
      });
    });
  });
}
$("btnOpenRec").onclick = () => $("recFile").click();
$("recFile").onchange = async (ev) => {
  const { recs, errors } = await CTR.readFiles(ev.target.files);
  ev.target.value = "";
  for (const r of recs) {
    // guess the end from the name (_L / _R, local / remote), else fill local first
    const nm = r.name.toLowerCase() + " " + (r.dev || "").toLowerCase();
    r.end = /(_r$|remote)/.test(nm) ? "remote" : /(_l$|local)/.test(nm) ? "local" : RECS.some((x) => x.end === "local") ? "remote" : "local";
    r.show = true; r.shift = 0; RECS.push(r);
  }
  $("recErr").textContent = errors.join(" "); $("recErr").style.display = errors.length ? "" : "none";
  renderRecList();
  if (recs.length) { if (!PV || PV.rec) recView(); else draw(); }
};
// show the records on their own: a pseudo-simulation, so that zoom, readout and the TW and DFT analysis work on them
function recView() {
  const shown = RECS.filter((r) => r.show);
  if (!shown.length) { if (PV && PV.rec) { PV = null; view = null; $("prevInfo").textContent = ""; $("evList").innerHTML = ""; draw(); } return; }
  const base = shown.find((r) => r.end === "local") || shown[0];
  const fs = base.fs, N = base.N, p = Object.assign({}, BASEP || E.resolveParams({}), { frequency_hz: base.lf || (BASEP && BASEP.frequency_hz) || 50 });
  const zero = () => new Float64Array(N);
  const data = {};
  for (const end of ["local", "remote"]) {
    const r = shown.find((x) => x.end === end);
    const d = { V: [zero(), zero(), zero()], I: [zero(), zero(), zero()], INp: zero(), IN1: zero(), ext: [] };
    if (r) {
      // align on absolute time stamps (both ends share a time reference), then the manual shift
      const dt0 = (r === base ? 0 : CTR.diffS(base.start, r.start)) + base.t[0] - ((r.shift || 0) - (base.shift || 0)) / 1e3;
      const same = r === base || (r.uniform && base.uniform && Math.abs(r.fs - fs) < 1e-9 * fs && Math.abs(dt0 * fs - Math.round(dt0 * fs)) < 1e-6);
      const take = (j, dst) => {
        if (j < 0) return; const a = r.chans[j].data;
        if (same) { const o = Math.round(dt0 * fs); for (let n = 0; n < N; n++) { const q = n + o; dst[n] = q >= 0 && q < r.N ? a[q] : 0; } }
        else for (let n = 0; n < N; n++) { const v = CTR.sampleAt(r, a, n / fs + dt0); dst[n] = Number.isFinite(v) ? v : 0; }
      };
      r.map.V.forEach((j, i) => take(j, d.V[i])); r.map.I.forEach((j, i) => take(j, d.I[i]));
      if (r.map.IN >= 0) take(r.map.IN, d.IN1); else for (let n = 0; n < N; n++) d.IN1[n] = d.I[0][n] + d.I[1][n] + d.I[2][n];
      take(r.map.INp, d.INp);
    }
    data[end] = d;
  }
  const tf = Math.max(0, Math.min(N / fs, base.trig - base.t[0]));
  PV = { rec: shown.map(recLabel).join(" + "), fs, N, tf, data, events: [], evg: [], p, secs: 0, msamples: 1 };
  if (!view || view.N !== N) view = { N, t0: 0, t1: N / fs };
  $("prevInfo").textContent = `Recorded data, ${N.toLocaleString()} samples at ${fsTxt(fs)}. The trigger is taken as the fault instant.`;
  $("staleNote").style.display = "none"; $("evList").innerHTML = "";
  $("btnRecOnly").textContent = "Back to simulation";
  draw(); if (typeof runAnalysis === "function") runAnalysis();
}
$("btnRecOnly").onclick = () => {
  if (PV && PV.rec) { PV = null; view = null; $("btnRecOnly").textContent = "View recorded only"; $("prevInfo").textContent = ""; $("btnPreview").click(); }
  else recView();
};
renderRecList();
