#!/usr/bin/env python3
"""
plas_cli.py - command-line version of Parallel Line Analysis Studio.

It runs the app's own engine (engine.js) inside V8 through the `mini-racer` package, so every feature of the
app is available and the COMTRADE files are identical to the ones the app writes: fault cases, breakers and
auto-reclose, series compensation, arcing and high-impedance faults, instrument transformers, tower geometry,
the frequency-dependent line, the channel picker and Monte Carlo sweeps.

The independent NumPy/Numba engine in dcline_comtrade.py is kept as the reference that validate.py checks the
constant-parameter model against.

Usage
-----
  pip install mini-racer
  python plas_cli.py --out out_default                       # one default case
  python plas_cli.py --config settings.json --jobs 4         # a settings.json saved by the app
  python plas_cli.py --sweep fault_type=AG,BC,ABC --sweep inception_angle_deg=0,90 --set line_input=geometry_transposed \\
                     --set line_model=fd --out out_fd
  python plas_cli.py --sweep fault_resistance=0,100 --sweep fault_location_km=5,95 --sweep-mode montecarlo \\
                     --mc-cases 200 --mc-seed 7 --out out_mc
  python plas_cli.py --list-params
"""
from __future__ import annotations

import argparse
import base64
import csv
import io
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))

# V8 in mini-racer has no TextEncoder or btoa: small polyfills, then results come back as base64 text
PRELUDE = r"""
var module = { exports: {} }; var exports = module.exports; var self = undefined;
if (typeof TextEncoder === "undefined") {
  globalThis.TextEncoder = class { encode(s) { s = String(s); const out = []; for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i);
    if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length) { const d = s.charCodeAt(i + 1); if (d >= 0xdc00 && d < 0xe000) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; } }
    if (c < 0x80) out.push(c); else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  } return new Uint8Array(out); } };
}
function __b64(u8) {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; const parts = []; let s = "";
  for (let i = 0; i < u8.length; i += 3) {
    const a = u8[i], b = i + 1 < u8.length ? u8[i + 1] : 0, c = i + 2 < u8.length ? u8[i + 2] : 0;
    s += A[a >> 2] + A[((a & 3) << 4) | (b >> 4)] + (i + 1 < u8.length ? A[((b & 15) << 2) | (c >> 6)] : "=") + (i + 2 < u8.length ? A[c & 63] : "=");
    if (s.length > 65536) { parts.push(s); s = ""; }
  }
  parts.push(s); return parts.join("");
}
function __export(idx, ov) {
  const ex = DCLineEngine.exportCase(idx, ov);
  return JSON.stringify({ name: ex.name, p: ex.p, events: ex.r.events,
    files: ex.files.map((f) => ({ base: f.base, parts: f.parts.map((pt) => ({ ext: pt.ext, b64: __b64(pt.data) })) })) });
}
"""


def find_engine(path=None):
    for c in ([path] if path else []) + [os.path.join(HERE, "engine.js"), os.path.join(HERE, "src", "engine.js"), os.path.join(HERE, "..", "src", "engine.js")]:
        if c and os.path.isfile(c):
            return os.path.abspath(c)
    sys.exit("engine.js not found: put it next to plas_cli.py or pass --engine")


class Engine:
    def __init__(self, path):
        try:
            from py_mini_racer import MiniRacer
        except ImportError:
            sys.exit("This tool needs the mini-racer package: pip install mini-racer")
        self.ctx = MiniRacer()
        self.ctx.eval(PRELUDE)
        with open(path, encoding="utf-8") as f:
            self.ctx.eval(f.read())
        self.version = self.ctx.eval("DCLineEngine.ENGINE_VERSION")

    def call(self, expr):
        return json.loads(self.ctx.eval(f"JSON.stringify({expr})"))

    def defaults(self):
        return self.call("DCLineEngine.DEFAULTS")

    def resolve(self, ov):
        return self.call(f"DCLineEngine.resolveParams({json.dumps(ov)})")

    def cases(self, base, sweep, mode, n, seed):
        return self.call(f"DCLineEngine.buildCases({json.dumps(base)}, {json.dumps(sweep)}, {json.dumps(mode)}, {{n: {n}, seed: {seed}}})")

    def case_name(self, idx, ov):
        return self.ctx.eval(f"DCLineEngine.caseName({idx}, DCLineEngine.resolveParams({json.dumps(ov)}))")

    def export(self, idx, ov):
        return json.loads(self.ctx.eval(f"__export({idx}, {json.dumps(ov)})", timeout=None))


_ENG = None


def _init_worker(path):
    global _ENG
    _ENG = Engine(path)


def _run(args):
    idx, ov, outdir, keys = args
    try:
        r = _ENG.export(idx, ov)
        for f in r["files"]:
            for pt in f["parts"]:
                with open(os.path.join(outdir, f"{f['base']}.{pt['ext']}"), "wb") as fh:
                    fh.write(base64.b64decode(pt["b64"]))
        p = r["p"]
        row = {"case": r["name"], "files": ";".join(f["base"] for f in r["files"]), "fault_type": p["fault_type"],
               "inception_angle_deg": p["inception_angle_deg"], "scenario": p["scenario"], "fault_resistance": p["fault_resistance"],
               "local_mva": p["local_mva"], "remote_mva": p["remote_mva"], "fault_location_km": p["fault_location_km"],
               "sampling_rate_hz": p["sampling_rate_hz"], "in_channel": p["in_channel"], "error": ""}
        for k in keys:
            row.setdefault(k, ov.get(k))
        return row
    except Exception as e:  # keep the sweep going
        return {"case": f"C{idx:05d}", "error": str(e)}


def _parse_value(s):
    s = s.strip()
    try:
        return int(s)
    except ValueError:
        try:
            return float(s)
        except ValueError:
            return s


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--config", help="settings.json from the app: {'base': {...}, 'sweep': {...}, 'sweep_mode': ...}")
    ap.add_argument("--set", action="append", default=[], metavar="KEY=VALUE", help="override a base parameter (repeatable)")
    ap.add_argument("--sweep", action="append", default=[], metavar="KEY=V1,V2,..", help="sweep a parameter over a list (repeatable)")
    ap.add_argument("--sweep-mode", choices=["product", "oat", "montecarlo"], default=None)
    ap.add_argument("--mc-cases", type=int, default=None, help="Monte Carlo: number of cases (default 100)")
    ap.add_argument("--mc-seed", type=int, default=None, help="Monte Carlo: random seed (default 1)")
    ap.add_argument("--out", default="comtrade_out", help="output folder")
    ap.add_argument("--jobs", type=int, default=1, help="parallel worker processes")
    ap.add_argument("--engine", help="path to engine.js (default: next to this script, or ../src/engine.js)")
    ap.add_argument("--dry-run", action="store_true", help="list the cases only")
    ap.add_argument("--list-params", action="store_true")
    a = ap.parse_args(argv)

    path = find_engine(a.engine)
    eng = Engine(path)
    if a.list_params:
        print(f"Parallel Line Analysis Studio engine {eng.version} ({path})\nParameters (defaults):")
        for k, v in eng.defaults().items():
            print(f"  {k:24s} {v!r}")
        return 0

    base, sweep, mode, n, seed = {}, {}, "product", 100, 1
    if a.config:
        with open(a.config, encoding="utf-8") as f:
            cfg = json.load(f)
        base.update(cfg.get("base", {}))
        sweep.update(cfg.get("sweep", {}))
        mode = cfg.get("sweep_mode", mode)
        n, seed = cfg.get("mc_cases", n), cfg.get("mc_seed", seed)
    for s in a.set:
        k, v = s.split("=", 1)
        base[k.strip()] = _parse_value(v)
    for s in a.sweep:
        k, v = s.split("=", 1)
        sweep[k.strip()] = [_parse_value(x) for x in v.split(",")]
    mode = a.sweep_mode or mode
    n = a.mc_cases or n
    seed = a.mc_seed if a.mc_seed is not None else seed
    try:
        cases = eng.cases(base, sweep, mode, n, seed)
        for c in cases:
            eng.resolve(c)
    except Exception as e:
        sys.exit(f"Invalid settings: {e}")
    print(f"engine {eng.version}: {len(cases)} case(s)", flush=True)
    if a.dry_run:
        for i, c in enumerate(cases, 1):
            print(eng.case_name(i, c))
        return 0
    os.makedirs(a.out, exist_ok=True)
    keys = list(sweep.keys())
    jobs = [(i, c, a.out, keys) for i, c in enumerate(cases, 1)]
    rows, t0 = [], time.time()
    if a.jobs > 1 and len(jobs) > 1:
        import multiprocessing as mp
        with mp.get_context("spawn").Pool(a.jobs, initializer=_init_worker, initargs=(path,)) as pool:
            for i, row in enumerate(pool.imap(_run, jobs), 1):
                rows.append(row)
                print(f"[{i}/{len(jobs)}] {row.get('case')} {row.get('error', '')}", flush=True)
    else:
        global _ENG
        _ENG = eng
        for i, j in enumerate(jobs, 1):
            row = _run(j)
            rows.append(row)
            print(f"[{i}/{len(jobs)}] {row.get('case')} {row.get('error', '')}", flush=True)
    cols = []
    for r in rows:
        for k in r:
            if k not in cols:
                cols.append(k)
    with open(os.path.join(a.out, "index.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        w.writerows(rows)
    with open(os.path.join(a.out, "settings.json"), "w", encoding="utf-8") as f:
        s = {"app": "Parallel Line Analysis Studio", "engine_version": eng.version, "base": base, "sweep": sweep, "sweep_mode": mode}
        if mode == "montecarlo":
            s.update(mc_cases=n, mc_seed=seed)
        json.dump(s, f, indent=2)
    bad = sum(1 for r in rows if r.get("error"))
    print(f"done: {len(rows) - bad} ok, {bad} failed, {time.time() - t0:.1f} s -> {os.path.abspath(a.out)}", flush=True)
    return 1 if bad else 0


if __name__ == "__main__":
    code = main()
    sys.stdout.flush()
    os._exit(code)   # V8 threads can keep the interpreter alive on exit
