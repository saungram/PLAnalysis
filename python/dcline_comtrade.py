#!/usr/bin/env python3
"""
dcline_comtrade.py - Transient simulation of a double-circuit parallel line and
COMTRADE export under parameter sweeps (fault type, inception angle, operating
scenario, fault resistance, source strength, fault location, ...).

Model
-----
* Two 3-phase circuits on a common right of way, modelled as ONE 6-conductor
  distributed-parameter line (travelling-wave / Bergeron model, constant
  parameters at the system frequency, EMTP-style lumped losses R/4-R/2-R/4).
  The 6x6 series impedance is built from Z1, Z0 and the inter-circuit zero
  sequence mutual Z0M; the shunt matrix from B1 and B0 (no inter-circuit
  capacitive coupling).  The matrices are decoupled exactly by a constant real
  orthogonal transformation into 6 modes:
      common ground mode   z0 + z0m  , b0
      inter-circuit mode   z0 - z0m  , b0
      4 aerial modes       z1        , b1
  An optional inter-circuit zero-sequence shunt coupling b0m can be given.
* The line is split at the fault point into two 6-conductor sections, so the
  mutual coupling with the parallel circuit is kept on both sides of the fault.
* Sources: ideal 3-phase EMFs behind coupled R-L (Z1 from short-circuit MVA,
  Z0 from the Z0/Z1 ratio, X/R configurable).
* Fault: switch closing at the inception instant, phase resistances to a star
  point, star point to ground through Rf (ground faults) or floating
  (phase faults, where Rf is the phase-to-phase loop resistance).
* Trapezoidal integration, time step = 1 / sampling rate (optionally finer),
  initialised from an exact steady-state phasor solution of the same discrete
  model, so the prefault record is a clean steady state from sample 0.

Recording: relay at the LOCAL end of circuit 1 (faulted line).
  VA, VB, VC (local bus), IA, IB, IC (circuit 1, local end, into the line),
  INp (residual current of the parallel circuit) or, with in_channel=IN,
  IN (residual current of the faulted circuit).
  Optionally the same set at the remote end (ends = local,remote).

Usage examples
--------------
  python dcline_comtrade.py --out out_default                 # one default case
  python dcline_comtrade.py --config sweep_example.json --jobs 4
  python dcline_comtrade.py --sweep fault_type=AG,BC,ABC --sweep inception_angle_deg=0,90 \
                            --set sampling_rate_hz=2000000 --out out_2MHz
  python dcline_comtrade.py --list-params
"""
from __future__ import annotations

import argparse
import csv
import io
import datetime as _dt
import itertools
import json
import math
import os
import sys
import time
from dataclasses import dataclass

import numpy as np

try:  # numba makes the time-step loop ~100x faster; strongly recommended
    from numba import njit as _njit

    def njit(f):
        return _njit(cache=True)(f)

    HAVE_NUMBA = True
except Exception:  # pragma: no cover
    def njit(f):
        return f

    HAVE_NUMBA = False

__version__ = "1.4.0"

# --------------------------------------------------------------------------
# Default parameters (all sweepable by name)
# --------------------------------------------------------------------------
DEFAULTS: dict = {
    # system
    "voltage_kv": 400.0,
    "frequency_hz": 50.0,
    "phase_sequence": "ABC",
    # local source
    "local_v_pu": 1.00,
    "local_angle_deg": 0.0,
    "local_mva": 5000.0,
    "local_z0_z1": 1.0,
    "local_xr": 10.0,
    # remote source
    "remote_v_pu": 1.05,
    "remote_angle_deg": -15.0,
    "remote_mva": 5000.0,
    "remote_z0_z1": 1.0,
    "remote_xr": 10.0,
    # line (per km).  b1_us / b0_us are shunt SUSCEPTANCES in micro-siemens/km
    "line_length_km": 100.0,
    "r1_ohm_km": 0.015, "x1_ohm_km": 0.25,
    "r0_ohm_km": 0.20, "x0_ohm_km": 0.75,
    "r0m_ohm_km": 0.10, "x0m_ohm_km": 0.50,
    "b1_us_km": 5.00, "b0_us_km": 3.00,
    # zero-sequence inter-circuit shunt coupling (0 = none given).  Common
    # ground mode sees b0 - b0m, inter-circuit mode sees b0 + b0m.
    "b0m_us_km": 2.0,
    # shunt (leakage) conductance, micro-siemens/km; 0.1 uS/km = PSCAD/EMTDC
    # default self conductance (1e-7 S/km).  Same modal structure as B.
    "g1_us_km": 0.1, "g0_us_km": 0.1, "g0m_us_km": 0.0,
    # fault
    "fault_type": "AG",
    "fault_resistance": 0.0,
    "fault_location_km": 30.0,
    "inception_angle_deg": 60.0,
    "angle_reference": "faulted_phase",   # faulted_phase | bus_A
    # operating scenario
    "scenario": "parallel_in_service",
    # recording
    "duration_ms": 200.0,
    "prefault_pct": 30.0,
    "sampling_rate_hz": 200000.0,
    "oversample": 1,                      # internal step = 1/(fs*oversample)
    "ends": "local,remote",               # local | remote | local,remote
    "in_channel": "INp",                  # INp = parallel-line IN, IN = faulted-line IN
    "vt_primary": 400000.0, "vt_secondary": 110.0,
    "ct_primary": 2000.0, "ct_secondary": 1.0,
    "comtrade_format": "ascii",           # ascii | binary | binary32 | float32
    "comtrade_rev": 2013,                 # 2013 (latest) | 1999 (ascii/binary only)
    "comtrade_layout": "cff",              # cfg_dat = .cfg + .dat pair | cff = single .cff file
    "negative_mode_r": "clamp",           # clamp | error  (when R0M > R0)
    "station_name": "DCLINE_SIM",
}

# shorthand sweep keys that set several parameters
ALIASES = {
    "source_mva": ("local_mva", "remote_mva"),
    "source_xr": ("local_xr", "remote_xr"),
    "source_z0_z1": ("local_z0_z1", "remote_z0_z1"),
    "rf": ("fault_resistance",),
    "angle": ("inception_angle_deg",),
    "switching_angle": ("inception_angle_deg",),
    "location": ("fault_location_km",),
    "fault_location_pct": (),   # handled specially
}

SCENARIOS = {
    "parallel_in_service": "Parallel circuit in service (both ends closed)",
    "parallel_out_grounded": "Parallel circuit out of service, earthed at both ends",
    "parallel_out_open": "Parallel circuit out of service, isolated (floating)",
}
SCEN_SHORT = {"parallel_in_service": "PIS", "parallel_out_grounded": "POG",
              "parallel_out_open": "POO"}

FAULT_TYPES = ["AG", "BG", "CG", "AB", "BC", "CA", "ABG", "BCG", "CAG", "ABC", "ABCG"]
_FAULT_ALIASES = {"BA": "AB", "CB": "BC", "AC": "CA", "BAG": "ABG", "CBG": "BCG",
                  "ACG": "CAG", "ABC G": "ABCG", "ABCN": "ABCG", "LLL": "ABC", "LLLG": "ABCG"}

R_ON = 1e-3          # closed fault switch / bolted fault resistance [ohm]


def normalise_fault(ft: str) -> str:
    f = str(ft).upper().replace("-", "").replace("_", "").replace(" ", "")
    f = _FAULT_ALIASES.get(f, f)
    if f not in FAULT_TYPES:
        raise ValueError(f"unknown fault type {ft!r}; valid: {FAULT_TYPES}")
    return f


# --------------------------------------------------------------------------
# Modal transformation for a balanced double-circuit line
# --------------------------------------------------------------------------
def modal_T() -> np.ndarray:
    s2, s6 = math.sqrt(2.0), math.sqrt(6.0)
    T = np.zeros((6, 6))
    T[:, 0] = np.array([1, 1, 1, 1, 1, 1]) / s6           # common ground mode
    T[:, 1] = np.array([1, 1, 1, -1, -1, -1]) / s6        # inter-circuit mode
    T[:, 2] = np.array([1, -1, 0, 0, 0, 0]) / s2          # aerial circuit 1
    T[:, 3] = np.array([1, 1, -2, 0, 0, 0]) / s6
    T[:, 4] = np.array([0, 0, 0, 1, -1, 0]) / s2          # aerial circuit 2
    T[:, 5] = np.array([0, 0, 0, 1, 1, -2]) / s6
    return T


@dataclass
class Section:
    k_nodes: np.ndarray   # 6 node indices (-1 = ground)
    m_nodes: np.ndarray
    length: float
    R: np.ndarray         # per mode total resistance
    Zc: np.ndarray        # per mode surge impedance (lossless part)
    tau: np.ndarray       # per mode travel time
    Gh: np.ndarray = None  # per mode shunt conductance lumped at EACH end (G*len/2)


def mode_params(p: dict):
    w = 2 * math.pi * p["frequency_hz"]
    z1 = complex(p["r1_ohm_km"], p["x1_ohm_km"])
    z0 = complex(p["r0_ohm_km"], p["x0_ohm_km"])
    z0m = complex(p["r0m_ohm_km"], p["x0m_ohm_km"])
    zm = np.array([z0 + z0m, z0 - z0m, z1, z1, z1, z1])
    b0, b0m = p["b0_us_km"], p.get("b0m_us_km", 0.0)
    bm = np.array([b0 - b0m, b0 + b0m] + [p["b1_us_km"]] * 4) * 1e-6
    r = zm.real
    L = zm.imag / w
    C = bm / w
    if np.any(L <= 0) or np.any(C <= 0):
        raise ValueError("non-physical modal line parameters (check X0M < X0)")
    if np.any(r < 0):
        # e.g. R0M > R0 gives a negative inter-circuit mode resistance, which
        # makes the time-domain model generate energy (unstable).  Clamp it.
        if p.get("negative_mode_r", "clamp") == "error":
            raise ValueError("negative modal resistance (R0M > R0)")
        r = np.maximum(r, 0.0)
    return r, L, C


def mode_conductance(p: dict) -> np.ndarray:
    g0, g0m = p.get("g0_us_km", 0.0), p.get("g0m_us_km", 0.0)
    g = np.array([g0 - g0m, g0 + g0m] + [p.get("g1_us_km", 0.0)] * 4) * 1e-6
    if np.any(g < 0):
        raise ValueError("negative modal shunt conductance (check G0M <= G0)")
    return g


def make_section(p, k_nodes, m_nodes, length):
    r, L, C = mode_params(p)
    return Section(np.asarray(k_nodes), np.asarray(m_nodes), length,
                   r * length, np.sqrt(L / C), length * np.sqrt(L * C),
                   mode_conductance(p) * length / 2)


def section_Y_phasor(sec: Section, w: float):
    """Modal 2-port admittances of the lumped-loss Bergeron model at w."""
    y11 = np.zeros(6, complex)
    y12 = np.zeros(6, complex)
    for q in range(6):
        th = w * sec.tau[q] / 2
        Zc = sec.Zc[q]
        Lh = np.array([[math.cos(th), 1j * Zc * math.sin(th)],
                       [1j * math.sin(th) / Zc, math.cos(th)]])
        S = lambda R: np.array([[1, R], [0, 1]], complex)
        R = sec.R[q]
        M = S(R / 4) @ Lh @ S(R / 2) @ Lh @ S(R / 4)
        A, B, D = M[0, 0], M[0, 1], M[1, 1]
        y11[q] = D / B
        y12[q] = -1 / B
    return y11, y12


# --------------------------------------------------------------------------
# Network construction
# --------------------------------------------------------------------------
def phase_shifts(seq: str):
    seq = seq.upper()
    if seq == "ABC":
        return np.deg2rad([0.0, -120.0, 120.0])
    if seq == "ACB":
        return np.deg2rad([0.0, 120.0, -120.0])
    raise ValueError("phase_sequence must be ABC or ACB")


def source_RL(mva, z0_z1, xr, kv, w):
    z1m = kv ** 2 / mva
    ang = math.atan(xr) if xr > 0 else math.pi / 2
    z1 = z1m * complex(math.cos(ang), math.sin(ang))
    z0 = z1 * z0_z1
    zs, zmut = (z0 + 2 * z1) / 3, (z0 - z1) / 3
    Z = np.full((3, 3), zmut) + np.eye(3) * (zs - zmut)
    return Z.real.copy(), Z.imag / w


def fault_Y(ftype: str, rf: float) -> np.ndarray:
    """3x3 conductance matrix of the fault (star point eliminated)."""
    ft = normalise_fault(ftype)
    grounded = ft.endswith("G")
    phases = [ "ABC".index(c) for c in ft.rstrip("G")] if ft != "ABCG" else [0, 1, 2]
    if ft == "ABCG":
        grounded = True
    y = np.zeros(3)
    if grounded:
        for ph in phases:
            y[ph] = 1 / R_ON
        yg = 1 / max(rf, R_ON)
    else:
        for ph in phases:
            y[ph] = 1 / max(rf / 2, R_ON)
        yg = 0.0
    return np.diag(y) - np.outer(y, y) / (y.sum() + yg)


class Network:
    """Builds node map, sections and matrices for one case."""

    def __init__(self, p: dict, dt: float):
        self.p = p
        self.dt = dt
        self.w = 2 * math.pi * p["frequency_hz"]
        L = p["line_length_km"]
        d = float(p["fault_location_km"])
        if not 0 <= d <= L:
            raise ValueError("fault_location_km outside line")
        # node groups: LB RB F1 F2 L2L L2R, each 3 phases
        alias = {}
        scen = p["scenario"]
        if scen not in SCENARIOS:
            raise ValueError(f"unknown scenario {scen!r}; valid: {list(SCENARIOS)}")
        if scen == "parallel_in_service":
            alias["L2L"], alias["L2R"] = "LB", "RB"
        elif scen == "parallel_out_grounded":
            alias["L2L"], alias["L2R"] = "GND", "GND"
        # minimum section length so that every modal travel time >= dt
        r_, L_, C_ = mode_params(p)
        vmax = float(np.max(1 / np.sqrt(L_ * C_)))
        lmin = 1.05 * vmax * dt
        self.end_fault = None
        if d < lmin:
            alias["F1"], alias["F2"] = "LB", "L2L"
            self.end_fault = "local"
        elif L - d < lmin:
            alias["F1"], alias["F2"] = "RB", "L2R"
            self.end_fault = "remote"
        if L < lmin:
            raise ValueError("line too short for time step")

        def res(g):
            seen = 0
            while g in alias and seen < 10:
                g = alias[g]
                seen += 1
            return g

        groups = ["LB", "RB", "F1", "F2", "L2L", "L2R"]
        idx, n = {}, 0
        for g in groups:
            r = res(g)
            if r == "GND":
                idx[g] = np.array([-1, -1, -1])
            elif r in idx and r != g:
                idx[g] = idx[r]
            elif g == r:
                idx[g] = np.arange(n, n + 3)
                n += 3
        for g in groups:  # second pass for forward aliases
            if g not in idx:
                r = res(g)
                idx[g] = idx[r] if r != "GND" else np.array([-1, -1, -1])
        self.nn = n
        self.idx = idx
        cat = lambda a, b: np.concatenate([idx[a], idx[b]])
        if self.end_fault is None:
            self.sections = [make_section(p, cat("LB", "L2L"), cat("F1", "F2"), d),
                             make_section(p, cat("F1", "F2"), cat("RB", "L2R"), L - d)]
        else:
            self.sections = [make_section(p, cat("LB", "L2L"), cat("RB", "L2R"), L)]
        self.T = modal_T()
        kv = p["voltage_kv"] * 1e3
        self.src = []
        for side, bus in (("local", "LB"), ("remote", "RB")):
            R, Lm = source_RL(p[f"{side}_mva"] * 1e6, p[f"{side}_z0_z1"], p[f"{side}_xr"], kv, self.w)
            Em = p[f"{side}_v_pu"] * kv / math.sqrt(3)
            ang = math.radians(p[f"{side}_angle_deg"]) + phase_shifts(p["phase_sequence"])
            self.src.append(dict(bus=idx[bus], R=R, L=Lm, E=Em * np.exp(1j * ang)))
        self.Yf = fault_Y(p["fault_type"], float(p["fault_resistance"]))
        self.fnodes = idx["F1"]

    # ---------------- phasor (50 Hz) solution -----------------------------
    def phasor_solve(self, with_fault: bool, rot: float = 0.0):
        n = self.nn
        Y = np.zeros((n, n), complex)
        I = np.zeros(n, complex)
        T = self.T

        def stamp(nodes_a, nodes_b, M):
            for i, a in enumerate(nodes_a):
                if a < 0:
                    continue
                for j, b in enumerate(nodes_b):
                    if b >= 0:
                        Y[a, b] += M[i, j]

        for s in self.sections:
            y11, y12 = section_Y_phasor(s, self.w)
            s._y11, s._y12 = y11 + s.Gh, y12   # Bergeron + lumped shunt G
            s._y11b = y11                       # Bergeron only (history init)
            stamp(s.k_nodes, s.k_nodes, T @ np.diag(s._y11) @ T.T)
            stamp(s.m_nodes, s.m_nodes, T @ np.diag(s._y11) @ T.T)
            stamp(s.k_nodes, s.m_nodes, T @ np.diag(y12) @ T.T)
            stamp(s.m_nodes, s.k_nodes, T @ np.diag(y12) @ T.T)
        for sr in self.src:
            Ys = np.linalg.inv(sr["R"] + 1j * self.w * sr["L"])
            stamp(sr["bus"], sr["bus"], Ys)
            E = sr["E"] * np.exp(1j * rot)
            inj = Ys @ E
            for i, a in enumerate(sr["bus"]):
                if a >= 0:
                    I[a] += inj[i]
        if with_fault:
            stamp(self.fnodes, self.fnodes, self.Yf)
        V = np.linalg.solve(Y, I)
        return V

    def node_v(self, V, nodes):
        return np.array([V[a] if a >= 0 else 0.0 * V[0] for a in nodes])


# --------------------------------------------------------------------------
# Time-step kernel (numba compiled when available)
# --------------------------------------------------------------------------
@njit
def _kernel(N, nf, nn, Ginv_pre, Ginv_post, kn, mn, T, Zinv, hh, n0, fr,
            bvk, bvm, bik, bim, NB, sbus, Gs, Bs, E, iprev, uprev,
            V_out, Ik_out, Im_out, Gh):
    S = kn.shape[0]
    Hk = np.zeros((S, 6))
    Hm = np.zeros((S, 6))
    Iinj = np.zeros(nn)
    hs = np.zeros((2, 3))
    v = np.zeros(nn)
    for n in range(1, N):
        # --- line history sources
        for s in range(S):
            for q in range(6):
                j0 = (n - n0[s, q]) % NB
                j1 = (n - n0[s, q] - 1) % NB
                a = 1.0 - fr[s, q]
                b = fr[s, q]
                vk = a * bvk[s, q, j0] + b * bvk[s, q, j1]
                vm = a * bvm[s, q, j0] + b * bvm[s, q, j1]
                ik = a * bik[s, q, j0] + b * bik[s, q, j1]
                im = a * bim[s, q, j0] + b * bim[s, q, j1]
                h = hh[s, q]
                z = Zinv[s, q]
                fm = -vm * z - h * im
                fk = -vk * z - h * ik
                Hk[s, q] = 0.5 * (1 + h) * fm + 0.5 * (1 - h) * fk
                Hm[s, q] = 0.5 * (1 + h) * fk + 0.5 * (1 - h) * fm
        for i in range(nn):
            Iinj[i] = 0.0
        for s in range(S):
            for i in range(6):
                acck = 0.0
                accm = 0.0
                for q in range(6):
                    acck += T[i, q] * Hk[s, q]
                    accm += T[i, q] * Hm[s, q]
                if kn[s, i] >= 0:
                    Iinj[kn[s, i]] -= acck
                if mn[s, i] >= 0:
                    Iinj[mn[s, i]] -= accm
        # --- sources (trapezoidal coupled R-L Norton)
        for k in range(2):
            for i in range(3):
                acc = 0.0
                for j in range(3):
                    t2 = 0.0
                    for l in range(3):
                        t2 += Bs[k, j, l] * iprev[k, l]
                    acc += Gs[k, i, j] * (uprev[k, j] + t2)
                hs[k, i] = acc
            for i in range(3):
                acc = hs[k, i]
                for j in range(3):
                    acc += Gs[k, i, j] * E[k, n, j]
                if sbus[k, i] >= 0:
                    Iinj[sbus[k, i]] += acc
        # --- solve
        G = Ginv_pre if n < nf else Ginv_post
        for i in range(nn):
            acc = 0.0
            for j in range(nn):
                acc += G[i, j] * Iinj[j]
            v[i] = acc
            V_out[n, i] = acc
        # --- update line end currents / buffers
        p = n % NB
        for s in range(S):
            for q in range(6):
                vk = 0.0
                vm = 0.0
                for i in range(6):
                    if kn[s, i] >= 0:
                        vk += T[i, q] * v[kn[s, i]]
                    if mn[s, i] >= 0:
                        vm += T[i, q] * v[mn[s, i]]
                bvk[s, q, p] = vk
                bvm[s, q, p] = vm
                bik[s, q, p] = vk * Zinv[s, q] + Hk[s, q]
                bim[s, q, p] = vm * Zinv[s, q] + Hm[s, q]
        for i in range(6):
            a1 = 0.0
            a2 = 0.0
            for q in range(6):
                a1 += T[i, q] * (bik[0, q, p] + Gh[0, q] * bvk[0, q, p])
                a2 += T[i, q] * (bim[S - 1, q, p] + Gh[S - 1, q] * bvm[S - 1, q, p])
            Ik_out[n, i] = a1
            Im_out[n, i] = a2
        # --- update sources
        for k in range(2):
            for i in range(3):
                vb = v[sbus[k, i]] if sbus[k, i] >= 0 else 0.0
                uprev[k, i] = E[k, n, i] - vb
            for i in range(3):
                acc = hs[k, i]
                for j in range(3):
                    acc += Gs[k, i, j] * uprev[k, j]
                iprev[k, i] = acc


# --------------------------------------------------------------------------
# Case simulation
# --------------------------------------------------------------------------
def resolve_params(overrides: dict) -> dict:
    p = dict(DEFAULTS)
    for k, v in overrides.items():
        if k == "fault_location_pct":
            continue
        if k in ALIASES:
            for kk in ALIASES[k]:
                p[kk] = v
        elif k in DEFAULTS:
            p[k] = v
        else:
            raise KeyError(f"unknown parameter {k!r} (use --list-params)")
    if "fault_location_pct" in overrides:
        p["fault_location_km"] = float(overrides["fault_location_pct"]) / 100 * float(p["line_length_km"])
    p["fault_type"] = normalise_fault(p["fault_type"])
    if str(p["in_channel"]).upper() not in ("IN", "INP"):
        raise ValueError("in_channel must be IN or INp")
    p["in_channel"] = "IN" if str(p["in_channel"]).upper() == "IN" else "INp"
    for k, v in DEFAULTS.items():  # numeric coercion
        if isinstance(v, float):
            p[k] = float(p[k])
    p["oversample"] = int(p["oversample"])
    p["comtrade_rev"] = int(p["comtrade_rev"])
    if p["comtrade_rev"] not in (1999, 2013):
        raise ValueError("comtrade_rev must be 1999 or 2013")
    p["comtrade_layout"] = str(p["comtrade_layout"]).lower()
    if p["comtrade_layout"] not in ("cfg_dat", "cff"):
        raise ValueError("comtrade_layout must be cfg_dat or cff")
    if p["comtrade_layout"] == "cff":
        p["comtrade_rev"] = 2013
    if not (p["voltage_kv"] > 0):
        raise ValueError(f"System voltage must be > 0 (got {p['voltage_kv']})")
    if not (p["frequency_hz"] > 0):
        raise ValueError(f"Frequency must be > 0 (got {p['frequency_hz']})")
    if not (p["line_length_km"] > 0):
        raise ValueError(f"Line length must be > 0 (got {p['line_length_km']})")
    if not (p["local_mva"] > 0):
        raise ValueError(f"Local source MVA must be > 0 (got {p['local_mva']})")
    if not (p["remote_mva"] > 0):
        raise ValueError(f"Remote source MVA must be > 0 (got {p['remote_mva']})")
    if not (p["local_v_pu"] >= 0):
        raise ValueError(f"Local source voltage must be ≥ 0 (got {p['local_v_pu']})")
    if not (p["remote_v_pu"] >= 0):
        raise ValueError(f"Remote source voltage must be ≥ 0 (got {p['remote_v_pu']})")
    if not (p["local_xr"] >= 0):
        raise ValueError(f"Local X/R must be ≥ 0 (got {p['local_xr']})")
    if not (p["remote_xr"] >= 0):
        raise ValueError(f"Remote X/R must be ≥ 0 (got {p['remote_xr']})")
    if not (p["local_z0_z1"] > 0):
        raise ValueError(f"Local Z0/Z1 must be > 0 (got {p['local_z0_z1']})")
    if not (p["remote_z0_z1"] > 0):
        raise ValueError(f"Remote Z0/Z1 must be > 0 (got {p['remote_z0_z1']})")
    if not (p["x1_ohm_km"] > 0):
        raise ValueError(f"X1 must be > 0 (got {p['x1_ohm_km']})")
    if not (p["x0_ohm_km"] > 0):
        raise ValueError(f"X0 must be > 0 (got {p['x0_ohm_km']})")
    if not (p["r1_ohm_km"] >= 0):
        raise ValueError(f"R1 must be ≥ 0 (got {p['r1_ohm_km']})")
    if not (p["r0_ohm_km"] >= 0):
        raise ValueError(f"R0 must be ≥ 0 (got {p['r0_ohm_km']})")
    if not (p["b1_us_km"] > 0):
        raise ValueError(f"B1 must be > 0 (got {p['b1_us_km']})")
    if not (p["b0_us_km"] > 0):
        raise ValueError(f"B0 must be > 0 (got {p['b0_us_km']})")
    if not (p["g1_us_km"] >= 0):
        raise ValueError(f"G1 must be ≥ 0 (got {p['g1_us_km']})")
    if not (p["g0_us_km"] >= 0):
        raise ValueError(f"G0 must be ≥ 0 (got {p['g0_us_km']})")
    if not (p["fault_resistance"] >= 0):
        raise ValueError(f"Fault resistance must be ≥ 0 (got {p['fault_resistance']})")
    if not (p["duration_ms"] > 0):
        raise ValueError(f"Duration must be > 0 (got {p['duration_ms']})")
    if not (p["prefault_pct"] >= 0):
        raise ValueError(f"Prefault must be ≥ 0 (got {p['prefault_pct']})")
    if not (p["sampling_rate_hz"] >= 1000):
        raise ValueError(f"Sampling rate must be ≥ 1000 (got {p['sampling_rate_hz']})")
    if not (p["vt_primary"] > 0):
        raise ValueError(f"VT primary must be > 0 (got {p['vt_primary']})")
    if not (p["vt_secondary"] > 0):
        raise ValueError(f"VT secondary must be > 0 (got {p['vt_secondary']})")
    if not (p["ct_primary"] > 0):
        raise ValueError(f"CT primary must be > 0 (got {p['ct_primary']})")
    if not (p["ct_secondary"] > 0):
        raise ValueError(f"CT secondary must be > 0 (got {p['ct_secondary']})")
    if not p["prefault_pct"] < 100:
        raise ValueError("Prefault must be below 100 % of the record")
    if not 0 <= p["fault_location_km"] <= p["line_length_km"]:
        raise ValueError(f"Fault location must be between 0 and {p['line_length_km']} km (got {p['fault_location_km']})")
    if not p["b0m_us_km"] < p["b0_us_km"]:
        raise ValueError("B0M must be smaller than B0")
    if not p["sampling_rate_hz"] <= 1e7:
        raise ValueError("Sampling rate must be at most 10 MHz")

    return p


def simulate(p: dict) -> dict:
    fs = p["sampling_rate_hz"]
    os_ = max(1, int(p["oversample"]))
    dt = 1.0 / (fs * os_)
    Tdur = p["duration_ms"] * 1e-3
    Nout = int(round(Tdur * fs))
    N = Nout * os_
    nf = int(round(p["prefault_pct"] / 100 * Tdur / dt))
    nf = min(max(nf, 1), N - 1)
    tf = nf * dt
    net = Network(p, dt)
    w = net.w

    # --- inception angle: rotate all sources so that the reference voltage
    #     v_ref(t) = Vpk*sin(w t + theta) has theta = inception angle at tf
    V0 = net.phasor_solve(False)
    ft = p["fault_type"]
    if p["angle_reference"] == "bus_A":
        ref = net.node_v(V0, net.idx["LB"])[0]
    elif p["angle_reference"] == "faulted_phase":
        ph = "ABC".index(ft[0])
        ref = net.node_v(V0, net.fnodes)[ph]
    else:
        raise ValueError("angle_reference must be faulted_phase or bus_A")
    theta = math.radians(p["inception_angle_deg"])
    rot = theta - math.pi / 2 - np.angle(ref) - w * tf
    V0 = net.phasor_solve(False, rot)
    Vf = net.phasor_solve(True, rot)   # post-fault steady state (for checks)

    nn = net.nn
    T = net.T
    S = len(net.sections)
    kn = np.array([s.k_nodes for s in net.sections], dtype=np.int64)
    mn = np.array([s.m_nodes for s in net.sections], dtype=np.int64)
    Zinv = np.zeros((S, 6)); hh = np.zeros((S, 6))
    n0 = np.zeros((S, 6), dtype=np.int64); fr = np.zeros((S, 6))
    for si, s in enumerate(net.sections):
        Z = s.Zc + s.R / 4
        Zinv[si] = 1 / Z
        hh[si] = (s.Zc - s.R / 4) / (s.Zc + s.R / 4)
        nt = s.tau / dt
        n0[si] = np.floor(nt).astype(np.int64)
        fr[si] = nt - n0[si]
        if np.any(n0[si] < 1):
            raise ValueError("section travel time shorter than time step")
    NB = int(n0.max()) + 4

    # --- conductance matrices
    def Gmat(with_fault):
        G = np.zeros((nn, nn))

        def stamp(a_nodes, b_nodes, M):
            for i, a in enumerate(a_nodes):
                if a < 0:
                    continue
                for j, b in enumerate(b_nodes):
                    if b >= 0:
                        G[a, b] += M[i, j]
        for si, s in enumerate(net.sections):
            M = T @ np.diag(Zinv[si] + s.Gh) @ T.T
            stamp(s.k_nodes, s.k_nodes, M)
            stamp(s.m_nodes, s.m_nodes, M)
        for sr in net.src:
            stamp(sr["bus"], sr["bus"], np.linalg.inv(sr["R"] + 2 * sr["L"] / dt))
        if with_fault:
            stamp(net.fnodes, net.fnodes, net.Yf)
        return G
    Ginv_pre = np.linalg.inv(Gmat(False))
    Ginv_post = np.linalg.inv(Gmat(True))

    # --- history initialisation from the phasor solution
    sq2 = math.sqrt(2)
    tb = (np.arange(-NB + 1, 1)) * dt
    jb = np.arange(-NB + 1, 1) % NB
    ph = np.exp(1j * w * tb)
    bvk = np.zeros((S, 6, NB)); bvm = np.zeros_like(bvk)
    bik = np.zeros_like(bvk); bim = np.zeros_like(bvk)
    for si, s in enumerate(net.sections):
        y11, y12 = s._y11b, s._y12      # Bergeron currents (without shunt G)
        Vk = T.T @ net.node_v(V0, s.k_nodes)
        Vm = T.T @ net.node_v(V0, s.m_nodes)
        Ik = y11 * Vk + y12 * Vm
        Im = y11 * Vm + y12 * Vk
        for q in range(6):
            bvk[si, q, jb] = (sq2 * Vk[q] * ph).real
            bvm[si, q, jb] = (sq2 * Vm[q] * ph).real
            bik[si, q, jb] = (sq2 * Ik[q] * ph).real
            bim[si, q, jb] = (sq2 * Im[q] * ph).real
    sbus = np.array([sr["bus"] for sr in net.src], dtype=np.int64)
    Gs = np.array([np.linalg.inv(sr["R"] + 2 * sr["L"] / dt) for sr in net.src])
    Bs = np.array([2 * sr["L"] / dt - sr["R"] for sr in net.src])
    t = np.arange(N) * dt
    E = np.zeros((2, N, 3))
    iprev = np.zeros((2, 3)); uprev = np.zeros((2, 3))
    for k, sr in enumerate(net.src):
        Er = sr["E"] * np.exp(1j * rot)
        E[k] = (sq2 * Er[None, :] * np.exp(1j * w * t)[:, None]).real
        Vb = net.node_v(V0, sr["bus"])
        Is = np.linalg.solve(sr["R"] + 1j * w * sr["L"], Er - Vb)
        iprev[k] = (sq2 * Is).real
        uprev[k] = (sq2 * (Er - Vb)).real

    V_out = np.zeros((N, nn)); Ik_out = np.zeros((N, 6)); Im_out = np.zeros((N, 6))
    V_out[0] = (sq2 * V0).real
    s0, sL = net.sections[0], net.sections[-1]
    Vk0 = T.T @ net.node_v(V0, s0.k_nodes); Vm0 = T.T @ net.node_v(V0, s0.m_nodes)
    Ik_out[0] = (sq2 * (T @ (s0._y11 * Vk0 + s0._y12 * Vm0))).real
    VkL = T.T @ net.node_v(V0, sL.k_nodes); VmL = T.T @ net.node_v(V0, sL.m_nodes)
    Im_out[0] = (sq2 * (T @ (sL._y11 * VmL + sL._y12 * VkL))).real

    _kernel(N, nf, nn, Ginv_pre, Ginv_post, kn, mn, T, Zinv, hh, n0, fr,
            bvk, bvm, bik, bim, NB, sbus, Gs, Bs, E, iprev, uprev,
            V_out, Ik_out, Im_out, np.array([s.Gh for s in net.sections]))

    def nodev(nodes):
        return np.stack([V_out[:, a] if a >= 0 else np.zeros(N) for a in nodes], axis=1)

    sl = slice(0, N, os_)
    res = dict(
        params=p, fs=fs, t=t[sl], tf=tf, n_fault=nf // os_, net=net, rot=rot,
        V_local=nodev(net.idx["LB"])[sl], V_remote=nodev(net.idx["RB"])[sl],
        I1_local=Ik_out[sl, 0:3], I2_local=Ik_out[sl, 3:6],
        I1_remote=Im_out[sl, 0:3], I2_remote=Im_out[sl, 3:6],
        V_fault=nodev(net.fnodes)[sl],
        phasor_pre=V0, phasor_post=Vf,
    )
    res["I_fault"] = res["V_fault"] @ net.Yf.T
    res["I_fault"][: res["n_fault"]] = 0.0
    return res


# --------------------------------------------------------------------------
# COMTRADE writer (IEEE C37.111-1999 / -2013)
# --------------------------------------------------------------------------
def write_comtrade(path_base: str, station: str, dev: str, fs: float, freq: float,
                   channels: list, t0: _dt.datetime, trig_s: float, fmt: str = "ascii",
                   rev: int = 2013, layout: str = "cfg_dat", hdr: str = "") -> list:
    """channels: list of (name, phase, unit, data[primary], primary, secondary).
    Writes path_base.cfg + .dat (layout cfg_dat) or path_base.cff (layout cff,
    single file, IEEE C37.111-2013).  Returns the list of files written."""
    cfg, dat = build_comtrade(station, dev, fs, freq, channels, t0, trig_s, fmt, rev)
    layout = layout.lower()
    if layout == "cff":
        data = pack_cff(cfg, dat, fmt, hdr)
        with open(path_base + ".cff", "wb") as f:
            f.write(data)
        return [path_base + ".cff"]
    if layout != "cfg_dat":
        raise ValueError("comtrade_layout must be cfg_dat or cff")
    with open(path_base + ".cfg", "wb") as f:
        f.write(cfg.encode())
    with open(path_base + ".dat", "wb") as f:
        f.write(dat)
    return [path_base + ".cfg", path_base + ".dat"]


def pack_cff(cfg: str, dat: bytes, fmt: str, hdr: str = "") -> bytes:
    out = "--- file type: CFG ---\r\n" + cfg
    out += "--- file type: INF ---\r\n"
    h = hdr.replace("\r\n", "\n").replace("\n", "\r\n")
    if h and not h.endswith("\r\n"):
        h += "\r\n"
    out += "--- file type: HDR ---\r\n" + h
    if fmt.lower() == "ascii":
        return (out + "--- file type: DAT ASCII ---\r\n").encode() + dat
    return (out + f"--- file type: DAT {fmt.upper()}: {len(dat)} ---\r\n").encode() + dat


def build_comtrade(station, dev, fs, freq, channels, t0, trig_s, fmt="ascii", rev=2013):
    fmt = fmt.lower()
    if fmt not in ("ascii", "binary", "binary32", "float32"):
        raise ValueError("comtrade_format must be ascii, binary, binary32 or float32")
    rev = int(rev)
    if rev not in (1999, 2013):
        raise ValueError("comtrade_rev must be 1999 or 2013")
    if fmt in ("binary32", "float32"):
        rev = 2013
    N = len(channels[0][3])
    nA = len(channels)
    # timestamps: integer counts of (timemult) microseconds
    if fs <= 1e6:
        timemult = 1.0
        ts = np.round(np.arange(N) * 1e6 / fs).astype(np.int64)
    else:
        timemult = 1e6 / fs
        ts = np.arange(N, dtype=np.int64)
    lim = {"ascii": 99998, "binary": 32767, "binary32": 2147483647}.get(fmt)
    rows = []
    scaled = []
    for i, (name, ph, unit, x, pri, sec) in enumerate(channels, 1):
        x = np.asarray(x, float)
        if fmt == "float32":
            a, b = 1.0, 0.0
            mn, mx = 0, 0
            scaled.append(x.astype("<f4"))
        else:
            peak = float(np.max(np.abs(x))) if len(x) else 0.0
            if peak < 1e-6:          # numerically zero channel (e.g. isolated line)
                x = np.zeros_like(x)
                peak = 0.0
            a = peak / lim if peak > 0 else 1.0
            b = 0.0
            scaled.append(np.round(x / a))
            mn, mx = -lim, lim
        rows.append(f"{i},{name},{ph},,{unit},{a:.9e},{b:.6f},0,{mn},{mx},"
                    f"{pri:g},{sec:g},P")

    def ts_str(d):
        return d.strftime("%d/%m/%Y,%H:%M:%S.%f")
    trig = t0 + _dt.timedelta(seconds=trig_s)
    lines = [f"{station},{dev},{rev}", f"{nA},{nA}A,0D", *rows,
             f"{freq:g}", "1", f"{fs:.6f},{N}", ts_str(t0), ts_str(trig),
             fmt.upper(), f"{timemult:.9g}"]
    if rev == 2013:
        lines += ["+0h00,+0h00", "0,0"]
    cfg = "\r\n".join(lines) + "\r\n"
    samp = np.arange(1, N + 1, dtype=np.int64)
    if fmt == "ascii":
        arr = np.stack([samp, ts] + [s.astype(np.int64) for s in scaled], axis=1)
        buf = io.StringIO()
        np.savetxt(buf, arr, fmt="%d", delimiter=",", newline="\r\n")
        dat = buf.getvalue().encode()
    else:
        vt = {"binary": "<i2", "binary32": "<i4", "float32": "<f4"}[fmt]
        dtype = np.dtype([("n", "<u4"), ("t", "<u4")] + [(f"c{i}", vt) for i in range(nA)])
        rec = np.zeros(N, dtype=dtype)
        rec["n"] = samp
        rec["t"] = ts
        for i, sc in enumerate(scaled):
            rec[f"c{i}"] = sc.astype(vt)
        dat = rec.tobytes()
    return cfg, dat


def header_text(p: dict, end: str) -> str:
    keys = ["fault_type", "fault_resistance", "fault_location_km", "inception_angle_deg",
            "angle_reference", "scenario", "local_mva", "remote_mva", "local_xr", "remote_xr",
            "line_length_km", "sampling_rate_hz", "duration_ms", "prefault_pct", "in_channel"]
    out = [f"Parallel Line Analysis Studio / dcline_comtrade.py v{__version__}",
           f"Simulated record, {end} end of the faulted circuit (L1)"]
    out += [f"{k} = {p[k]}" for k in keys]
    return "\n".join(out) + "\n"


def case_name(idx: int, p: dict) -> str:
    rf = p["fault_resistance"]
    rf_s = f"{rf:g}".replace(".", "p")
    d_s = f"{p['fault_location_km']:g}".replace(".", "p")
    mva = f"{p['local_mva']:g}" if p["local_mva"] == p["remote_mva"] else \
        f"{p['local_mva']:g}-{p['remote_mva']:g}"
    return (f"C{idx:05d}_{p['fault_type']}_{p['inception_angle_deg']:g}deg_"
            f"Rf{rf_s}_{SCEN_SHORT[p['scenario']]}_{mva}MVA_{d_s}km")


def export_case(idx: int, overrides: dict, outdir: str, plot: bool = False) -> dict:
    p = resolve_params(overrides)
    name = case_name(idx, p)
    t_start = time.time()
    r = simulate(p)
    t0 = _dt.datetime(2026, 1, 1, 0, 0, 0)
    vt = (p["vt_primary"], p["vt_secondary"])
    ct = (p["ct_primary"], p["ct_secondary"])
    files = []
    ends = [e.strip().lower() for e in str(p["ends"]).split(",") if e.strip()]
    for end in ends:
        if end not in ("local", "remote"):
            raise ValueError("ends must be local and/or remote")
        V = r["V_local"] if end == "local" else r["V_remote"]
        I1 = r["I1_local"] if end == "local" else r["I1_remote"]
        I2 = r["I2_local"] if end == "local" else r["I2_remote"]
        chans = [("VA", "A", "V", V[:, 0], *vt), ("VB", "B", "V", V[:, 1], *vt),
                 ("VC", "C", "V", V[:, 2], *vt),
                 ("IA", "A", "A", I1[:, 0], *ct), ("IB", "B", "A", I1[:, 1], *ct),
                 ("IC", "C", "A", I1[:, 2], *ct),
                 (("IN", "N", "A", I1.sum(axis=1), *ct) if p["in_channel"] == "IN"
                  else ("INp", "N", "A", I2.sum(axis=1), *ct))]
        base = os.path.join(outdir, f"{name}_{end[0].upper()}")
        write_comtrade(base, p["station_name"], f"L1_{end.upper()}", r["fs"],
                       p["frequency_hz"], chans, t0, r["tf"], p["comtrade_format"],
                       int(p["comtrade_rev"]), p["comtrade_layout"], header_text(p, end))
        files.append(os.path.basename(base))
    if plot:
        plot_case(r, os.path.join(outdir, name + ".png"))
    row = {"case": name, "files": ";".join(files), "fault_time_s": f"{r['tf']:.9f}",
           "sim_seconds": f"{time.time() - t_start:.2f}"}
    row.update({k: overrides.get(k, "") for k in overrides})
    row.update({k: p[k] for k in ("fault_type", "inception_angle_deg", "scenario",
                                  "fault_resistance", "local_mva", "remote_mva",
                                  "fault_location_km", "sampling_rate_hz")})
    return row


def plot_case(r, path):
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
    except Exception:
        return
    t = r["t"] * 1e3
    fig, ax = plt.subplots(3, 1, figsize=(10, 8), sharex=True)
    for i, c in enumerate("ABC"):
        ax[0].plot(t, r["V_local"][:, i] / 1e3, lw=0.8, label=f"V{c}")
        ax[1].plot(t, r["I1_local"][:, i] / 1e3, lw=0.8, label=f"I{c}")
    ax[2].plot(t, r["I2_local"].sum(axis=1) / 1e3, lw=0.8, color="k", label="IN parallel")
    ax[2].plot(t, r["I1_local"].sum(axis=1) / 1e3, lw=0.8, color="tab:red", label="IN line 1")
    ax[0].set_ylabel("kV"); ax[1].set_ylabel("kA"); ax[2].set_ylabel("kA")
    ax[2].set_xlabel("time [ms]")
    for a in ax:
        a.grid(alpha=0.3); a.legend(loc="upper right", fontsize=8)
        a.axvline(r["tf"] * 1e3, color="grey", ls="--", lw=0.8)
    p = r["params"]
    ax[0].set_title(f"{p['fault_type']}  {p['inception_angle_deg']:g} deg  Rf={p['fault_resistance']:g} ohm  "
                    f"{p['scenario']}  {p['local_mva']:g}/{p['remote_mva']:g} MVA  "
                    f"d={p['fault_location_km']:g} km  fs={p['sampling_rate_hz']/1e3:g} kHz  (local end)")
    fig.tight_layout()
    fig.savefig(path, dpi=110)
    plt.close(fig)


# --------------------------------------------------------------------------
# Sweep driver / CLI
# --------------------------------------------------------------------------
def _parse_value(s: str):
    s = s.strip()
    try:
        return json.loads(s)
    except Exception:
        return s


def build_cases(base: dict, sweep: dict, mode: str = "product") -> list:
    keys = list(sweep.keys())
    vals = [v if isinstance(v, list) else [v] for v in sweep.values()]
    cases = []
    if not keys:
        return [dict(base)]
    if mode == "product":
        combos = itertools.product(*vals)
    elif mode == "oat":   # one-at-a-time around the base case
        combos = []
        seen = set()
        rb = resolve_params(base)

        def base_val(kk):
            if kk in base:
                return base[kk]
            if kk == "fault_location_pct":
                return 100 * rb["fault_location_km"] / rb["line_length_km"]
            return rb[ALIASES[kk][0]] if kk in ALIASES else rb[kk]
        for i, k in enumerate(keys):
            for v in vals[i]:
                c = [base_val(kk) for kk in keys]
                c[i] = v
                combos.append(tuple(c))
        uniq = []
        for c in combos:
            key = json.dumps([float(x) if isinstance(x, (int, float)) else x for x in c],
                             default=str)
            if key not in seen:
                seen.add(key); uniq.append(c)
        combos = uniq
    else:
        raise ValueError("sweep mode must be product or oat")
    for c in combos:
        d = dict(base)
        for k, v in zip(keys, c):
            if v is None:
                continue
            d[k] = v
        cases.append(d)
    return cases


def _worker(args):
    idx, ov, outdir, plot = args
    try:
        return export_case(idx, ov, outdir, plot)
    except Exception as e:  # keep the sweep going
        return {"case": f"C{idx:05d}", "error": repr(e), **{k: ov[k] for k in ov}}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--config", help="JSON file with {'base': {...}, 'sweep': {...}, 'sweep_mode': 'product'|'oat'}")
    ap.add_argument("--set", action="append", default=[], metavar="KEY=VALUE",
                    help="override a base parameter (repeatable)")
    ap.add_argument("--sweep", action="append", default=[], metavar="KEY=V1,V2,..",
                    help="sweep a parameter over a list (repeatable)")
    ap.add_argument("--sweep-mode", choices=["product", "oat"], default=None,
                    help="product = every combination (default); oat = one parameter at a time")
    ap.add_argument("--out", default="comtrade_out", help="output folder")
    ap.add_argument("--jobs", type=int, default=1, help="parallel worker processes")
    ap.add_argument("--plot", action="store_true", help="also save a PNG preview per case")
    ap.add_argument("--dry-run", action="store_true", help="list the cases only")
    ap.add_argument("--list-params", action="store_true")
    a = ap.parse_args(argv)

    if a.list_params:
        print("Parameters (defaults):")
        for k, v in DEFAULTS.items():
            print(f"  {k:22s} {v!r}")
        print("Aliases:", {k: v for k, v in ALIASES.items()})
        print("  fault_location_pct    -> fault_location_km as % of line length")
        print("Fault types:", ", ".join(FAULT_TYPES))
        print("Scenarios:")
        for k, v in SCENARIOS.items():
            print(f"  {k:24s} {v}")
        return 0

    base, sweep, mode = {}, {}, "product"
    if a.config:
        with open(a.config) as f:
            cfg = json.load(f)
        base.update(cfg.get("base", {}))
        sweep.update(cfg.get("sweep", {}))
        mode = cfg.get("sweep_mode", mode)
    for s in a.set:
        k, v = s.split("=", 1)
        base[k.strip()] = _parse_value(v)
    for s in a.sweep:
        k, v = s.split("=", 1)
        sweep[k.strip()] = [_parse_value(x) for x in v.split(",")]
    if a.sweep_mode:
        mode = a.sweep_mode
    cases = build_cases(base, sweep, mode)
    for c in cases:            # validate early
        resolve_params(c)
    print(f"{len(cases)} case(s); numba={'yes' if HAVE_NUMBA else 'NO (slow)'}")
    if a.dry_run:
        for i, c in enumerate(cases, 1):
            print(case_name(i, resolve_params(c)))
        return 0
    os.makedirs(a.out, exist_ok=True)
    with open(os.path.join(a.out, "run_config.json"), "w") as f:
        json.dump({"tool_version": __version__, "base": base, "sweep": sweep,
                   "sweep_mode": mode, "defaults": DEFAULTS}, f, indent=2)
    jobs = [(i, c, a.out, a.plot) for i, c in enumerate(cases, 1)]
    rows = []
    t0 = time.time()
    if a.jobs > 1 and len(jobs) > 1:
        import multiprocessing as mp
        with mp.get_context("spawn").Pool(a.jobs) as pool:
            for i, row in enumerate(pool.imap(_worker, jobs), 1):
                rows.append(row)
                print(f"[{i}/{len(jobs)}] {row.get('case')} {row.get('error', '')}", flush=True)
    else:
        for i, j in enumerate(jobs, 1):
            row = _worker(j)
            rows.append(row)
            print(f"[{i}/{len(jobs)}] {row.get('case')} {row.get('error', '')}", flush=True)
    keys = []
    for r in rows:
        for k in r:
            if k not in keys:
                keys.append(k)
    with open(os.path.join(a.out, "index.csv"), "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=keys)
        w.writeheader()
        w.writerows(rows)
    nerr = sum(1 for r in rows if "error" in r)
    print(f"done in {time.time() - t0:.1f} s, {len(rows) - nerr} ok, {nerr} failed -> {a.out}")
    return 1 if nerr else 0


if __name__ == "__main__":
    # run through the importable module so that numba's on-disk cache and the
    # multiprocessing workers always see the same module name
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import dcline_comtrade as _self
    sys.exit(_self.main())
