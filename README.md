# Parallel Line Analysis Studio

**Live app: https://saungram.github.io/PLAnalysis/**

Parallel Line Analysis Studio simulates faults on a double-circuit (parallel) transmission line with a
travelling-wave line model. It exports **COMTRADE** records sampled at up to **2 MHz**, either one case or
many cases swept over fault type, switching angle, operating scenario, fault resistance, source strength and
fault location.

It runs entirely on your device and nothing is uploaded. It **installs as an offline app** on Windows, macOS,
Linux, Android, iPhone and iPad, and also works from a downloaded copy of `index.html`. The same model is
available as a Python command-line tool for scripted batch runs.

![Network and steady-state view (dark theme)](docs/screenshot-dark.png)

## Features

* **Network view**: a live single-line diagram with every parameter, including source Z1 and Z0, the prefault
  power flow, the fault, the breakers and CTs, and the recorders. It also shows prefault and sustained-fault
  phasor diagrams and a V/I table (VA–VC, IA–IC, IN, INp, fault current) for the local end, the remote end,
  or both side by side, plus modal speeds, surge impedances and travel times.
* **Sweeps**: fault type (AG … ABCG), switching angle, scenario (parallel line in service, out of service and
  earthed, out of service and isolated), Rf, source MVA, fault location, and any other parameter through JSON.
  Run every combination or one condition at a time.
* **Waveform preview**: V, I, IN and INp at the local end, the remote end, or both side by side on shared
  scales, with zoom down to single samples for travelling-wave work.
* **COMTRADE export**: IEEE C37.111-**2013** (default) or 1999, in ASCII (default), binary16, binary32 or
  float32, as a single `.cff` file (default) or a `.cfg`/`.dat` pair, for both line ends by default. Every
  export includes `index.csv` and `settings.json`.
* **Channels**: VA, VB, VC, IA, IB, IC of the recorded circuit (L1) and INp (parallel line residual) by default.
  A channel picker adds IN, the parallel-line phase currents, line-side voltages, fault-point voltages and
  currents, series-capacitor voltages and MOV currents.
* **Fault cases**: faults on L1 or L2; a second fault on either circuit for cross-country or evolving faults;
  linear, arcing (dynamic arc model) or high-impedance (Emanuel model) faults; permanent or transient faults.
* **Breakers and auto-reclose**: three- or single-pole tripping at either or both ends, poles opening at
  current zero, one-shot auto-reclose with re-trip and lockout when the fault is still there. Every operation
  is listed in the waveform view and in the COMTRADE header file.
* **Series compensation** at either or both line ends, with MOV protection.
* **Line constants from tower geometry** (Carson / Deri complex depth, bundles, earth wires), for a
  transposed line (gives the sequence data) or an untransposed line (full 6 × 6 modal model), and an
  optional **frequency-dependent line model** with realistic attenuation and dispersion of travelling waves.
* **Convenience**: example and named presets, share links, Monte Carlo sweeps, PNG or PDF case reports, and
  the phone share sheet for exports.
* **Instrument transformers**: saturating CT, CVT, anti-alias filter, recorder decimation, ADC quantisation
  and noise, applied to the preview, the export and the analysis (separate Current Transformer, Voltage
  Transformer and Recorder groups; settings with no effect are greyed out).
* **Recorded COMTRADE files**: open .cff or .cfg/.dat files (1991/1999/2013, any data format), overlay them on
  the simulation, or view and analyse them on their own.
* **TW & phasor analysis**: travelling-wave extraction (Clarke components, incremental quantities,
  differentiator-smoother or db4 wavelet), arrival detection, a **Bewley lattice diagram** with the extracted
  local and remote TWs drawn along its time axis, double-ended and single-ended fault location, and sliding
  DFT phasors over time.
* Dark theme by default, with a softer warm-paper light theme, a full manual with chapters and the
  complete changelog under Help (?), and a layout that works on phones. Cases run in parallel on all
  CPU cores in Web Workers.

![Waveforms at both ends](docs/screenshot-waveforms.png)

## Default system

| | |
|---|---|
| System | 400 kV, 50 Hz, ABC |
| Local source | 1.00 pu ∠0°, 5000 MVA, Z0/Z1 = 1, X/R = 10 |
| Remote source | 1.05 pu ∠−15°, 5000 MVA, Z0/Z1 = 1, X/R = 10 |
| Line | 100 km; Z1 = 0.015 + j0.25, Z0 = 0.20 + j0.75, Z0M = 0.10 + j0.50 Ω/km |
| Line shunt | B1 = 5, B0 = 3, B0M = 2 µS/km; G1 = 0.1, G0 = 0.1, G0M = 0 µS/km |
| Fault | AG, 0 Ω, 30 km (30 %) from the local end, 60° switching angle, parallel line in service |
| Record | Both ends, 200 ms, 30 % prefault, 200 kHz, COMTRADE 2013 ASCII single `.cff`, channels 3V + 3I + INp |

The shunt conductance default of 0.1 µS/km matches the PSCAD/EMTDC default (1×10⁻⁷ S/km). Published
EMTP defaults and measurements range from about 10⁻¹² to 10⁻⁷ S/km. With these defaults all line modes
travel at about 281,000 km/s.

## Installing for offline use

| Device | How |
|---|---|
| Windows, macOS, Linux (Edge or Chrome) | Open the live app and press **Install** in the header, or the install icon in the address bar. |
| Android (Chrome) | Press **Install**, or menu ⋮ → *Install app* / *Add to Home screen*. |
| iPhone, iPad (Safari) | Share → *Add to Home Screen*. |

The installed app's ID is `io.github.saungram.plas`. The app then opens in its own window and works with no internet connection ("Offline ready" shows in the
header). A service worker (`sw.js`) stores the page and icons on the device. When a new version is published,
it downloads in the background the next time you are online, and the app offers a reload.

## Using the web app

1. Open https://saungram.github.io/PLAnalysis/ (or the installed app).
2. Set the system, sources, line, base case and recording in the left panel (the **Parameters** tab on a phone).
   In the Line group, **Direct Entry** uses typed sequence data and **Tower Geometry** opens a pop-up that
   calculates it from the tower (transposed or not, one or two earth wires, bundles). Fault 2 is switched on
   in the Base case group.
   On a computer the panel is hidden by default: hover over the **Parameters** strip for about 1.5 s or click it
   to open the panel, and use the pin button to keep it open.
3. Check the **Network** tab.
4. Under **Sweep & export**, tick the conditions to sweep. Lists accept `0, 30, 60` or `start:step:end`.
5. Preview any case in **Waveforms**.
6. Choose an output folder, or download a ZIP, and press **Run and export**. Phones and Firefox always
   download a ZIP.

The **?** button in the header opens the built-in help.

### Windows note on `.cfg` files

Chrome and Edge on Windows do not let web pages create files ending in `.cfg` inside a folder
([Chromium issue 380857453](https://issues.chromium.org/issues/380857453)). When exporting to a folder, the
app first tries upper-case `.CFG`/`.DAT` names. If those are also blocked, it downloads the files as a ZIP
instead. The default **Single .cff file** layout (COMTRADE 2013) is not affected and always writes straight
into the folder.

## Python command-line tool

`python/plas_cli.py` runs the app's own engine (`src/engine.js`) in V8 through the `mini-racer` package, so it
has every feature of the app and writes byte-identical COMTRADE files. It reads the `settings.json` the app
saves, and supports Monte Carlo sweeps and parallel jobs.

```bash
pip install mini-racer
python python/plas_cli.py --out out_default                               # default case
python python/plas_cli.py --config settings.json --jobs 4                 # settings saved by the app
python python/plas_cli.py --sweep fault_type=AG,BC,ABCG --set line_input=geometry_transposed \
       --set line_model=fd --set sampling_rate_hz=2000000 --out tw_fd_2MHz
python python/plas_cli.py --sweep fault_resistance=0,100 --sweep fault_location_km=5,95 \
       --sweep-mode montecarlo --mc-cases 500 --mc-seed 7 --out mc
python python/plas_cli.py --list-params
```

`python/dcline_comtrade.py` is an independent NumPy/Numba implementation of the constant-parameter model (the
1.4 feature set). `python/validate.py` checks it against theory (phasors, travel times, energy) and checks the
app engine against it sample for sample.

```bash
pip install -r python/requirements.txt
python python/validate.py
```

## Model

* Both circuits form one 6-conductor, constant-parameter Bergeron line with EMTP lumped losses (R/4, R/2, R/4).
  A constant real orthogonal transformation decouples it exactly into a common ground mode
  (Z0+Z0M, B0−B0M), an inter-circuit mode (Z0−Z0M, B0+B0M) and four aerial modes (Z1, B1). Shunt
  conductance is lumped as G/2 at each end of each section.
* The line is split at the fault point, so the mutual coupling is kept on both sides of the fault.
* Each source is an EMF behind a coupled R-L impedance (Z1 from the short-circuit MVA and X/R, Z0 from Z0/Z1).
* Integration is trapezoidal with a time step of 1/fs, or finer with oversampling. The model starts from an
  exact phasor steady state, so the prefault record is clean from the first sample.
* **Switching angle**: the prefault voltage of the reference phase, written Vpk·sin(ωt+θ), has θ equal to the
  set angle at the fault instant. 0° is a positive-going zero crossing and 90° is the positive peak.
* **Fault resistance**: for ground faults, Rf runs from the star point to earth. For phase faults, Rf is the
  phase-to-phase loop resistance.
* Breakers are per-phase switches that open at current zero. Once a pole has moved, each bus gets 10 nF of
  stray capacitance and each source inductance a parallel damping resistor, so a bus left with no line
  connected shows a realistic recovery voltage. Cases without breaker operation are unchanged.
* Arcing and high-impedance faults and MOVs are solved with the compensation method (Newton iteration on the
  nonlinear branches at each time step).
* **Frequency-dependent line** (needs tower geometry): a modal model of the J. Marti type. For each mode the
  surge impedance Zc(s) and the propagation function A(s) = e^(−γℓ) are fitted with fixed real poles from
  0.5 Hz to beyond the Nyquist frequency (least squares, A with a delay taken at the top of the band), using
  Carson / Deri earth return at each frequency, and solved by recursive convolution. The transformation is
  the constant real one of the line model.
* With the constant-parameter model the line constants are fixed at the system frequency, so wavefronts are
  sharp and high-frequency ringing decays more slowly than on a real line. Use the frequency-dependent model
  for realistic attenuation and dispersion.

## Validation

`python/validate.py` runs 45 checks:

* The prefault waveform matches the phasor steady state with an error below 1e-5.
* The post-fault 50 Hz phasors from 1 s runs match an independent phasor short-circuit solution with an
  error below 1e-5, across the fault types, Rf values, all three scenarios and fault locations.
* No growth over 1 s.
* The lumped-loss line agrees with the exact distributed line at 50 Hz to within 2e-4.
* At 2 MHz, the first travelling-wave arrival is within half a sample of d/v.
* Every COMTRADE variant reads back correctly in the [`comtrade`](https://pypi.org/project/comtrade/) package.

## Repository layout

```
index.html            the app (built single file, served by GitHub Pages)
sw.js                 offline service worker (built)
manifest.webmanifest  install metadata; icons/ holds the app icons
src/engine.js         simulation engine and COMTRADE writer (browser, Web Worker, Node)
src/app.js            user interface
src/template.html     page layout and styles
src/sw.template.js    service worker source
src/build.py          python src/build.py  ->  regenerates index.html and sw.js
python/               command-line tool, validation, example sweep configs
docs/                 screenshots
CHANGELOG.md          release notes
```

After editing anything in `src/`, run `python src/build.py` and commit the regenerated `index.html` and `sw.js`.
