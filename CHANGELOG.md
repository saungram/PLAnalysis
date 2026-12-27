# Changelog

All notable changes to Parallel Line Analysis Studio are listed here. Versions follow the engine version
shown in the app header and in `dcline_comtrade.py --version`.

## [2.5.0] - 2026-12-27

### Added
- **Inter-circuit faults**: Faulted Circuit has a third choice, **Inter-circuit L1L2**, for Fault 1 and Fault 2.
  The fault joins one L1 phase to one L2 phase through Rf, without earth, with nine types: AA, AB, AC, BA, BB, BC,
  CA, CB and CC (first letter = L1 phase, second = L2 phase). Breakers on both circuits trip; with single-pole
  tripping each circuit opens only its faulted phase. The Network diagram draws the fault between the circuits.
  Case names get `-L1L2` (for example `C00001_AB-L1L2_60deg_...`).

### Changed
- **The fault type list follows the faulted circuit**: L1 and L2 share the usual 11 types, Inter-circuit L1L2 has its
  own 9. This applies to Fault 1, Fault 2 and the fault type sweep.
- **Faulted Circuit moved** to just before Fault Type in Fault 1 and Fault 2.

## [2.4.1] - 2026-12-27

### Fixed
- **Browser bar color in the light theme**: the browser or phone title bar now uses the header color (`#e3ded3`)
  instead of a cooler gray that was not part of the light palette. The dark theme is unchanged.

## [2.4.0] - 2026-12-26

### Added
- **Bottom navigation on phones**: on screens up to 900 px wide the tabs (Parameters, Network, Sweep & Export,
  Waveforms, TW & Phasor) form an icon bar at the bottom of the screen, clear of the iPhone home indicator.
- **Export result card**: when a ZIP is ready the Export panel shows its name and size with **Download** and,
  on phones and tablets, **Share / Save to Files**.

### Changed
- **Sweep & Export redesign**: each sweep condition is a card with an on/off switch and a count of the values
  it adds ("base case" when off). Export has a **Save to** choice (ZIP file or Folder), a large
  **Run and Export** button with the progress bar beside it, **Change Format** (opens the Recording section),
  and the log folded under **Export Log**.
- The PNG report also offers Share / Save on phones.

### Fixed
- **Export from the installed iPhone app did nothing**: iOS ignores file downloads in Home Screen apps. The
  ZIP is now handed to the iOS share sheet from the Share / Save to Files button.
- The steady-state phasor table no longer widens the page on narrow screens.

## [2.3.1] - 2026-12-26

### Added
- **Line voltage waveforms**: the Waveforms tab plots the phase-to-earth voltages VA, VB and VC on the line side of the L1 breaker, under the
  bus voltage, at each end shown (and in the PNG/PDF report). Shown for simulations; the recorded channels are
  unchanged.

## [2.3.0] - 2026-12-26

### Added
- **Playback bar** on the Waveforms tab: one cursor for a small network diagram (breaker poles A/B/C, active
  faults), the traces and a table of A/B/C current and line voltage at both ends. Drag the slider, click a
  trace, use ← / →, jump with event buttons (Prefault, Fault 1, Local Trip, Dead Time, Reclose ...), or press
  **Play** with a speed choice (1/1000 to 1/10). A note shows while phasors are settling after an event.
- **Unbalance readout** on the Network Prefault stage: I2/I1 and I0/I1 at each line end and V2/V1 at each bus.
- **Phase arrangement** in the Tower Geometry pop-up: L2 phase order relative to L1 (like phasing ABC/ABC,
  reverse phasing ABC/CBA and the other four orders).
- **Tower library** in the Tower Geometry pop-up: typical double-circuit towers for 132 kV (single Panther),
  220 kV (single Zebra), 400 kV (twin or quad Moose) and 500 kV (quad Bersimis). Dimensions are typical
  values for each voltage class, not a specific utility's design; conductor data are from ACSR data sheets.

### Changed
- The engine's stage splitting (`stageList`) is shared by the Network stages and the playback bar. The preview
  now also carries the line-side voltages and the parallel-line phase currents.

## [2.2.3] - 2026-12-26

### Changed
- **Tower geometry** defaults: the Transposed switch starts off (untransposed line) and two earth wires
  (Double, at x = ±6 m, 47 m high) are fitted. Direct Entry is still the default line data, and saved settings
  keep their own geometry.
- **Recording** is now the last group of the parameter panel, after Current Transformer, Voltage Transformer
  and Recorder. Help chapter 2 follows the same order.

## [2.2.2] - 2026-12-25

### Changed
- **Network, Prefault stage**: P (MW), Q (Mvar) and I are stacked at each end of each circuit, instead of P + jQ.
- **Bus voltage in pu** under each bus: one value with angle on the Prefault stage, VA, VB and VC on the later
  stages.

## [2.2.1] - 2026-12-25

### Changed
- **Network, Prefault stage**: shows the load flow as **P + jQ** (MVA) into each circuit at each end, and only
  what matters before the fault (no fault symbols, trip settings or phase currents).
- **Network**: the recorder boxes, signal lines and CT/VT symbols are removed from the diagram.

## [2.2.0] - 2026-12-25

### Added
- **Network stages**: arrow buttons on the Power System panel step through the stages of the case (Prefault,
  Fault 1, Fault 2, Local/Remote Trip, Dead Time, Fault Extinguished, Reclose, Re-Trip, Line Open). The
  diagram shows each stage's breaker positions and active faults. With breakers or a second fault, the stages
  come from a short background simulation (50 kHz, ideal CT/VT, one-cycle DFT before each event).
- **Current contributions** from each end: IA, IB and IC of both circuits at both ends, in short polar form,
  for the stage shown. A single open pole is marked "pole open".

### Changed
- Short joining words (and, of, the, at, to, in ...) are no longer capitalised in titles and labels.
- Network: the mutual-coupling symbol is removed. Only the line impedances Z1, Z0 and Z0M (Ω/km) are shown, on
  three lines; the other line data (length, B, G) are no longer on the diagram. P and Q are shown on the
  prefault stage.

## [2.1.7] - 2026-12-25

### Changed
- **Capitalisation**: every word is capitalised in headings, tabs, buttons, group and section titles, table
  headers and row groups, drop-down choices and diagram labels (for example "Steady-State Phasors", "Both
  Ends", "Parallel Circuit In Service"). Sentences, hints and notes are left as normal text. Units and symbols
  keep their case (kV, ms, fs, pu).
- **Network**: the zero-sequence coupling Z0M and B0M now sit in the line data line under the diagram, next to
  Z1, Z0, B1 and B0. The coupling symbol between the circuits is labelled "Mutual Coupling".
- **Steady-state phasor table**: the residual rows are always **IN** (neutral current of the protected line)
  and **INp** (neutral current of the parallel line), in that order, with no L1/L2 notes, whatever end or line
  is selected. Diagram titles are shorter (Prefault Bus V, Prefault Line V, Prefault Line I, ...).

## [2.1.6] - 2026-12-25

### Changed
- **CT Primary / CT Secondary** moved from Recording to the **Current Transformer** group, and **VT Primary /
  VT Secondary** to the **Voltage Transformer** group, each with the resulting ratio shown below (for example
  CT Ratio 2,000 : 1, VT Ratio 3,636.36 : 1) and in the group's summary line. Saved settings are unaffected.

## [2.1.5] - 2026-12-25

### Fixed
- An installed app (especially on a phone) could keep showing an older version. Phones usually resume the app
  instead of starting it again, and the app only looked for updates on a fresh start; a version downloaded
  earlier and waiting to be used was never offered. The app now checks for a new version whenever it comes back
  to the foreground and every 30 minutes, always asks the server (not the browser cache) for it, and offers
  any waiting version with **A new version is ready · Reload**.

## [2.1.4] - 2026-12-25

### Added
- **Steady-state phasors**: a **Protected line / Parallel line** selector beside Local / Remote / Both ends
  shows the voltages and currents of L1 or L2.
- **Line voltage** (line side of the breaker) diagrams and table rows, placed after the bus voltage. Each end
  now shows bus V, line V and line I, prefault and fault.

## [2.1.3] - 2026-12-25

Third round of tester feedback (Feature Tracker, columns D and E).

### Added
- **Help** rewritten as a manual with 10 numbered chapters and sub-chapters (getting started, every
  parameter group, network view, sweeps and export, waveforms, TW and phasor analysis, models and
  definitions, Python tools, changelog, about) and a contents list beside the text that follows your place.
- The full **changelog for every version** is now inside Help (chapter 9), built from this file.

### Changed
- **Light theme** uses warm paper tones with softer contrast (no pure white or pure black) to be easier on
  the eyes. The dark theme is unchanged.
- **Series compensation**: with Capacitors at None, the other settings are greyed out; with the MOV off,
  its protective level is greyed out.
- **Arc and high-impedance fault** section is hidden while Fault 1 and Fault 2 are both linear, shows only
  the settings of the model(s) in use, and separates Arc and HIF with a line when both are used.
- **Channels to record** is a grid with A, B, C and N columns and plain row names (Bus Voltage, Line
  Voltage, Line L1 Current, Line L2 Current, Fault Voltage, Fault Current, Capacitor Voltage, MOV Current).
  The channel names in the files are unchanged.
- **Instrument transformers and recorder** is split into three groups: **Current Transformer**, **Voltage
  Transformer** and **Recorder**. Settings that have no effect with the current choices are greyed out
  (saturating-CT data with an ideal CT, CVT data with an ideal VT, the filter cut-off with no filter, ADC full
  scale with the ADC off, the noise seed with no noise).
- Default station name is now **PLAS**.

## [2.1.2] - 2026-12-25

Second round of tester feedback (Feature Tracker, column E).

### Changed
- The parameter panel opens with only the section you last expanded (Base case the first time).
- Line group: "Line Data" uses the same label style as the other fields; **Line Model** is greyed out
  (constant parameter) while **Direct Entry** is selected and comes back to your choice with tower geometry;
  the "From tower geometry … Edit" note under the Zc / v line is gone (the Tower Geometry button reopens the
  pop-up).
- Base case: "Fault Location" (the hint below still says it is measured from the local end) sits beside
  **Switching Angle**; Fault 2's location sits beside its delay.

## [2.1.1] - 2026-12-24

Changes from the first round of tester feedback (Feature Tracker, column D).

### Changed
- Parameter labels capitalise each word (for example "Short-Circuit Power", "Fault Location (From Local End)").
- **Source Z0 X/R**: the local and remote sources each have an **X/R (Z0)** field next to **X/R (Z1)**.
  |Zs0| = |Zs1| × Z0/Z1, at the angle set by the Z0 X/R. New keys `local_xr0`, `remote_xr0` (sweep alias
  `source_xr0`). Settings saved before 2.1.1 have no Z0 X/R and use the Z1 X/R, as before.
- **Line group**: the "Line data from" list is replaced by two buttons beside Length, **Direct Entry** and
  **Tower Geometry**. G and B now sit side by side (G1 | B1, G0 | B0, G0M | B0M). The group always shows the
  positive- and zero-sequence characteristic impedance (Zc1, Zc0) and wave speed (v1, v0) at system frequency.
- **Tower geometry pop-up** (replaces the Tower geometry group): x / height table for A1 to C2, a
  **Transposed** switch, earth wires None / Single / Double with their own x / height, sub-conductors per
  bundle and bundle spacing for the earth wires as well as the phases, conductor data, sag and earth
  resistivity. Calculated Z1, Z0, Z0M, B1, B0, B0M, Zc and v update as you type; **Use Tower Geometry** fills
  the locked sequence fields, Cancel restores the previous data. New keys `geo_ew_bundle`,
  `geo_ew_bundle_spacing_m`.
- **Base case** now starts with Operation Scenario and Angle Reference, followed by a **Fault 1** and a
  **Fault 2** section. Fault 2 has an on/off switch (off by default) and its fields are hidden while it is
  off. The separate Second fault group is gone.
- Fault 2 has its own **fault model** (linear / arc / HIF) and **persistence** (permanent / transient).
  New keys `fault2_model`, `fault2_persistence` (default linear, permanent). Before 2.1.1 the second fault
  used the first fault's model and persistence.

## [2.1.0] - 2026-12-23

### Changed
- **Collapsible parameter panel** on computers. The left panel is hidden by default, leaving a narrow
  **Parameters** strip. Hovering over the strip for about 1.5 s, or clicking it, opens the panel over the
  content. It closes when the mouse leaves it, on a click elsewhere, or with Esc. A pin button in the panel
  header keeps it docked beside the content, and the choice is remembered. The strip turns red when a
  parameter has an error. Phones keep the Parameters tab.

## [2.0.0] - 2026-12-21

### Added
- **Frequency-dependent line model** (Line group, needs line data from tower geometry). Each mode's surge
  impedance and propagation function are fitted with real poles over 0.5 Hz to beyond the Nyquist frequency
  from Carson / Deri line constants at every frequency, and solved by recursive convolution (J. Marti type,
  constant real transformation). Works for transposed and untransposed lines, with breakers, faults and
  everything else. High-frequency ringing after a fault now dies out within a few milliseconds instead of
  about 100 ms, and wavefronts are attenuated and dispersed with distance.
- **`python/plas_cli.py`**: command-line tool that runs the app's engine in V8 (`pip install mini-racer`).
  Every app feature, byte-identical COMTRADE output, `settings.json` from the app, Monte Carlo sweeps and
  parallel jobs. `validate.py` now also checks the app engine against the independent Python engine.

This release completes the v2 feature set: TW analysis with the Bewley lattice, phasors over time, new fault
cases, breakers and auto-reclose, series compensation, channel picker, COMTRADE import, instrument
transformers, presets, share links, reports, Monte Carlo sweeps, tower geometry and the frequency-dependent
line.

## [1.9.0] - 2026-12-21

### Added
- **Line constants from tower geometry**: phase and earth-wire positions, sag, bundles, conductor and
  earth-wire data and earth resistivity. Earth return uses Carson's integral through Deri's complex depth,
  bundles their equivalent GMR and radius, and earth wires are removed by Kron reduction.
  - *Transposed*: the geometry gives the sequence data (R1, X1, R0, X0, R0M, X0M, B1, B0, B0M), which the
    panel shows and the model uses as before.
  - *Untransposed*: the full 6 × 6 matrices are decoupled exactly into six modes (generalised eigenproblem
    of L and the potential coefficients), so the unbalance of an untransposed line appears in the steady
    state and in the travelling waves. The modes table lists the six modal speeds and surge impedances.

## [1.8.0] - 2026-12-21

### Added
- **Presets**: nine example cases (series compensation, single-pole auto-reclose, cross-country, evolving,
  arcing and high-impedance faults, a realistic recorder) and your own named presets, kept in the browser.
- **Share link**: a link that opens the app with the current parameters and sweep. On a phone it opens the
  share sheet.
- **Share sheet for exports** on phones: the exported ZIP and the PNG report can be sent straight to Files,
  mail or a cloud drive.
- **Case report**: a PNG with the case summary, the diagram, the waveforms and the TW lattice with the
  location results, or the same report through the print dialog to save as PDF (on a light background).
- **Monte Carlo sweeps**: a set number of random cases with a seed. A numeric sweep is sampled uniformly
  between its lowest and highest value, and fault types and scenarios are picked from the ticked ones.

## [1.7.0] - 2026-12-21

### Added
- **Instrument transformers and recorder front end** (new parameter group, all off by default):
  - CT with a saturating core (IEEE PSRC-style excitation curve: saturation voltage, exponent S, burden,
    remanent flux), started from the prefault steady state.
  - Capacitor voltage transformer (divider capacitance, tuning reactor, intermediate transformer stray
    capacitance and burden), which gives the subsidence transient and removes travelling-wave detail.
  - Butterworth anti-alias filter (2nd or 4th order), recorder decimation, ADC resolution and full scale,
    and seeded white noise.
  - The waveforms, the COMTRADE export and the TW and phasor analysis all use the measured signals, so the
    effect on fault location can be studied directly. The settings are written to the header file.

## [1.6.0] - 2026-12-21

### Added
- **Open COMTRADE files** (1991, 1999, 2013; ASCII, binary, binary32, float32; `.cff` or `.cfg` + `.dat`).
  Values are scaled to primary, and secondary (S) channels are converted with the CT/VT ratios.
- Recorded channels can be drawn dashed over the simulation at either end, lined up on the trigger, with a
  time shift per record.
- **View recorded only** shows the records on their own, aligned on their time stamps, so the TW location,
  the Bewley lattice and the phasors over time can be run on recorded or previously exported events.

## [1.5.0] - 2026-12-21

### Added
- **Fault cases**: fault on L1 or L2; a second fault on either circuit with a delay, for cross-country and
  evolving faults; fault model linear, arcing (dynamic arc conductance) or high-impedance (Emanuel model with
  random variation); permanent or transient faults with a de-ionisation time.
- **Breakers and auto-reclose**: trip at the local end, remote end or both, three-pole or single-pole, with
  each pole opening at current zero; one-shot auto-reclose after a dead time, with re-trip and lockout when
  reclosing onto a fault.
- **Series compensation** at either or both ends, with MOV protection.
- **Channel picker**: record any of VA–VC, line-side VAl–VCl, IA–IC, IN, IAp–ICp, INp, fault-point voltages
  and currents, capacitor voltages and MOV currents. The default is still 3V + 3I + INp.
- Waveform view: extra channels are plotted, and breaker and fault events are marked and listed.
- The diagram shows the second fault, series capacitors, breaker trip times and auto-reclose.
- Events are written to the COMTRADE header file.

### Fixed
- After a breaker interrupted the last connection of a bus, the bus voltage showed a numerical oscillation
  (up to several hundred kV). Once a pole has moved, each bus now has 10 nF of stray capacitance and each
  source inductance a damping resistor, which gives a realistic recovery voltage. Cases without breaker
  operation are unchanged.
- Labels in the diagram and event labels on the plots no longer overlap. Events are numbered on the plots
  and listed below them.

### Notes
- Cases with no breaker operation give the same waveforms as 1.4.0.
- The Python command-line tool still covers the 1.4 feature set.

## [1.4.0] - 2026-12-21

### Added
- **TW & phasor analysis** tab.
  - Travelling-wave extraction from the simulated currents or voltages: Clarke α, β or 0 component (or the
    stronger aerial component), incremental quantity, then a differentiator-smoother or an undecimated db4
    wavelet detail (levels 1 to 3).
  - Arrival detection with noise- and peak-relative thresholds and sub-sample (parabolic) peak timing.
  - **Bewley lattice diagram** for the faulted circuit, with the extracted local and remote TWs drawn along
    the lattice's time axis, detected arrivals linked to the buses, and the theoretical arrivals marked.
  - **Double-ended** location d = (L + v(tL − tR))/2 and **single-ended** location at each end, with both
    readings (fault reflection or far-bus reflection) and a selectable rule to choose between them.
  - Table of detected arrivals matched to lattice paths, with timing differences.
- **Phasors over time**: full- or half-cycle sliding DFT of V, I, IN and INp at either end.

## [1.3.2] - 2026-12-21

### Fixed
- Invalid parameters were accepted silently and could draw `NaN` in the diagram or run an impossible case:
  zero or negative line length, frequency, MVA, duration or fault resistance, a fault location off the line,
  100 % prefault, B0M ≥ B0 and sampling rates outside 1 kHz to 10 MHz. They are now rejected with a clear
  message in the parameter panel and on the Network tab, and Run is disabled. The Python tool checks the same.
- A malformed sweep range such as `0:30:` was read as a single value. It is now reported as an error.
- The waveform view kept showing an old simulation after the parameters changed. It now says so and offers
  **Simulate again**.
- Waveforms could not be zoomed on touch screens. Swipe sideways across a plot to zoom.
- Tablet widths showed the phasor diagrams two per row at a very large size. They are four per row again.

### Changed
- The Waveforms tab simulates the selected case automatically the first time it is opened.
- Larger touch targets on phones and tablets (buttons, toggles, check boxes). Sweep labels are clickable.

## [1.3.1] - 2026-12-21

### Added
- Fixed app ID `io.github.saungram.plas` in the web app manifest, so the installed app keeps one identity
  across updates. Shown in Help.

### Changed
- Steady-state table shows each phasor in short polar form, for example `2.34 kA ∠−45.0°`, with
  automatic A/kA and V/kV units.

## [1.3.0] - 2026-12-21

### Added
- **Installable offline app** (PWA) for Windows, macOS, Linux, Android, iPhone and iPad: web app manifest,
  app icons, a service worker that stores everything on the device, an **Install** button, an "Offline ready"
  indicator, and an update prompt when a new version is published.
- Phone and tablet layout, with a **Parameters** tab on narrow screens.
- Steady-state phasors and the V/I table can show the **local end, the remote end, or both** side by side.
- Waveforms can show the local end, the remote end, or **both side by side**, on shared scales with one zoom.
- Source **Z1 and Z0** (Ω) shown on the single-line diagram.

### Changed
- Default COMTRADE layout is now the **single `.cff` file** (C37.111-2013).
- **Both line ends** are recorded by default.
- Redesigned interface: flat, quieter styling with one accent colour, a sidebar for parameters, unit suffixes
  inside the fields, and a new icon (two buses, two circuits and a travelling wave).
- Shorter single-line diagram. Sources no longer show an earth symbol.
- The fault-point current row shows 0 before the fault, instead of a meaningless value.

## [1.2.0] - 2026-12-21

### Added
- Renamed the app to **Parallel Line Analysis Studio**, with a new icon and favicon.
- Help dialog, opened with the **?** button in the header.
- Icon-only theme toggle: a sun shows in the dark theme, a moon in the light theme.
- Line shunt (leakage) conductance G1, G0 and G0M (µS/km), lumped as G/2 at each section end.
- COMTRADE **IEEE C37.111-2013** output, now the default, with a choice of the 1999 revision.
- **Single `.cff` file** layout (2013 combined CFG, INF, HDR and DAT). The HDR section records the case parameters.
- Line-mode table now shows shunt conductance.

### Changed
- Default COMTRADE data format is now **ASCII**. ASCII values use the full ±99998 range.
- New default line data: R0 = 0.20 Ω/km, R0M = 0.10 Ω/km, B1 = 5 µS/km, B0 = 3 µS/km, B0M = 2 µS/km,
  G1 = G0 = 0.1 µS/km, G0M = 0. All modes now travel at about 281,000 km/s, and no modal resistance is negative.
- A channel that is numerically zero (for example INp of an isolated parallel line) is now written as exact zeros.

### Fixed
- Export to a folder failed on Windows with "Name is not allowed". Chrome and Edge block web pages from
  creating `.cfg` files. The app now tests the folder first. It then uses upper-case `.CFG/.DAT` names, or
  falls back to a ZIP download. The `.cff` layout always writes straight into the folder.

## [1.1.0] - 2026-12-21

### Added
- Redesigned interface with dark (default) and light themes, and tabs for Network, Sweep & export, and Waveforms.
- Live single-line diagram with parameters, prefault power flow, fault and recorders.
- Steady-state prefault and fault phasor diagrams, and a V/I table for either line end.
- Choice of the 7th channel: **INp** (parallel line residual current) or **IN** (faulted line residual current).

### Changed
- Defaults: B0M = 1.5 µS/km, source X/R = 10, fault location 30 %.

## [1.0.0] - 2026-12-21

### Added
- Double-circuit travelling-wave (Bergeron) fault simulator with phasor-exact initialisation.
- Sweeps of fault type, switching angle, operating scenario, fault resistance, source strength and fault location.
- COMTRADE export (1999 ASCII/binary; 2013 binary32/float32) at up to 2 MHz, from a single-file browser app
  and a Python command-line tool that give matching results.
- Validation suite: steady state, post-fault phasors, stability, travelling-wave arrival times and COMTRADE read-back.
