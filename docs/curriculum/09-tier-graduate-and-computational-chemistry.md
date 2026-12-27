# Tier 9: Graduate & Computational Chemistry — Force-Field Auditing & Benchmarks

**Target Audience:** M.S. / Ph.D. students in Computational Chemistry, Molecular Dynamics, and Materials Science.  
**Default Toolbar Preset:** `research (All Controls, NVE/BAOAB, Seed Lock, Telemetry/CSV Export, Fidelity Suite)`  
**Pedagogical / Scientific Goal:** Treat QAS as a transparent, hackable browser MD laboratory where every potential term, cutoff, and conservation law can be inspected, exported, and benchmarked against literature.

---

## T09-S01: Zero-Override Global Parameter Consistency Audit

- **QAS Readiness:** `Ready (`scripts/validate/` + `docs/fidelity/`)`
- **User Story:** As a grad student evaluating QAS, I want to run a single CLI or browser gate confirming that all 40+ catalog scenes use the exact same element/force-field parameters from `realism.v1.json`.
- **Touch / Control Flow:** Run `npm run check` / `scripts/final/gates.js` and inspect the unified fidelity matrix.
- **Chemist's Verification Criterion:** Zero per-scene force-field overrides; any parameter change must improve or preserve the entire multi-scene benchmark suite.

## T09-S02: WASM vs. Reference Worker Bit-Parity Verification

- **QAS Readiness:** `Ready (`scripts/parity/`)`
- **User Story:** As a computational scientist, I want to verify that the Rust/WASM kernel produces identical trajectories and reaction outcomes across platforms and browsers for a fixed seed.
- **Touch / Control Flow:** Run `scripts/parity/experiments.test.js` and compare trajectory hashes.
- **Chemist's Verification Criterion:** Deterministic PRNG + `libm` transcendentals keep trajectory divergence within strict floating-point bounds.

## T09-S03: Export Full Trajectory (XYZ / ExtXYZ) & Energy Ledger (CSV)

- **QAS Readiness:** `Engine Needed (browser download button)`
- **User Story:** As a grad student, I want to run a 20,000-step reactive trajectory in the browser and download an ExtXYZ trajectory + CSV energy/charge ledger to analyze in OVITO, VMD, or Python/ASE.
- **Touch / Control Flow:** Click Export CSV/XYZ in Research toolbar after running a seeded simulation.
- **Chemist's Verification Criterion:** Exported coordinates (Å), velocities, partial charges, and potential/kinetic energies parse cleanly in standard MD tools (ASE/OVITO).

## T09-S04: Electrostatics Cutoff & Summation Benchmark (DSF vs. Ewald)

- **QAS Readiness:** `Ready (`docs/fidelity/polarity-*-20261127.md`)`
- **User Story:** As an MD researcher, I want to compare Damped Shifted Force (DSF) against Ewald summation on ionic crystals and polar liquids to quantify energy drift and dipole accuracy.
- **Touch / Control Flow:** Toggle or benchmark DSF vs Ewald via fidelity harness on `nacl_crystal` and `water_liquid`.
- **Chemist's Verification Criterion:** Energy conservation and lattice energy agree within documented cutoff tolerance.

## T09-S05: Multi-Seed Reaction Yield Statistics (Stochastic Convergence)

- **QAS Readiness:** `Ready (`scripts/sweep/`)`
- **User Story:** As a kinetics researcher, I want to run 20 seeds of `knallgas_3d_ign` or `nh3_hcl` in parallel (CLI or Web Worker pool) to compute mean product yield and variance instead of trusting one lucky animation.
- **Touch / Control Flow:** Run `scripts/sweep/run.js` over seeds 0..19; inspect JSONL/CSV summary.
- **Chemist's Verification Criterion:** Yield statistics report mean, standard deviation, and fraction of seeds passing stoichiometric thresholds (e.g. T24, T47).

## T09-S06: Potential Energy Surface (PES) 1D/2D Scan Tool

- **QAS Readiness:** `Engine Needed (constrained coordinate scan)`
- **User Story:** As a grad student, I want to freeze two atoms at a series of distances $r$ (or scan a 3-atom collinear LEPS exchange $r_{AB}, r_{BC}$) and plot the exact kernel potential energy $V(r)$ and force $-dV/dr$.
- **Touch / Control Flow:** Select 2 or 3 atoms → Run PES Scan → inspect $V(r)$ curve and compare numeric finite-difference force vs analytical force.
- **Chemist's Verification Criterion:** Analytical forces match $-\nabla V$ to $< 10^{-5}$ eV/Å everywhere, proving conservative force-field derivatives (no hidden discontinuities).

## T09-S07: Force-Field Component Decomposition Inspector

- **QAS Readiness:** `Engine Needed (per-term energy/force breakdown)`
- **User Story:** As a force-field developer, I want to click any atom and see its instantaneous force broken down by Morse/covalent, LJ/D3 dispersion, Electrostatics, ReaxFF overcoordination, LEPS, and VSEPR angle terms.
- **Touch / Control Flow:** Inspector (Research mode): expand 'Force Breakdown' vector table on selected atom.
- **Chemist's Verification Criterion:** Vector sum of all individual force components equals the exact net force applied by the BAOAB integrator.

## T09-S08: Custom Initial Geometry Import (XYZ / CIF / SMILES)

- **QAS Readiness:** `Engine Needed (client-side XYZ/SMILES loader)`
- **User Story:** As a grad student, I want to drag-and-drop an `.xyz` file from Gaussian/ORCA/ASE onto the QAS canvas and immediately relax or heat it with the unified kernel.
- **Touch / Control Flow:** Drop `.xyz` onto canvas → auto-converts to `qas.env.v1` initialState → run minimization or MD.
- **Chemist's Verification Criterion:** Preserves exact coordinates and species; rejects unsupported elements with an explicit warning rather than silent fallback.

## T09-S09: Barostat / NPT Ensemble Exploration

- **QAS Readiness:** `Engine Needed (Monte Carlo or Berendsen/Parrinello-Rahman barostat)`
- **User Story:** As a condensed-matter student, I want to hold pressure constant at 1 atm or 10 GPa while heating an ionic crystal or water box so I can observe thermal expansion and pressure-induced phase shifts.
- **Touch / Control Flow:** Set target pressure in Chamber controls; monitor box volume $V(t)$ and density $\rho(t)$.
- **Chemist's Verification Criterion:** Equilibrium liquid water density near 300 K / 1 atm stays physically reasonable without box collapse or explosion.

## T09-S10: Thermostat Artifact Check (Flying Ice Cube & Equipartition)

- **QAS Readiness:** `Ready (`scripts/diag/`+ BAOAB)`
- **User Story:** As an MD specialist, I want to verify that the BAOAB Langevin thermostat satisfies equipartition across translational, rotational, and vibrational degrees of freedom without the 'flying ice cube' artifact.
- **Touch / Control Flow:** Inspect per-species and per-mode kinetic temperatures in a mixed-mass system (`nh3_hcl` or `isotope_ch4`).
- **Chemist's Verification Criterion:** At equilibrium, light (H) and heavy (Cl, O, N) atoms converge to the same mean kinetic temperature $T_{\text{bath}}$.
