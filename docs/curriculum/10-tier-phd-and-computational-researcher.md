# Tier 10: Ph.D. & Chemistry Professor — Pre-Lab Hypothesis & Thesis Prototyping

**Target Audience:** Chemistry professors, principal investigators, and Ph.D. candidates prototyping hypotheses before running DFT/ab-initio clusters or wet-lab experiments.  
**Default Toolbar Preset:** `research+ (Custom Plugin/WASM Kernel Hook, Umbrella/Steered MD, Export, Paper-Ready Embeds)`  
**Pedagogical / Scientific Goal:** Bridge interactive browser intuition with real research workflows: steered MD prototyping, ab-initio handoff, reproducible paper figures, and honest boundaries between classical reactive MD and quantum chemistry.

---

## T10-S01: Interactive Steered MD (SMD) to Discover Transition-State Guesses

- **QAS Readiness:** `Config-Only (Hand Trap + Export Snapshot)`
- **User Story:** As a Ph.D. candidate preparing a DFT nudged-elastic-band (NEB) calculation, I want to manually pull two reactants along a candidate reaction coordinate with the Hand trap, feel the steric/electrostatic resistance, and export 10 intermediate `.xyz` frames as initial NEB guesses.
- **Touch / Control Flow:** Drag reactants slowly across barrier → click 'Capture Frame' at intervals → export multi-frame `.xyz` for ORCA/VASP.
- **Chemist's Verification Criterion:** Exported path is sterically clash-free with physically plausible bond lengths, cutting downstream DFT NEB convergence cycles.

## T10-S02: Rapid Pre-Lab Solvent Screening (Polar vs. Nonpolar Micro-Environment)

- **QAS Readiness:** `Config-Only (`qas.env.v1`solvent templates)`
- **User Story:** As a professor planning a synthesis demo, I want to drop my substrate into 3 different solvent boxes (vacuum, water, nonpolar alkane) and observe how solvation shell polarity changes ion-pair stability.
- **Touch / Control Flow:** Swap solvent template in `qas.env.v1`, run 5000 steps, compare ion-pair separation distribution.
- **Chemist's Verification Criterion:** Dielectric screening and H-bonding qualitatively reproduce solvent-dependent stabilization without per-reaction tuning.

## T10-S03: Honest Applicability Domain & Unsupported-Element Guardrails

- **QAS Readiness:** `Ready (explicit 'Unsupported element (shown as inert)' banner)`
- **User Story:** As a chemistry professor evaluating QAS for my group, I want the engine to explicitly flag any element, oxidation state, or quantum effect (e.g., transition-metal d-orbital catalysis, spontaneous fission, tunneling) that lies outside its calibrated domain.
- **Touch / Control Flow:** Place an unparameterized element (e.g., Fm or Zr in chemistry mode); observe explicit 'Unsupported element (shown as inert)' banner.
- **Chemist's Verification Criterion:** Zero silent hallucination of uncalibrated chemistry; every approximation is surfaced with literature citations.

## T10-S04: Reproducible Interactive Paper Figures (DOI-Ready JSON Config)

- **QAS Readiness:** `Engine Needed (`qas.env.v1`+ versioned kernel lock)`
- **User Story:** As a journal author, I want to publish a `qas.env.v1` JSON in my paper's Supplemental Information that links to a pinned QAS release so reviewers can rotate, step, and poke my exact molecular mechanism in their browser.
- **Touch / Control Flow:** Pin `schemaVersion` + `kernelVersion` + `seed` in SI JSON; link `https://qas.tn42.com/v1.0/?env=...`.
- **Chemist's Verification Criterion:** Any reviewer on any OS reproduces the exact trajectory and figure metrics from the pinned WASM release.

## T10-S05: Pluggable Quantum / MLIP Backend Bridge (WebGPU / Local Server)

- **QAS Readiness:** `Engine Needed (external force-provider WebSocket/WebGPU hook)`
- **User Story:** As a computational chemistry professor, I want to swap QAS's classical reactive force field for a lightweight ML interatomic potential (e.g., ANI / MACE / Orb in WebGPU or local Python server) while keeping QAS's multitouch UI and orbital visualizer.
- **Touch / Control Flow:** Configure external force-provider endpoint in Research settings; QAS sends positions and renders returned forces + energies live.
- **Chemist's Verification Criterion:** Clean separation between physics kernel trait and UI/renderer allows dropping in higher-level quantum/MLIP engines without rewriting UI.

## T10-S06: Free-Energy Profile via Umbrella Sampling / Jarzynski Work

- **QAS Readiness:** `Engine Needed (harmonic bias logger + WHAM export)`
- **User Story:** As a Ph.D. researcher, I want to drag a bond or ion pair across a reaction coordinate 20 times at constant pull velocity and export the work $W$ vs. coordinate $\xi$ curves to estimate $\Delta G$ via Jarzynski equality.
- **Touch / Control Flow:** Run scripted constant-velocity trap pull via `qas.env.v1` or CLI sweep; export $(t, \xi, F_{\text{trap}}, W)$ CSV.
- **Chemist's Verification Criterion:** Trap force is recorded exact to machine precision at every step, enabling valid nonequilibrium work analysis.

## T10-S07: Surface Catalysis & Adsorption Slab Prototyping

- **QAS Readiness:** `Engine Needed (fixed-layer slab boundary + metal surface params)`
- **User Story:** As a catalysis researcher, I want to freeze the bottom two layers of a crystal slab, leave the top layer mobile, and test gas-phase molecule adsorption vs. desorption across temperatures.
- **Touch / Control Flow:** Mark slab bottom atoms `fixed: true` in `qas.env.v1`; sweep $T$ and measure surface residence times.
- **Chemist's Verification Criterion:** Fixed atoms exert exact conservative forces on mobile adsorbate atoms without absorbing kinetic energy.

## T10-S08: High-Temperature Pyrolysis & Radical Network Discovery

- **QAS Readiness:** `Config-Only (`methane_burn_3d`/ hydrocarbons at 2500 K)`
- **User Story:** As a combustion chemist, I want to heat a fuel/oxidizer mixture to 2500 K in a periodic box and export the full time-series of every transient radical intermediate (OH•, HO2•, CH3•, CO) detected by bond-order graphs.
- **Touch / Control Flow:** Run high-$T$ seeded trajectory; export Species time-series JSON.
- **Chemist's Verification Criterion:** Species graph tracks transient radical lifetimes and elementary pathway frequencies without pre-defined reaction lists.

## T10-S09: Custom Force-Field Parameter Sandbox (Isolated Research Fork)

- **QAS Readiness:** `Engine Needed (explicit 'Experimental Override' watermark mode)`
- **User Story:** As a force-field Ph.D. student fitting a new element pair (e.g., B–N or Si–O), I want an explicitly watermarked 'Custom Parameter Lab' mode where I can test candidate Morse/SQE parameters live and export a PR-ready diff for `realism.v1.json`.
- **Touch / Control Flow:** Enable Research Parameter Editor (triggers visible 'CUSTOM PARAMS — NOT CANONICAL' watermark) → test → export JSON patch.
- **Chemist's Verification Criterion:** Keeps canonical scenes 100% pure while giving researchers a safe, clearly labeled sandbox for parameter fitting.

## T10-S10: Graduate Seminar Live 'Break the Simulation' Stress Test

- **QAS Readiness:** `Ready (all tools +`PHYSICS_CONTRACT.md`)`
- **User Story:** As a chemistry professor introducing QAS to my department, I want to let colleagues try to break the physics live—dragging arbitrary elements, extreme temperatures, and edge-case stoichiometries—and inspect whether failures are honest scope limits or real bugs to file as GitHub issues.
- **Touch / Control Flow:** Open full Research mode + 'Report Physics Discrepancy' button that attaches current `qas.env.v1` snapshot + seed to a GitHub issue template.
- **Chemist's Verification Criterion:** Turns every skeptical chemist's critique into a reproducible, seeded test case for `scripts/validate/` and `docs/fidelity/`.
