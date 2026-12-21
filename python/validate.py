#!/usr/bin/env python3
"""Validation checks for dcline_comtrade.py.

1. Prefault: EMT waveform vs. exact steady-state phasor (initialisation check).
2. Post-fault steady state: fundamental (last cycle DFT) of EMT vs. 50 Hz
   phasor short-circuit solution of the faulted network, several fault types,
   resistances and scenarios.
3. Lumped-loss line model vs. exact distributed (hyperbolic) line at 50 Hz.
4. Travelling-wave arrival times at 2 MHz vs. d / v (aerial and ground modes).
5. Long-run numerical stability (1 s) and COMTRADE read-back.
"""
import math
import os
import sys
import tempfile

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dcline_comtrade as dc  # noqa: E402

ok_all = True


def check(name, cond, info=""):
    global ok_all
    ok_all &= bool(cond)
    print(f"[{'PASS' if cond else 'FAIL'}] {name} {info}")


def dft_last_cycle(x, fs, f0):
    n = int(round(fs / f0))
    seg = x[-n:]
    k = np.arange(len(x) - n, len(x))
    e = np.exp(-1j * 2 * np.pi * f0 * k / fs)
    if seg.ndim == 2:
        e = e[:, None]
    return np.sqrt(2) / n * np.sum(seg * e, axis=0)


def expected_currents(r, V):
    net = r["net"]
    s0 = net.sections[0]
    T = net.T
    Vk = T.T @ net.node_v(V, s0.k_nodes)
    Vm = T.T @ net.node_v(V, s0.m_nodes)
    return T @ (s0._y11 * Vk + s0._y12 * Vm)


# 1 & 2 --------------------------------------------------------------------
cases = [
    dict(),
    dict(fault_type="BC", fault_resistance=5),
    dict(fault_type="ABCG", inception_angle_deg=90),
    dict(fault_type="CAG", fault_resistance=20, scenario="parallel_out_grounded"),
    dict(fault_type="AG", fault_resistance=50, scenario="parallel_out_open", source_mva=1000),
    dict(fault_type="AG", fault_location_km=10, source_mva=20000),
    dict(fault_type="AB", fault_location_km=0),
    dict(fault_type="BG", fault_location_km=100, scenario="parallel_out_grounded"),
]
for ov in cases:
    p = dc.resolve_params({**ov, "duration_ms": 1000, "prefault_pct": 6})
    r = dc.simulate(p)
    fs, f0 = r["fs"], p["frequency_hz"]
    net = r["net"]
    # prefault
    nf = r["n_fault"]
    t = r["t"][:nf]
    Vp = net.node_v(r["phasor_pre"], net.idx["LB"])
    vexp = (np.sqrt(2) * Vp[None, :] * np.exp(1j * 2 * np.pi * f0 * t)[:, None]).real
    err_pre = np.max(np.abs(r["V_local"][:nf] - vexp)) / np.max(np.abs(vexp))
    Iexp = expected_currents(r, r["phasor_pre"])[0:3]
    iexp = (np.sqrt(2) * Iexp[None, :] * np.exp(1j * 2 * np.pi * f0 * t)[:, None]).real
    err_pre_i = np.max(np.abs(r["I1_local"][:nf] - iexp)) / np.max(np.abs(iexp))
    # postfault (last cycle, after 940 ms of fault)
    Vf = r["phasor_post"]
    Vl_exp = net.node_v(Vf, net.idx["LB"])
    I_exp = expected_currents(r, Vf)
    Vl_emt = dft_last_cycle(r["V_local"], fs, f0)
    I1_emt = dft_last_cycle(r["I1_local"], fs, f0)
    IN2_emt = dft_last_cycle(r["I2_local"].sum(1)[:, None], fs, f0)[0]
    ev = np.max(np.abs(Vl_emt - Vl_exp)) / np.max(np.abs(Vl_exp))
    ei = np.max(np.abs(I1_emt - I_exp[0:3])) / np.max(np.abs(I_exp[0:3]))
    in2 = I_exp[3:6].sum()
    ein = abs(IN2_emt - in2) / max(np.max(np.abs(I_exp[0:3])), 1)
    # stability: last 100 ms peak vs. the one before
    n100 = int(0.1 * fs)
    grow = np.max(np.abs(r["I1_local"][-n100:])) / np.max(np.abs(r["I1_local"][-2 * n100:-n100]))
    tag = ", ".join(f"{k}={v}" for k, v in ov.items()) or "defaults"
    check(f"prefault steady state [{tag}]", err_pre < 1e-3 and err_pre_i < 1e-3,
          f"V err {err_pre:.1e}, I err {err_pre_i:.1e}")
    check(f"post-fault 50 Hz vs phasor [{tag}]", ev < 0.01 and ei < 0.01 and ein < 0.01,
          f"V {ev:.1e}, I {ei:.1e}, IN_par {ein:.1e} (|If1|={abs(I_exp[0]):.0f} A, |IN_par|={abs(in2):.0f} A)")
    check(f"no growth after 1 s [{tag}]", grow < 1.02, f"ratio {grow:.4f}")

# 3 -------------------------------------------------------------------------
p = dc.resolve_params({})
w = 2 * math.pi * 50
r_, L_, C_ = dc.mode_params(p)
sec = dc.make_section(p, np.zeros(6, int), np.zeros(6, int), 100.0)
y11, y12 = dc.section_Y_phasor(sec, w)
y11 = y11 + sec.Gh
g_ = dc.mode_conductance(p)
maxdev = 0
for q in (0, 1, 2):
    z = r_[q] + 1j * w * L_[q]
    y = g_[q] + 1j * w * C_[q]
    g = np.sqrt(z * y) * 100
    Zc = np.sqrt(z / y)
    Y11 = 1 / (Zc * np.tanh(g))
    Y12 = -1 / (Zc * np.sinh(g))
    maxdev = max(maxdev, abs(y11[q] - Y11) / abs(Y11), abs(y12[q] - Y12) / abs(Y12))
check("lumped-loss Bergeron vs exact distributed line at 50 Hz (100 km)", maxdev < 0.01,
      f"max rel. dev {maxdev:.2e}")

# 4 -------------------------------------------------------------------------
for d in (20.0, 50.0, 80.0):
    p = dc.resolve_params({"sampling_rate_hz": 2e6, "duration_ms": 70, "prefault_pct": 85.71428571,
                           "fault_location_km": d, "inception_angle_deg": 90})
    r = dc.simulate(p)
    nf = r["n_fault"]
    fs = r["fs"]
    v = 1 / np.sqrt(L_ * C_)
    # first arrival: aerial mode (fastest); look at phase-A voltage change
    x = r["V_local"][:, 0]
    i = nf + np.argmax(np.abs(np.diff(x[nf:])) > 2e3) + 1
    t_arr = (i - nf) / fs
    t_exp = d / v[2]
    check(f"TW first arrival at local end, d={d:g} km (2 MHz)", abs(t_arr - t_exp) <= 1.5 / fs,
          f"sim {t_arr*1e6:.1f} us, expected d/v1 = {t_exp*1e6:.1f} us (v1={v[2]:.0f} km/s)")
    # ground-mode arrival in IN of line 1 (zero-sequence current) -> slower mode
    x0 = r["I1_local"].sum(1)
    j = nf + np.argmax(np.abs(x0[nf:]) > 5)
    print(f"       residual current first change {((j - nf)/fs)*1e6:.1f} us; "
          f"ground mode d/v = {d/v[0]*1e6:.1f} us, inter-circuit d/v = {d/v[1]*1e6:.1f} us")

# 5: COMTRADE read-back ------------------------------------------------------
try:
    import comtrade
    with tempfile.TemporaryDirectory() as td:
        for fmt, rev, lay in (("ascii", 2013, "cfg_dat"), ("ascii", 1999, "cfg_dat"), ("ascii", 2013, "cff"),
                              ("binary", 2013, "cfg_dat"), ("binary", 1999, "cfg_dat"), ("binary", 2013, "cff"),
                              ("binary32", 2013, "cfg_dat"), ("float32", 2013, "cff")):
            for fs in (200e3, 2e6):
                row = dc.export_case(1, {"comtrade_format": fmt, "comtrade_rev": rev, "comtrade_layout": lay,
                                         "sampling_rate_hz": fs, "ends": "local,remote"}, td)
                base = os.path.join(td, row["files"].split(";")[0])
                rec = comtrade.Comtrade()
                if lay == "cff":
                    rec.load(base + ".cff")
                else:
                    rec.load(base + ".cfg", base + ".dat")
                fmt_l = f"{fmt} rev{rec.cfg.rev_year} {lay}"
                r = dc.simulate(dc.resolve_params({"sampling_rate_hz": fs}))
                a = np.array(rec.analog)
                err = max(np.max(np.abs(a[0] - r["V_local"][:, 0])) / 330e3,
                          np.max(np.abs(a[3] - r["I1_local"][:, 0])) / np.max(np.abs(r["I1_local"][:, 0])))
                tt = np.array(rec.time)
                terr = np.max(np.abs(tt - r["t"]))
                check(f"COMTRADE {fmt_l} @ {fs/1e3:g} kHz read-back", err < 1e-4 and terr < 1e-7 and
                      rec.analog_count == 7 and abs(rec.trigger_time - r['tf']) < 1e-6,
                      f"max rel err {err:.1e}, time err {terr:.1e}s, samples {len(tt)}, trigger {rec.trigger_time:.6f}s")
except ImportError:
    print("comtrade package not installed: skip read-back")

# the app engine (engine.js, run in V8 by plas_cli.py) against this reference engine
try:
    import json as _json
    import plas_cli
    eng = plas_cli.Engine(plas_cli.find_engine())
    for ov in ({}, {"fault_type": "BC", "scenario": "parallel_out_open"}, {"fault_type": "CAG", "fault_resistance": 10, "scenario": "parallel_out_grounded"},
               {"fault_location_km": 75, "oversample": 2, "angle_reference": "bus_A"}):
        js = eng.call(f"(() => {{ const r = DCLineEngine.simulate(DCLineEngine.resolveParams({_json.dumps(ov)})); return [r.V_local.map((a) => Array.from(a)), r.I1_local.map((a) => Array.from(a)), r.I2_remote.map((a) => Array.from(a))]; }})()")
        r = dc.simulate(dc.resolve_params(ov))
        ev = np.max(np.abs(np.array(js[0]).T - r["V_local"])) / np.max(np.abs(r["V_local"]))
        ei = np.max(np.abs(np.array(js[1]).T - r["I1_local"])) / np.max(np.abs(r["I1_local"]))
        check(f"app engine {eng.version} = reference engine {ov or 'default'}", ev < 1e-6 and ei < 1e-6, f"V {ev:.1e}, I {ei:.1e}")
except SystemExit:
    print("mini-racer not installed: skip the app-engine comparison")
except ImportError:
    print("mini-racer not installed: skip the app-engine comparison")

print("\nALL PASS" if ok_all else "\nSOME CHECKS FAILED")
sys.stdout.flush()
os._exit(0 if ok_all else 1)   # os._exit: V8 (mini-racer) threads can keep the interpreter alive
