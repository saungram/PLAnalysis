// ------------------------------------------------------------------ COMTRADE reader (1991 / 1999 / 2013; ASCII, BINARY, BINARY32, FLOAT32; .cfg+.dat or .cff)
const CTR = (() => {
  const dec = (u8) => new TextDecoder("latin1").decode(u8);
  const lines = (txt) => txt.replace(/\r/g, "").split("\n");
  // "dd/mm/yyyy,hh:mm:ss.ffffff" (1999/2013) or "mm/dd/yy,..." (1991) -> { base: ms of the minute, sec: seconds }
  function parseStamp(s, rev) {
    const m = String(s || "").trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s*,\s*(\d{1,2}):(\d{1,2}):(\d{1,2}(?:\.\d*)?)/);
    if (!m) return null;
    let d = +m[1], mo = +m[2], y = +m[3];
    if (rev === 1991) { const t = d; d = mo; mo = t; }
    if (y < 100) y += y < 70 ? 2000 : 1900;
    return { base: Date.UTC(y, mo - 1, d, +m[4], +m[5]), sec: parseFloat(m[6]) };
  }
  const diffS = (a, b) => (a && b ? (a.base - b.base) / 1000 + (a.sec - b.sec) : 0);
  const UNIT = (u) => {
    const s = String(u || "").trim();
    const m = s.match(/^(k|M|m|µ|u)?(V|A)$/i);
    if (!m) return { kind: "", mult: 1, unit: s };
    const pre = { k: 1e3, K: 1e3, M: 1e6, m: 1e-3, "µ": 1e-6, u: 1e-6 }[m[1] || ""] || 1;
    return { kind: m[2].toUpperCase(), mult: pre, unit: m[2].toUpperCase() };
  };

  function parseCfg(txt) {
    const L = lines(txt).filter((l, i, a) => i < a.length - 1 || l.trim() !== "");
    let k = 0;
    const next = () => (L[k++] || "").split(",").map((x) => x.trim());
    const h = next(); const rev = Number(h[2]) || 1991;
    const t = next(); const nTot = parseInt(t[0], 10), nA = parseInt(t[1], 10), nD = parseInt(t[2], 10);
    if (!(nTot >= 0 && nA >= 0)) throw new Error("not a COMTRADE configuration file");
    const ana = [];
    for (let i = 0; i < nA; i++) {
      const f = next();
      ana.push({ n: +f[0], id: f[1] || `A${i + 1}`, ph: f[2] || "", ccbm: f[3] || "", uu: f[4] || "", a: parseFloat(f[5]) || 1, b: parseFloat(f[6]) || 0,
        skew: parseFloat(f[7]) || 0, min: parseFloat(f[8]), max: parseFloat(f[9]), pri: parseFloat(f[10]) || 1, sec: parseFloat(f[11]) || 1, ps: (f[12] || "P").toUpperCase() });
    }
    const dig = []; for (let i = 0; i < nD; i++) { const f = next(); dig.push({ id: f[1] || `D${i + 1}` }); }
    const lf = parseFloat(next()[0]) || 50;
    const nr = parseInt(next()[0], 10) || 0;
    const rates = []; for (let i = 0; i < nr; i++) { const f = next(); rates.push({ samp: parseFloat(f[0]), end: parseInt(f[1], 10) }); }
    const start = parseStamp(L[k++], rev), trig = parseStamp(L[k++], rev);
    const ft = (L[k++] || "ASCII").trim().toUpperCase();
    const tm = parseFloat((L[k++] || "1").split(",")[0]) || 1;
    return { station: h[0] || "", dev: h[1] || "", rev, nA, nD, ana, dig, lf, rates, start, trig, ft, timemult: tm };
  }

  function parseDat(cfg, u8) {
    const nA = cfg.nA, nD = cfg.nD;
    const N0 = cfg.rates.length ? cfg.rates[cfg.rates.length - 1].end : 0;
    const raw = [], ts = [];
    if (cfg.ft === "ASCII") {
      const L = lines(dec(u8));
      for (const l of L) {
        if (!l.trim()) continue;
        const f = l.split(",");
        if (f.length < 2 + nA) continue;
        ts.push(parseFloat(f[1]));
        const r = new Float64Array(nA);
        for (let c = 0; c < nA; c++) { const s = f[2 + c].trim(); r[c] = s === "" || s === "99999" ? NaN : parseFloat(s); }
        raw.push(r);
      }
    } else {
      const vb = cfg.ft === "BINARY" ? 2 : 4, rec = 8 + vb * nA + 2 * Math.ceil(nD / 16);
      if (!["BINARY", "BINARY32", "FLOAT32"].includes(cfg.ft)) throw new Error("unknown data file type " + cfg.ft);
      const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), N = Math.floor(u8.byteLength / rec);
      for (let n = 0; n < N; n++) {
        let o = n * rec; ts.push(dv.getUint32(o + 4, true)); o += 8;
        const r = new Float64Array(nA);
        for (let c = 0; c < nA; c++, o += vb) {
          if (cfg.ft === "BINARY") { const x = dv.getInt16(o, true); r[c] = x === -32768 ? NaN : x; }
          else if (cfg.ft === "BINARY32") { const x = dv.getInt32(o, true); r[c] = x === -2147483648 ? NaN : x; }
          else r[c] = dv.getFloat32(o, true);
        }
        raw.push(r);
      }
    }
    const N = N0 > 0 ? Math.min(N0, raw.length) : raw.length;
    if (!N) throw new Error("the data file holds no samples");
    // time axis: sample rates when given, else time stamps
    const t = new Float64Array(N);
    let fs = 0;
    if (cfg.rates.length && cfg.rates[0].samp > 0) {
      let n0 = 0, t0 = 0;
      for (const r of cfg.rates) { const e = Math.min(N, r.end); for (let n = n0; n < e; n++) t[n] = t0 + (n - n0) / r.samp; if (e > n0) t0 = t[e - 1] + 1 / r.samp; n0 = e; }
      for (let n = n0; n < N; n++) t[n] = t[n - 1] + 1 / cfg.rates[cfg.rates.length - 1].samp;
      fs = cfg.rates[0].samp;
    } else {
      for (let n = 0; n < N; n++) t[n] = (ts[n] - ts[0]) * cfg.timemult * 1e-6;
      fs = N > 1 ? (N - 1) / (t[N - 1] - t[0]) : 1;
    }
    const uniform = cfg.rates.length <= 1;
    const chans = cfg.ana.map((a, c) => {
      const U = UNIT(a.uu), toPri = a.ps === "S" ? a.pri / a.sec : 1, k = U.mult * toPri;
      const d = new Float64Array(N);
      for (let n = 0; n < N; n++) { const x = raw[n][c]; d[n] = Number.isFinite(x) ? (a.a * x + a.b) * k : 0; }
      return { id: a.id, ph: a.ph, kind: U.kind, unit: U.unit || a.uu, data: d };
    });
    return { N, fs, t, uniform, chans };
  }

  function splitCff(u8) {
    // sections start with "--- file type: XXX ---"; a binary DAT section gives its length in bytes
    const txt = dec(u8);
    const re = /^---\s*file type:\s*([A-Z]+)(?:\s+([A-Z0-9]+))?(?:\s*:\s*(\d+))?\s*---\s*$/gim;
    const marks = []; let m;
    while ((m = re.exec(txt))) marks.push({ type: m[1].toUpperCase(), sub: (m[2] || "").toUpperCase(), len: m[3] ? parseInt(m[3], 10) : null, at: m.index, body: re.lastIndex + (txt[re.lastIndex] === "\r" ? 2 : 1) });
    const out = {};
    marks.forEach((mk, i) => {
      if (mk.type === "DAT" && mk.sub !== "ASCII" && mk.len !== null) { out.dat = u8.subarray(mk.body, mk.body + mk.len); out.datType = mk.sub; }
      else { const end = i + 1 < marks.length ? marks[i + 1].at : txt.length; const s = txt.slice(mk.body, end); if (mk.type === "DAT") out.dat = u8.subarray(mk.body, end); else out[mk.type.toLowerCase()] = s; }
    });
    if (!out.cfg || !out.dat) throw new Error("not a COMTRADE .cff file");
    return out;
  }

  // phase of a channel: from its phase field, else from the end of its name
  function phaseOf(c) {
    const s = (c.ph || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const map = { A: 0, B: 1, C: 2, R: 0, S: 1, T: 2, L1: 0, L2: 1, L3: 2, "1": 0, "2": 1, "3": 2, Y: 1 };
    if (s in map) return map[s];
    const m = c.id.toUpperCase().match(/(?:^|[^A-Z])([ABC]|L[123])P?$|([ABC])$/);
    const k = m && (m[1] || m[2]);
    return k in map ? map[k] : -1;
  }
  // pick the 3 voltages, 3 currents and residuals that the plots and the TW analysis use
  function mapChannels(chans) {
    const V = [-1, -1, -1], I = [-1, -1, -1];
    let IN = -1, INp = -1;
    const exact = (re) => chans.findIndex((c) => re.test(c.id.trim()));
    ["A", "B", "C"].forEach((p, i) => {
      V[i] = exact(new RegExp(`^(V|U)${p}(N)?$`, "i"));
      I[i] = exact(new RegExp(`^I${p}$`, "i"));
    });
    chans.forEach((c, j) => {
      const ph = phaseOf(c), par = /^I[ABC]p$|par|_p$/i.test(c.id.trim());
      if (c.kind === "V" && ph >= 0 && V[ph] < 0) V[ph] = j;
      if (c.kind === "A" && ph >= 0 && I[ph] < 0 && !par) I[ph] = j;
      if (c.kind === "A" && /^(IN|I0|3I0|IR|IE)$/i.test(c.id.trim()) && IN < 0) IN = j;
      if (c.kind === "A" && /^INp$|^IN_?P|^I0P|^IN2$/i.test(c.id.trim()) && INp < 0) INp = j;
    });
    return { V, I, IN, INp };
  }

  async function readFiles(fileList) {
    const files = [...fileList];
    const byBase = new Map();
    for (const f of files) {
      const m = f.name.match(/^(.*)\.(cfg|dat|cff|hdr|inf)$/i);
      if (!m) continue;
      const base = m[1], ext = m[2].toLowerCase();
      if (!byBase.has(base)) byBase.set(base, {});
      byBase.get(base)[ext] = f;
    }
    const recs = [], errors = [];
    for (const [base, g] of byBase) {
      try {
        let cfgTxt, datU8, hdr = "";
        if (g.cff) {
          const parts = splitCff(new Uint8Array(await g.cff.arrayBuffer()));
          cfgTxt = parts.cfg; datU8 = parts.dat; hdr = parts.hdr || "";
        } else if (g.cfg && g.dat) {
          cfgTxt = dec(new Uint8Array(await g.cfg.arrayBuffer())); datU8 = new Uint8Array(await g.dat.arrayBuffer());
          if (g.hdr) hdr = dec(new Uint8Array(await g.hdr.arrayBuffer()));
        } else { errors.push(`${base}: needs both the .cfg and the .dat file, or one .cff file`); continue; }
        const cfg = parseCfg(cfgTxt), dat = parseDat(cfg, datU8);
        const trig = Math.max(0, Math.min(dat.t[dat.N - 1], diffS(cfg.trig, cfg.start)));
        recs.push({ name: base, station: cfg.station, dev: cfg.dev, rev: cfg.rev, ft: cfg.ft, lf: cfg.lf, start: cfg.start, trigStamp: cfg.trig,
          trig, ...dat, map: mapChannels(dat.chans), hdr });
      } catch (e) { errors.push(`${base}: ${e.message || e}`); }
    }
    if (!byBase.size) errors.push("No COMTRADE files found. Choose a .cff file, or a .cfg and its .dat file.");
    return { recs, errors };
  }
  // value of a record channel at time t (s on the record's own axis), linear interpolation
  function sampleAt(rec, a, t) {
    if (rec.uniform) { const x = (t - rec.t[0]) * rec.fs, i = Math.floor(x); if (i < 0 || i >= rec.N - 1) return i === rec.N - 1 ? a[i] : NaN; return a[i] + (a[i + 1] - a[i]) * (x - i); }
    let lo = 0, hi = rec.N - 1; if (t < rec.t[0] || t > rec.t[hi]) return NaN;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (rec.t[m] <= t) lo = m; else hi = m; }
    const f = (t - rec.t[lo]) / (rec.t[hi] - rec.t[lo] || 1); return a[lo] + (a[hi] - a[lo]) * f;
  }
  return { parseCfg, parseDat, splitCff, readFiles, mapChannels, sampleAt, diffS };
})();
if (typeof module !== "undefined") module.exports = CTR;
