# Implementation Plan: Realism Expansion

## Overview

The work runs in this order, with a checkpoint after each phase:

1. Setup: confirm and fix the R1 build-toolchain issue, record start-of-feature hashes for every scene × preset, and add the shared infrastructure (Random_Streams, Reference_Dataset schema extension, Rate_Estimator, Fidelity `--phase`, `traj` detail, metrics, Path_Profile, ignition kinds, registry phase files).
2. Phase A: Lab_Experiments T24 (`knallgas_3d_ign`), T27–T41, plus T12 and T18, and the G36 diagnosis. Two physics candidates: `leps-oh` and the spin–orbit preset `so-quench` with T66.
3. Phase B: force-defect presets (G15, G17, G18, G19, G37), Electrostatics_Solver (bare, DSF, Ewald, G16), Charge_Model (split-charge equilibration on BO_Graph edges with the Verstraelen HSTF parameters, task 5.33; the cutoff CG port of EEQBC as a second, full-element Charge_Model, task 5.34; plain QEq kept as a reference preset), T42–T48, T67, and a re-run of deferred Phase A tests.
4. Phase C: scene-load Atom_Capacity up to 4096 atoms, generated Nuclide/Element tables, Atom_Composition, Composition_API, Energy_Ledger, electron transfer, Decay_Engine, Particle_Transport, T49–T53.
5. Phase D: ZPE reporting, Feynman–Hibbs tunneling, rare-event rates, T56–T58, and the Secondary_Target_Test T65.
6. Extras (optional): T54, T55, T59–T64, and dynamic (extended-Lagrangian) charges `sqe-xl` (task 11.10).

Languages follow the design: Rust in `wasm-kernel/` (tests with `proptest`) and JavaScript ES modules in `scripts/` and `src/` (tests with `node --test` + `fast-check`, browser tests with web-test-runner). Every JS file added or changed passes `node scripts/spec.js all` (≤ 150 lines, `#` import aliases; worker-scope files use relative imports) (Req 10.1).

**Presets-first, fold-on-accept (every physics task, Req 2).** A physics change is added as a new `KernelConfig` in `wasm-kernel/src/physics/config.rs` built as `{ name, <fields>, ..BASELINE }`; `BASELINE`, `legacy-40a8639`, and all existing presets stay byte-identical (Property 1 checks this). A separate fold sub-task runs `npm run fidelity -- --item <item> --baseline baseline --candidate <preset> --phase <P>`. On accept it renames the old `BASELINE` to `baseline-pre-<preset>`, makes `BASELINE` equal to the candidate except the name, adds an `allowed_changes` entry to the start-hash manifest, and records the row in `UPGRADE_TODO.md` "What NOT to change". On reject it records the row and leaves `baseline` unchanged. A loosened threshold needs an approved Threshold_Update.

**Experiments are acceptance gates.** Each Lab_Experiment task adds the scene, the Experiment_Catalog entry with `expected_products`, the Reference_Dataset entries, and the Target_Test, and runs its Seed_Sweep. A phase checkpoint passes when each of its Target_Tests passes on every seed, or has a maintainer-approved deferral in `UPGRADE_TODO.md` with metric, causes, and follow-up (Req 8.6).

## Tasks

- [x] 1. Setup, build toolchain, and shared infrastructure
  - [x] 1.1 Reproduce and confirm the R1 root cause
    - Run the four steps of design Component 1: compare line 17 of `scripts/build-wasm.js` at `d75f5c6` and at `HEAD`; run `scripts/build-wasm.js` with `env -i` and `PATH=/usr/bin:/bin`; run the Clearstack `runExtCmd` watcher path without `~/.cargo/bin` on `PATH`; if the message still appears, identify the watcher's checkout with `ps` and `lsof`
    - Record the finding (stale `execSync` copy vs. reproducible defect) in the `UPGRADE_TODO.md` Completed Steps table
    - _Requirements: 1.1_

  - [x] 1.2 Implement `scripts/toolchain/wasmTools.js` and use it in `scripts/build-wasm.js`
    - `resolveWasmToolchain(env)` returns absolute paths of `wasm-pack`, `cargo`, `rustc` and the searched directories; `missingMessage(tools)` lists missing binaries, every searched directory, and `npm run toolchain:install`
    - `build-wasm.js` exits 1 with the message when any binary is missing and passes `childEnv` to `spawnSync(..., { shell: false })`
    - `clearstack.spec.js` runs `` `${process.execPath} scripts/build-wasm.js` ``
    - _Requirements: 1.1, 1.2, 1.3_

  - [x] 1.3 Write node tests for the toolchain resolution
    - `scripts/toolchain/wasmTools.test.js`: temporary `CARGO_HOME/bin` with executable stubs, `PATH=/usr/bin:/bin`; checks the three absolute paths, then a missing stub and the message content
    - `scripts/toolchain/noShellSpawn.test.js`: fails on any `exec(`/`execSync(` or `shell: true` spawn in `scripts/**/*.js` and `clearstack.spec.js` whose command names `wasm-pack`, `cargo`, `rustc`, or `rustup`, with file and line
    - Required test (Req 1.4)
    - _Requirements: 1.2, 1.3, 1.4_

  - [x] 1.4 Capture start-of-feature hashes
    - `scripts/golden/capture-start.js`: one Matrix_Sweep over every Scene_Catalog scene × every preset in `PRESETS` × seeds {catalog, +1} × 300 frames with `--state-hash --no-timing --molecules`; write `wasm-kernel/tests/golden/start/manifest.json` (state hash and SHA-256 of stdout per cell, `allowed_changes: []`)
    - Add a test that asserts no catalog SMILES contains a bracket with an isotope digit or a charge sign (design finding on `parse_smiles`)
    - _Requirements: 3.1, 3.2_

  - [x] 1.5 Write the start-of-feature regression test in `wasm-kernel/tests/start_hashes.rs`
    - Replays every manifest cell, also loading each scene from the legacy 16-element tables; only `baseline` cells named in `allowed_changes` may differ
    - Tag `// Feature: realism-expansion, Property 1: Existing scenes and presets reproduce their start-of-feature output`
    - Required test: it is the regression net for every preset in all phases
    - **Property 1: Existing scenes and presets reproduce their start-of-feature output**
    - **Validates: Requirements 2.1, 3.2, 3.4, 12.5**

  - [x] 1.6 Implement Random_Streams in `wasm-kernel/src/physics/rng.rs`
    - `Stream` enum, `draw`, `uniform`, `normal` (libm), `isotropic` per design Component 3; `State.rng_seed` set at scene load from `--seed`, the catalog layout seed, or 0
    - Legacy thermostat and plasma-break code paths unchanged
    - _Requirements: 5.1, 5.5_

  - [ ]* 1.7 Write property test for Random_Streams in `wasm-kernel/tests/rng_streams.rs`
    - **Property 5: Random_Streams are pure functions of their keys and independent of each other**
    - **Validates: Requirements 5.1, 5.3**

  - [x] 1.8 Extend the Reference_Dataset schema and validator
    - `reference/realism.schema.json`: quantities, kinds, units, bases, `conditions` fields, `arrhenius` form, required `derivation` for derived entries (design Data Models)
    - `scripts/validate/reference.js`: Arrhenius evaluation with range check; fail with the entry id on a missing source or uncertainty
    - `scripts/validate/metricsStats.js`: `withinRateTolerance` (|log₁₀(sim/ref)| ≤ log₁₀ 3)
    - _Requirements: 7.1, 7.2, 7.5_

  - [ ]* 1.9 Write property test for reference validation in `scripts/validate/reference.props.test.js`
    - **Property 6: Reference, Nuclide, and Element entries without a source or uncertainty are rejected**
    - **Validates: Requirements 7.3, 7.4, 7.5**

  - [x] 1.10 Implement the Rate_Estimator in `scripts/validate/rates/estimator.js`
    - `bimolecular`, `unimolecular`, `firstOrderFromSurvival` with unit conversion; exact Garwood 95 % interval via χ² quantiles (regularised-gamma inverse by bisection); returns the event count with every estimate
    - _Requirements: 37.3, 37.4_

  - [ ]* 1.11 Write property test for the Rate_Estimator in `scripts/validate/rates/estimator.test.js`
    - **Property 33: Rate_Estimator scales with counts, time, and concentrations**
    - **Validates: Requirements 37.3, 37.4**

  - [x] 1.12 Add `--phase` and timing rows to the Fidelity_Tool
    - `scripts/validate/fidelityPlan.js`: `--phase A|B|C|D` adds that phase's Target_Test blocks and a Seed_Sweep of affected `grid_fill` scenes to the one Matrix_Sweep; single-process `--bench` runs for T22, T25, T48, T53
    - `scripts/validate/fidelityGate.js`: "budget exceeded" lines; the verdict stays keep-baseline unless an approved Threshold_Update exists for the budget; T22 and T25 stay Target_Tests under `baseline`, and Baseline_Test thresholds stay at or stricter than their start values (existing `thresholds.js` rule)
    - _Requirements: 2.2, 3.5, 6.3, 6.4, 6.5_

  - [ ]* 1.13 Write unit tests for the Fidelity `--phase` plan in `scripts/validate/fidelityPlan.phase.test.js`
    - Blocks per phase, one `runMatrix` call (stubbed), timing rows present, budget lines block an accept verdict
    - _Requirements: 2.2, 6.4, 6.5_

  - [x] 1.14 Add the `traj:<stride>` Matrix_Row detail item
    - `wasm-kernel/src/bin/qas_sim/matrix/spec.rs` and `row.rs`: strided positions, velocities, partial charges, and composition placeholders of active atoms (JSONL only); `scripts/validate/parseDumps.js` reads it
    - _Requirements: 8.2, 8.3_

  - [x] 1.15 Implement the metrics modules
    - `scripts/validate/metricsRdf.js`, `metricsClusters.js`, `metricsHbond.js` (Glossary H_Bond criterion, minimum image), `metricsDipole.js` (unwrapped molecules, e·pm → D), `metricsFits.js`, `metricsMixing.js`, per design Component 6; pressure block averaging helper in `metricsStats.js`
    - _Requirements: 8.3, 19.3, 20.1, 20.4, 20.5, 24.1, 24.5, 25.2_

  - [ ]* 1.16 Write property test for metric invariance in `scripts/validate/metricsHbond.test.js`
    - Dipole magnitudes and H_Bond counts unchanged under translation across the box boundary and atom relabelling
    - **Property 19: Dipole and H-bond metrics are invariant under periodic translation and relabelling**
    - **Validates: Requirements 24.1, 24.5**

  - [x] 1.17 Implement the Path_Profile CLI mode
    - `wasm-kernel/src/bin/qas_sim/path.rs` and `path/reactions.rs`: reactions `oh_h2`, `h_h2`, `cl_h2`, `cl_d2`, `h_cl2`, `o_h2`; restrained ξ scan with FIRE relaxation outside the kernel; separate reactant and product relaxations; rows and the `# barrier_kj= reaction_kj=` line; `--path-profile` in `args.rs`
    - _Requirements: 11.1, 11.2, 11.3_

  - [ ]* 1.18 Write property test for Path_Profile consistency in `wasm-kernel/tests/path_profile.rs`
    - **Property 7: Path_Profile reaction energy is the product–reactant difference**
    - **Validates: Requirements 11.3, 11.4**

  - [x] 1.19 Add the `Photolysis` and `ThermalPulse` ignition kinds
    - `wasm-kernel/src/scenes.rs` `Ignition` variants and their application in the frame pipeline; count-limited, allocation-free pair selection with the `Ignition` stream (design Component 5); existing `Spark` behaviour unchanged
    - Unit tests: exactly `count` pairs excited; bath switches at the stated frames
    - _Requirements: 12.3, 13.3, 17.1_

  - [x] 1.20 Scaffold the Validation_Suite phase test files
    - `scripts/validate/tests/phaseA1.js`, `phaseA2.js`, `phaseA3.js`, `phaseA4.js`, `phaseB.js`, `phaseB2.js`, `phaseC.js`, `phaseD.js`, `extras.js` registered in `scripts/validate/registry.js`; a shared per-seed report helper (metric, reference, band, pass per seed; pass when every seed passes); a `secondary: true` flag that reports a test at its checkpoint without counting it as a blocker
    - Unit test of the aggregation, the secondary flag, and the report format with stubbed Matrix_Rows
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.6, 8.7, 8.8_

- [x] 2. Checkpoint - Setup complete
  - `npm run build:wasm` succeeds in a shell without `~/.cargo/bin` on `PATH`; `npm run check` passes; Property 1 passes on the captured manifest. Ensure all tests pass, ask the user if questions arise.

- [x] 3. Phase A: experiment coverage
  - [x] 3.1 Add the Phase A Reference_Dataset entries
    - HTBH38/08 barriers and reaction energies (with the max(|REF2 − REF1|, 0.2 kcal/mol) derivation), H + Cl₂ `E_a`, OH + H₂ and Cl + H₂ Arrhenius forms, O₃, NH₃, Na–O and Na⁺ hydration, water density, liquid-Ar D, and the *pending* values read from the sources named in the design research table (Yarnell Ar density and g(r) peak, NIST Ar saturation pressure, Troe k∞ for H₂O₂, CCCBDB NH₃ geometry, O₃ uncertainties)
    - Every entry has value, unit, uncertainty, kind, conditions, and a DOI or URL
    - _Requirements: 7.1, 12.2, 13.5, 15.2, 16.3, 17.3, 18.2, 19.3, 20.1_

  - [x] 3.2 Add T27 and the Path_Profile barrier checks
    - `scripts/validate/tests/phaseA1.js`: T27 compares the `oh_h2` barrier with 20.50 kJ/mol (REF1); the `cl_h2` and `h_cl2` barriers are computed for T29 (task 3.7); both read the non-relativistic `barrier_nr_kj` value once task 3.18 adds it (equal to `barrier_kj` without the spin–orbit term, Req 39.11)
    - _Requirements: 11.2, 12.2, 13.5_

  - [x] 3.3 Implement the `leps-oh` candidate preset
    - Move the O Sato literals from the `sato` closure in `wasm-kernel/src/physics/forces.rs` into `KernelConfig.sato_o` with today's values (bitwise unchanged; Property 1 must still pass)
    - One Path_Profile sweep over the O Sato parameters; pick the set that brings `oh_h2` within Reference_Tolerance of 20.50 kJ/mol while `h_h2` and `o_h2` stay within theirs; add `leps-oh` built on `BASELINE`
    - Unit test of the `sato_o` lookup
    - _Requirements: 2.1, 12.2_

  - [x] 3.4 Add `knallgas_3d_ign` and choose its ignition
    - One Matrix_Sweep over the D4 candidates (Photolysis k ∈ {2, 4, 8} at γ 0.02 and 0.005; ThermalPulse 1500 K for 500 frames) × presets {`baseline`, `leps-oh`} × seeds +0..+5 on a copy of `knallgas_3d` (64 H₂ + 32 O₂, 2400 pm, seed 24)
    - Add the first passing candidate (or the best one, with its metric) as `knallgas_3d_ign` in `scenes.rs` with the choice in its definition comment
    - Create `src/data/experimentCatalogPhaseA.js`, imported by `src/data/experimentCatalog.js`, with the `knallgas_3d_ign` entry (`expected_products: H2O`); later Phase A tasks add their entries to this file (P2 requires an entry for every scene)
    - T24 adds a `knallgas_3d_ign` row; propose the `definition` Threshold_Update in `UPGRADE_TODO.md` that moves the `knallgas_3d` row; the Validation_Suite keeps the old definition until approved
    - `knallgas`, its seed 11, and its T4/T5/T24 rows unchanged
    - Any later small scene that misses its test with a recorded box-size, atom-count, or depth diagnosis gets a `_3d` Macro_Variant the same way
    - _Requirements: 8.1, 8.5, 12.1, 12.3, 12.4, 12.5_

  - [x] 3.5 Fold decision for `leps-oh`
    - `npm run fidelity -- --item leps --baseline baseline --candidate leps-oh --phase A`; fold or reject per the fold flow; record the disposition
    - _Requirements: 2.2, 2.3, 2.4, 2.5, 2.6_

  - [x] 3.6 Add `methane_burn_3d` and T28
    - 24 CH₄ + 48 O₂ in 2400 pm; ThermalPulse 3000 K frames 10–2010, then 1500 K, γ 0.005; 20000 frames; scene, catalog entry (`expected_products: CO2, H2O`), T28 in `phaseA1.js` (CO₂ ≥ 12 and H₂O ≥ 24 on every seed, CO and CH₄ reported)
    - Tasks 3.6–3.16 each add the scene to `scenes.rs`, its entry to `experimentCatalogPhaseA.js`, and its Reference_Dataset entries if not already added in 3.1
    - _Requirements: 8.1, 8.7, 13.1, 13.2_

  - [x] 3.7 Add `h2_cl2` and T29
    - 32 H₂ + 32 Cl₂ in 1600 pm; 1500 K, γ 0.005, Photolysis 8 Cl₂ at frame 10; 20000 frames; T29 passes on HCl ≥ 32 on every seed, reports the chain length (HCl per photolysed Cl₂) and the `cl_h2` and `h_cl2` barriers against their entries
    - _Requirements: 8.1, 13.3, 13.4, 13.5_

  - [x] 3.8 Add `neutralization_3d`, T30, and the T18 report
    - 4 H₃O⁺ + 4 OH⁻ + 120 H₂O in 1564 pm, formal and fixed charges per design D9; 298 K, 20000 frames; T30 passes when ≥ 90 % of OH⁻ convert on every seed; T18 keeps H₂O ≥ 1 and reports H₃O, HO, H₂O counts when none forms
    - _Requirements: 8.1, 14.1, 14.2, 14.3, 14.4_

  - [x] 3.9 Add `nacl_dissolve_3d` and T31
    - 4×4×1 NaCl sheet + 120 H₂O in 1600 pm (new slab geometry helper in `wasm-kernel/src/layout.rs`); 298 K, 40000 frames; T31 reports Na⁺ that left the sheet, the Na–O first peak, and the hydration number against their entries
    - _Requirements: 8.1, 15.1, 15.2_

  - [x] 3.10 Add `caf2_precipitate`, `caf2_control`, and T32
    - 8 Ca²⁺ + 16 F⁻ + 120 H₂O and 8 Na⁺ + 8 Cl⁻ + 120 H₂O in 1564 pm; 298 K, 20000 frames; T32 passes when the Ca²⁺ with ≥ 2 F⁻ in the first shell exceeds the control contact-pair fraction by ≥ 0.3 on every seed
    - _Requirements: 8.1, 15.3, 15.4_

  - [x] 3.11 Add `peroxide_hot_3d` and T33
    - 32 H₂O₂ in 2400 pm, γ 0.005, 6000 frames; bath temperature from the D5 rule with the Troe k∞ entry (computation recorded in the scene comment); T33 reports H₂O and O₂ and the first-order rate from `firstOrderFromSurvival`, passing within Rate_Tolerance and O₂ ≥ 1 on every seed; T12 unchanged
    - _Requirements: 8.1, 16.1, 16.2, 16.3_

  - [x] 3.12 Add `ozone` and T34
    - 64 O₂ in 2400 pm, 298 K, Photolysis 8 O₂, 6000 frames; T34 passes on O₃ ≥ 1 on every seed and compares mean O–O length and O–O–O angle of final O₃ with their entries
    - _Requirements: 8.1, 17.1, 17.2, 17.3_

  - [x] 3.13 Add `ammonia_gas`, `n2_h2`, T35, and T36
    - 32 NH₃ in 2400 pm for 500 frames (geometry and intactness); 16 N₂ + 48 H₂ in 2400 pm for 3000 frames (no N–N break, no N–H formed)
    - _Requirements: 8.1, 18.1, 18.2, 18.3, 18.4_

  - [x] 3.14 Add `argon_liquid`, `argon_phase`, T37, and T38
    - 256 Ar at the Yarnell density, 85 K, γ 0.01, 2000 + 6000 frames (g(r) peak, block-averaged P, D); 256 Ar in 6400 pm at 60 K and 150 K, 100000 frames, cluster fractions; T6 stays a Gate_Test
    - _Requirements: 8.1, 19.1, 19.2, 19.3, 19.4, 19.5, 19.6_

  - [x] 3.15 Diagnose G36
    - One Matrix_Sweep per design Component 6 (presets and water-fix-3 components switched off one at a time, with g_OO, H···O contact distances, and O···O pair profiles); write the term that moves the first peak to `docs/physics-gaps.md` (G36) with the sweep path; new defects as G38+
    - _Requirements: 10.2, 10.3, 20.2_

  - [x] 3.16 Add T39, T40, T41 and `water_vapor`
    - T39 on `water_liquid` (g_OO peak, density, D) and T41 (largest H-bonded cluster > 0.9); `water_vapor` 64 H₂O in 12000 pm at 400 K for 6000 frames and T40 (clusters ≥ 3 below 0.2 on every seed)
    - _Requirements: 8.1, 20.1, 20.3, 20.4, 20.5_

  - [x] 3.17 Add the spin–orbit and REF2 Reference_Dataset entries
    - Spin_Orbit_Stabilizations from NIST ASD levels (Cl 3.5184, O 0.9328 kJ/mol; F, S, C, Br, I read from NIST ASD with the degeneracy-weighted formula) and OH X ²Π (0.8327 kJ/mol from A = −139.21 cm⁻¹), each with a `derivation`; HTBH38/08 REF2 barriers and reaction energies for `cl_h2`, `oh_h2`, `o_h2` (design research table) with `conditions.spin_orbit: true` and the REF1 entries marked `spin_orbit: false`; schema additions `spin_orbit_stabilization`, `eps_SO`, `V_classical_SO`
    - Per-element `SO_EPS` table (`so_atom_kj`, `so_oh_kj`) for `spin_orbit.rs` with a unit test against the Reference_Dataset entries; `EL_TABLE` unchanged until task 7.2 moves the columns into `reference/elements.v1.json`
    - _Requirements: 7.1, 7.4, 39.6_

  - [x] 3.18 Implement the `so-quench` preset and the Path_Profile spin–orbit columns
    - `wasm-kernel/src/physics/spin_orbit.rs` (design Component 22): free-atom and OH states, C² switching with plateau p and Quench_Bond_Order q, forces through the existing ∂BO/∂r path, `scratch.so_s`; `KernelConfig.spin_orbit`; pair-table D_e rebase Δ = ε_A + ε_B − ε_AB applied only under the preset; preset `so-quench` built on `BASELINE`; the module is not called outside the preset
    - `path.rs`: `e_so_kj` column, `barrier_nr_kj`, `reaction_nr_kj`, `s_at_ts`
    - One Path_Profile sweep over q ∈ {0.25, 0.30, 0.40, 0.50}; keep the smallest q with S ≤ 0.01 at every T66 barrier and S ≥ 0.99 at r ≥ 300 pm in each entrance channel; check that every diatomic at r_e stays within p of its reference state; record the sweep in the preset comment (or a new gap if no q works)
    - Unit test: Cl + H₂ barrier under `so-quench` exceeds `barrier_nr_kj` by 3.5184 kJ/mol when S = 0 at the barrier
    - _Requirements: 2.1, 39.1, 39.2, 39.3, 39.7, 39.9, 39.12_

  - [ ]* 3.19 Write property test for the spin–orbit term in `wasm-kernel/tests/spin_orbit_limits.rs`
    - **Property 35: The spin–orbit term has the right limits and is a conservative potential**
    - **Validates: Requirements 39.2, 39.3, 39.4, 39.5**

  - [ ]* 3.20 Write property test for the well-depth rebase in `wasm-kernel/tests/spin_orbit_wells.rs`
    - **Property 36: Spin–orbit rebasing keeps every diatomic well depth**
    - **Validates: Requirements 39.7, 39.8**

  - [x] 3.21 Add T66
    - `scripts/validate/tests/phaseA4.js` (registered in `registry.js`): T66 runs the `oh_h2`, `cl_h2`, and `o_h2` Path_Profiles under `so-quench` and compares the full barriers (21.34, 36.40, 54.81 kJ/mol) and reaction energies (−67.36, +12.55, +10.04 kJ/mol) with the REF2 entries within Reference_Tolerance; reports `s_at_ts` per centre; in `phaseA1.js`, T27 and the T29 barrier checks read `barrier_nr_kj` and keep their REF1 references
    - _Requirements: 39.10, 39.11_

  - [x] 3.22 Fold decision for `so-quench`
    - `npm run fidelity -- --item so --baseline baseline --candidate so-quench --phase A` (T3 must stay unchanged, T27/T29/T66 reported); fold or reject per the fold flow; record the disposition; `docs/physics-spin-orbit.md` (ε values and sources, switching function, rebase, H₂O residual, REF1/REF2 convention) linked from `docs/physics-engine.md`
    - _Requirements: 2.2, 2.3, 2.4, 2.5, 2.6, 10.5_

  - [x] 3.23 Verify the Phase A experiments in the Lab_Drawer
    - `src/data/experimentCatalog.test.js` checks every `experimentCatalogPhaseA.js` entry (id matches a scene, name, equation, description, tags, `expected_products`); a web-test-runner test lists the new experiments in the Lab_Drawer and loads one by id through the Sim_Worker
    - _Requirements: 8.1, 9.1_

  - [x] 3.24 Drive the Sim_Worker path for the Phase A experiments
    - `scripts/parity/experiments.js` runs each new Lab_Experiment through the worker modules (worker_threads) at its catalog seed and compares Product_Counts and the final state hash with the CLI Matrix_Row; `scripts/diag/parity-presets.js` accepts the new presets
    - _Requirements: 4.1, 4.3, 4.5_

  - [x] 3.25 Write the parity property test in `scripts/parity/experiments.test.js`
    - Generated scenes, seeds, presets, frame counts ≤ 300, and user-event lists; 32 cases
    - Required test: the browser path must show what the tests validate
    - **Property 3: CLI, Wasm_Build, and Sim_Worker give bitwise equal results**
    - **Validates: Requirements 4.2, 4.4, 5.5, 21.6**

  - [x] 3.26 Update the Phase A documentation
    - `UPGRADE_TODO.md` Ground-Truth Test Suite rows for T24 (`knallgas_3d_ign`), T27–T41, and T66 with class, metric, and expected value; Completed Steps rows; gap entries
    - Run `node scripts/spec.js all` over every JS file added or changed in Phase A and fix violations
    - _Requirements: 10.1, 10.2, 10.3, 10.4_

- [x] 4. Checkpoint - Phase A experiments
  - Every Phase A Target_Test (T24 `knallgas_3d` / `knallgas_3d_ign` row, T27–T41, T66, T12, T18) passes on every seed or has a maintainer-approved deferral in `UPGRADE_TODO.md` with metric, causes, and follow-up; Gate_Tests 15/15; Golden_Test and Property 1 pass; P1–P4 include every new scene. Ensure all tests pass, ask the user if questions arise.

- [x] 5. Phase B: polarity and electrostatics
  - [x] 5.1 Implement the `g15-lj` preset
    - `KernelConfig.lj_sign_fix`; in `forces.rs` `f_pair = −f_morse − f_lj` and `pe += lj_w·lj_energy` when set; preset built on `BASELINE`
    - _Requirements: 2.1, 23.1_

  - [ ]* 5.2 Write property test for the fixed LJ force in `wasm-kernel/tests/pair_lj_g15.rs`
    - **Property 14: Fixed LJ force is the negative gradient of the LJ energy**
    - **Validates: Requirements 23.1, 23.2**

  - [x] 5.3 Implement the `g17-excl` preset
    - `KernelConfig.excl_strict`; separate `scratch.excl12` bitset; 1-3 pass reads only `excl12`, no neighbour cap; remove `#[ignore]` from `tests/coulomb_exclusion.rs::strict_1_2_and_1_3_exclusion` and run it under `g17-excl`
    - _Requirements: 2.1, 23.3, 23.4_

  - [ ]* 5.4 Write property test for the exclusion set in `wasm-kernel/tests/exclusion_g17.rs`
    - **Property 15: Exclusion is exactly the 1-2 and 1-3 pairs, independent of order**
    - **Validates: Requirements 23.3, 23.4**

  - [x] 5.5 Implement the `g18-cells` preset
    - `KernelConfig.cells_uniform`; `CellList::rebuild_from` with uniform cells of width L/floor(L/R_CUT); unit test that 800 pm-multiple boxes give the same cell assignment as today
    - _Requirements: 2.1, 23.5_

  - [ ]* 5.6 Write property test for pair-list completeness in `wasm-kernel/tests/pair_list_uniform.rs`
    - **Property 16: The cell-list pair list is complete in any periodic box**
    - **Validates: Requirements 23.5**

  - [x] 5.7 Implement the `g19-bo-dyn` preset
    - `KernelConfig.bo_dynamics`; `apply_boundary` and `apply_plasma_break` in `integrator.rs` read the BO_σ > BO_ON pair set from `scratch` instead of the reported bonds, one plasma draw per BO-bonded pair in (i, j) order
    - _Requirements: 2.1, 23.6_

  - [ ]* 5.8 Write property test for reporter independence in `wasm-kernel/tests/reporter_independence_g19.rs`
    - `g19-bo-dyn` alone in this task; task 5.29 adds the Charge_Model combinations once task 5.16 exists
    - **Property 17: Reporter thresholds do not change trajectories or charges under G19**
    - **Validates: Requirements 23.6, 23.7**

  - [x] 5.9 Diagnose and fix G37
    - Per-term PE before and after rigid translation and rotation on `peroxide_decomp` seed 526 under `baseline` and `g17-excl` (D16); if the difference remains, find the term and pair and add a `g37-*` preset; record the cause in `docs/physics-gaps.md`
    - _Requirements: 10.2, 10.3, 23.8_

  - [x] 5.10 Re-enable the rigid-motion property tests
    - Remove `#[ignore]` from both periodic-invariance tests in `wasm-kernel/tests/rigid_motion.rs` and run them under the preset that closes G37 (previous spec's rigid-motion property, tagged for this spec as well)
    - **Property 18: Potential energy is invariant under rigid periodic motion**
    - **Validates: Requirements 23.8**

  - [x] 5.11 Implement the Electrostatics_Solver pair kernels and `coul-dsf`
    - `wasm-kernel/src/physics/elec.rs`: `Elec` enum (Legacy, Bare, Dsf, Ewald), pair kernel with optional Gaussian shielding, DSF self term; dispatch from the Coulomb block in `forces.rs`; `KernelConfig.elec`; presets `coul-dsf` (fixed scene charges, 1-2/1-3 excluded) and `dsf-long` (R_c up to L/2, N ≤ 128)
    - _Requirements: 2.1, 22.1, 22.2, 22.3, 22.6_

  - [x] 5.12 Implement Ewald summation and `coul-ewald`
    - `wasm-kernel/src/physics/elec_ewald.rs`: real-space erfc part on the pair list, reciprocal sum with per-axis recurrences in preallocated buffers, self and background terms; preset `coul-ewald`; kmax check at scene load
    - Unit test: 512 unit charges in rock salt give the Madelung constant 1.747565 within 10⁻⁴ relative
    - _Requirements: 22.1, 22.4_

  - [ ]* 5.13 Write property test for Coulomb's law in `wasm-kernel/tests/elec_bare.rs`
    - **Property 11: Undamped pair force is Coulomb's law**
    - **Validates: Requirements 22.2**

  - [ ]* 5.14 Write property test for force–energy consistency in `wasm-kernel/tests/elec_gradient.rs`
    - **Property 12: Electrostatic forces are the negative energy gradient**
    - **Validates: Requirements 22.3**

  - [ ]* 5.15 Write property test for zero net force in `wasm-kernel/tests/elec_momentum.rs`
    - **Property 13: Electrostatic forces sum to zero**
    - **Validates: Requirements 22.6**

  - [x] 5.16 Implement the Charge_Model in `wasm-kernel/src/physics/qeq.rs`
    - QEq energy with Gaussian-shielded kernel and Open Babel χ, J, R values; formal charges per design D9 (`State.formal`, set at load); Charge_Fragments as union-find components of the BO_Graph (pair-list pairs with BO_σ > BO_ON from the current bond-order pass, never the reported bonds) in preallocated buffers, with `frag_changes` counted in Observables; projected CG with warm start, `max_iter` 60, `tol` 10⁻⁹ eV; failure keeps the previous charges and sets `qeq_fail`; charges in `atoms[b+10]`
    - Presets `qeq-dsf`, `qeq-ewald`, `qeq-dsf-sub1`
    - _Requirements: 2.1, 21.1, 21.2, 21.6, 21.7, 21.8, 21.9_

  - [ ]* 5.17 Write property test for fragment charge conservation in `wasm-kernel/tests/sqe_fragments.rs`
    - Run against the split-charge model (`sqe-dsf`), whose incidence structure conserves each fragment's formal charge by construction; include a Composition_Event that changes one atom's formal charge before the next solve
    - **Property 8: Charge equilibration conserves every fragment's formal charge**
    - **Validates: Requirements 21.2, 21.3, 30.3**

  - [ ]* 5.18 Write property test for charge equivariance in `wasm-kernel/tests/sqe_equivariance.rs`
    - Run against the split-charge model (`sqe-dsf`); symmetry-equivalent atoms (C₂ᵥ H₂O, C₃ᵥ NH₃, T_d CH₄) receive equal charges
    - **Property 9: Charge equilibration is equivariant**
    - **Validates: Requirements 21.4, 21.5**

  - [ ]* 5.19 Write property test for solver failure in `wasm-kernel/tests/sqe_failure.rs`
    - Run against the split-charge model (`sqe-dsf`): an iteration cap below convergence keeps the previous split charges and `atoms[b+10]` bit for bit and increments the overflow counter once
    - **Property 10: A failed charge solve keeps the previous charges**
    - **Validates: Requirements 21.7**

  - [x] 5.20 Write the inactive-models regression test in `wasm-kernel/tests/inactive_models.rs`
    - Every scene and seed with no new option active matches the start hash; partial charges equal the fixed charges; extended in tasks 7.10 and 9.5 for composition and tunneling code paths
    - Required test
    - **Property 2: Inactive new models leave the trajectory unchanged**
    - **Validates: Requirements 3.3, 21.8, 36.5**

  - [x] 5.33 Split-charge Charge_Model (SQE), replaces plain QEq (maintainer decision 2026-11-24, design D6)
    - Numbered 5.33 because 5.21–5.32 are already in use; existing task IDs must not change. Added immediately after 5.20, before 5.21/5.22
    - [x] 5.33.1 Implement the split-charge model in `wasm-kernel/src/physics/sqe.rs`
      - Split-charge equilibration (SQE; Nistor et al. 2006, J. Chem. Phys. 125, 094108) as specified by Verstraelen, Van Speybroeck & Waroquier 2009 (J. Chem. Phys. 131, 044127; thesis Paper 4, `PhD_thesis_T_Verstraelen.pdf` PDF pp. 113–114 = paper pp. 4–5, PDF p. 121 = p. 12): unknowns are split charges p_e on the SQE edges, q_i = formal_i + (signed sum of incident p_e) with slot-order edge orientation
      - Gaussian atomic charges ρᵢ = qᵢ(Rᵢ²π)^(−3/2) exp(−r²/Rᵢ²); pair term J_ij = erf(r/√(Rᵢ² + Rⱼ²))/r (k_e = 1439.9645 eV·pm). Radii from Cordero et al. 2008 (Dalton Trans. 2832): H 3·r_cov, others 1.5·r_cov, i.e. H 93, C (sp³ assumed) 114, N 106.5, O 99, F 85.5, S 157.5, Cl 153, Br 180 pm; they replace the Open Babel R for SQE only (the `qeq-*` reference presets keep it)
      - Energy E_EEM = Σᵢ(χᵢqᵢ + ½ηᵢqᵢ²) + ½Σ_{i≠j} qᵢqⱼJ_ij, with η already including the Gaussian self-energy (no separate self term); E_SQE = E_EEM + Σ_bonded(½κ_e p_e² + s_e·Δχ_ij(qᵢ − qⱼ)), Δχ antisymmetric and 0 for same-type pairs. This replaces the earlier energy of this task, which had no Δχ term; κ_e = κ⁰_{ij}/s_e² and s_e = C² quintic smoothstep of (BO_σ − `bo_sqe_on`)/(`bo_full` − `bo_sqe_on`), so transfer and the Δχ term → 0 smoothly as the bond breaks (continuous energy and forces)
      - Parameters: table HSTF of `supinf.pdf` (Hirshfeld-I, SQE, trivial atom types, full cost function: positive-definite Hessians, more stable per the thesis), values in the design research table; not HSTS (κ⁰ = 0 entries and very large κ⁰)
      - Resolve the open factor-of-2 convention in the bonded sum (each bond once vs both ordered pairs) and the Δχ sign for the table's pair order: compute isolated H₂O, NH₃, and CH₄ charges with bare Gaussian kernels under each convention, compare with the published Hirshfeld-I values of the source, keep the matching convention, and record the comparison as the entry's `derivation` (design Component 9, open point S1)
      - Transfer only across covalent bonds, never H-bonds: SQE edges are BO_Graph edges (`scratch.excl12`) with BO_σ > `bo_sqe_on`, which excludes the H···O contacts present in `excl12` (G39); choose `bo_sqe_on` from the BO_σ distributions of H···O contacts (G39 dimer scan, `water_liquid`) and of the stretched covalent O–H (`oh_h2` Path_Profile) and record them (design Component 9 SQE edge rule, including the smooth-weight alternative if the distributions overlap)
      - Fallback: a scene with an element or a load-time BO_Graph edge pair without an HSTF row (H–F, H–Cl, H–Br, H–H, F–F, Cl–Cl, O–F, Na, Ca, …) runs the reference QEq model for the whole scene under `sqe-*`; report it per scene in the run header, the Matrix_Row `charge_model_used`, and the Fidelity_Report; an uncovered pair that becomes an edge during a run gets no split charge and is counted in the solver statistics. Noble gases (Ar, …) are exempt from the coverage check (maintainer decision): no BO_Graph edges, charge fixed at formal 0, no χ/η, no unknown in the solve, no Coulomb term (q = 0); a noble atom with non-zero formal charge is not covered; 13 of 29 catalog scenes fall back (was 18 with Ar)
      - SQE + DSF (`sqe-dsf`) is the interactive Charge_Model; Ewald (`sqe-ewald`) is for validation runs
      - Reuse `elec.rs` (DSF/Ewald pair kernel with Gaussian shielding γ = √(Rᵢ² + Rⱼ²)) and `elec_ewald.rs` (`recip_tables` built once per solve, `recip_potential` per matrix–vector product) with no duplicated electrostatics; reuse from `qeq.rs` the fragment union-find, `frag_of`/`frag_q`/`frag_changes`, `assign_formal` (D9 formal charges), `QeqStats`, the `OBS_QEQ_FAIL`/`OBS_FRAG_CHANGES` Observables, the `atoms[b+10]` charge slot, and the `qeq::due` scheduling and `interval`; keep the plain-QEq solver reachable only through the reference presets
      - Solver: unconstrained CG on (TᵀHT + K)p = −Tᵀ(χ^eff + H·formal) in the split-charge variables (H has diagonal ηᵢ; χ^eff = χ + T·(s_e Δχ); K = diag(κ_e) > 0 regularises the matrix, no fragment-mean projection), matrix–vector products applied on the fly from the cached per-pair kernel values, warm start from the previous solve's p_e (new edges at 0), `max_iter` default 100, `tol` default 10⁻⁹ eV on ‖∂E/∂p‖_∞, fixed slot-then-edge operation order with libm transcendentals for CLI/wasm bitwise equality; on failure keep the previous split charges and `atoms[b+10]` and increment `st.overflow`/`OBS_QEQ_FAIL`; force by the envelope theorem at the converged p: the Hellmann–Feynman pair-kernel derivative plus the pair terms ½p_e²∂κ_e/∂r and Δχ_ij(qᵢ − qⱼ)∂s_e/∂r through BO_σ(r) (κ_e depends on r, so the earlier "no κp² r-term" was wrong); between solves use p_e = s_e²·p̃_e from the stored reduced split charges (design Component 9 scheduling)
      - Config: add `ChargeModel::Sqe { interval, max_iter, tol_ev, bo_sqe_on, bo_full }` (keep `Qeq` for the reference presets); the solver settings (`tol`, `max_iter`, `interval`) are part of each preset because changing them changes trajectories; preallocated `scratch.sqe_*` edge buffers (including `sqe_pt`) in `Scratch::with_capacity`, zero allocation in the solve and the force loop
      - New `charge_model` constants and presets `sqe-dsf` (DSF), `sqe-ewald` (Ewald), `sqe-dsf-sub1` (interval 1, for energy conservation); the reference presets `qeq-dsf`, `qeq-ewald`, `qeq-dsf-sub1` stay unchanged and selectable, are not fold candidates, and are not in `polar-1`; `polar-1` is the accepted Charge_Model preset (`sqe-dsf` or `eeqbc-dsf`, decided in task 5.27) + `g15-lj` + `g17-excl` + `g18-cells` + `g19-bo-dyn`
      - Reference_Dataset: add the HSTF χ, η, κ⁰, and Δχ rows (Verstraelen et al. 2009 supporting information, table HSTF; H, C, N, O, F, S, Cl, Br), the Cordero covalent radii and the 3×/1.5× width rule, the S1 convention with its H₂O/NH₃/CH₄ comparison, the isolated-water q_O band, and the condensed-scene charge bound; preset-first (ships presets, never edits `BASELINE`)
      - _Requirements: 2.1, 21.1, 21.2, 21.3, 21.6, 21.7, 21.8, 21.9, 21.11, 21.12, 21.13, 22.1, 30.3_
    - [ ]* 5.33.2 Unit and property tests in `wasm-kernel/tests/sqe_model.rs`
      - Fragment charge conservation on random fragments and formal charges (**Property 8**); relaxed isolated `mol_h2o` q_O within the sourced band and q_H = −q_O/2 (Req 21.12); a bounded-charge test that a 200-frame `water_liquid` run under `sqe-dsf` and `sqe-ewald` keeps max|q| below the sourced bound (Req 21.13); finite-difference force–energy consistency to 10⁻⁶ (**Property 12**), including an edge near `bo_sqe_on` (κ and Δχ chain-rule terms); H₂O, NH₃, CH₄ charges match the recorded Hirshfeld-I comparison (S1); no split charge on H···O contacts in a water dimer; CG convergence within `max_iter` on `water_liquid` and `neutralization_3d`; on `nacl_dissolve_3d`, `caf2_control`, and `caf2_precipitate` (the scenes where plain QEq failed 80–97 % of solves, R2; Na and Ca have no HSTF row) the test asserts that the fallback is reported, and their convergence is tested under EEQBC in task 5.34.3
      - _Requirements: 21.2, 21.3, 21.11, 21.12, 21.13, 22.3_
    - [ ]* 5.33.3 Extend `wasm-kernel/tests/alloc.rs` with `sqe-dsf` on `water_liquid` and `sqe-ewald` on `nacl_crystal`
      - Zero allocations over 50 frames
      - _Requirements: 6.1, 6.2_

  - [x] 5.34 EEQBC bond-capacitor Charge_Model, cutoff CG port (maintainer decision 2026-11-24, design D6, Component 9)
    - Numbered 5.34 because 5.21–5.33 are in use; placed after 5.33 and before 5.21/5.22. Source: Froitzheim, Müller, Hansen & Grimme 2025, J. Chem. Phys. 162, 214109, DOI 10.1063/5.0268978; reference implementation grimme-lab/multicharge (Apache-2.0), `src/multicharge/model/eeqbc.f90` and `src/multicharge/param/eeqbc2025.f90` (`eeqbc_chi`, `eta`, `rad`, `kcnchi`, `kqchi`, `kqeta`, `cap`, `cov_radii`, `avg_cn`; Z = 1–103), global constants from `src/multicharge/param.f90`, pairwise vdW radii from grimme-lab/mctc-lib (Apache-2.0)
    - The reference builds a dense N×N Maxwell capacitance matrix and its dense position derivative and solves directly; at 4096 atoms that is about 0.5 GB and 10¹⁰–10¹¹ operations per solve, so this task is a cutoff, CG-based port, not a transcription
    - Purpose: full-element reference for Phase C (24 elements, ions, electron transfer), compared with SQE head to head at the fold (task 5.27); mainly a CLI and validation model until 5.34.5 has measured its per-step cost
    - [x] 5.34.1 Implement EEQBC in `wasm-kernel/src/physics/eeqbc.rs`
      - Model as in design Component 9 "EEQBC": CN and local charge (EN-weighted CN + Q/N), effective electronegativity, width, and hardness, bond capacitance c_ij = √(capᵢcapⱼ)·½[1 + erf(−kbc(r − rvdw)/rvdw)], Maxwell matrix, A q + λ1 = C x with Σq = total Formal_Charge; atomic units converted at load; the reference rvdw unit convention reproduced; check the equations against the paper and record any difference
      - Bond capacitance truncated where its erf distance dependence makes it negligible: documented cutoff r_cap on the pair list (tail ≤ 10⁻⁶ of the contact value for the scene's largest rvdw pair, capped at R_CUT 800 pm) with a 50 pm C² taper; tabulate the tail at R_CUT for every Element_Table pair in the module docs; CN and qloc truncated at R_CUT with the same taper
      - Solver: projected CG on the single total-charge constraint (reuse the 5.16 projected-CG code with one fragment), matrix–vector products applied on the fly from per-pair A_ij cached once per solve, warm start from the previous charges, preallocated `scratch.eeqbc_*` buffers, zero allocations in the solve and the force loop; failure keeps the previous charges and increments `st.overflow`/`OBS_QEQ_FAIL` (Req 21.7)
      - Analytic forces: −∂E_elec/∂r at fixed q plus the charge-response term from one adjoint CG solve (A z = ∂E_elec/∂q), with the capacitance, width, kernel, coordination-number, and local-charge chain-rule terms assembled per pair; resolve open point E1 (E_elec vs the model energy E_bc as the physical energy) against the paper and record it
      - Reuse `elec.rs`/`elec_ewald.rs` for the DSF/Ewald energy and forces of the EEQBC charges (Gaussian shielding with the EEQBC widths), no duplicated electrostatics; needs no BO_Graph, so there is no H-bond exclusion rule and no fragment bookkeeping, and bond breaking is smooth by construction
      - Config: `ChargeModel::Eeqbc { interval, max_iter, tol_ev, r_cap_pm, taper_pm }`; presets `eeqbc-dsf` and `eeqbc-ewald`, preset-first, never `BASELINE`; the solver settings (`tol`, `max_iter`, `interval`) are part of each preset because changing them changes trajectories
      - Apache-2.0 attribution in the `eeqbc.rs` header and a new `THIRD_PARTY_NOTICES.md` (multicharge, mctc-lib); Reference_Dataset rows for the parameter source (element table for the Element_Table elements generated into the kernel table, global constants, pairwise vdW radii, Pauling electronegativities, unit conversions as `derivation`)
      - _Requirements: 2.1, 21.1, 21.4, 21.5, 21.6, 21.7, 21.8, 21.10, 21.12, 21.13, 21.14, 21.15, 21.16, 22.1, 22.3_
    - [ ]* 5.34.2 Reference-charge tests in `wasm-kernel/tests/eeqbc_reference.rs`
      - Charges against the dense reference on small molecules (H₂O, NH₃, CH₄, HF, HCl, NaCl, a water dimer): a small dense solve of the full (untruncated) model inside the test and the multicharge unit-test values where available; report the cutoff error (max |Δq|) per molecule and per r_cap
      - _Requirements: 21.1, 21.16_
    - [ ]* 5.34.3 Model tests in `wasm-kernel/tests/eeqbc_model.rs`
      - Total-charge conservation on random configurations and formal charges (**Property 8**); finite-difference forces to 10⁻⁶ including the adjoint and chain-rule terms (**Property 12**) and continuity across r_cap; isolated-water q_O within the Charge_Model band and q_H = −q_O/2 (Req 21.12); bounded condensed charges on a 200-frame `water_liquid` run under `eeqbc-dsf` and `eeqbc-ewald` (Req 21.13); CG convergence within `max_iter` on `water_liquid`, `neutralization_3d`, `nacl_dissolve_3d`, `caf2_control`, and `caf2_precipitate`
      - _Requirements: 21.6, 21.12, 21.13, 21.14, 21.15, 21.16, 22.3_
    - [ ]* 5.34.4 Extend `wasm-kernel/tests/alloc.rs` with `eeqbc-dsf` on `water_liquid` and `eeqbc-ewald` on `nacl_crystal`
      - Zero allocations over 50 frames; runs after task 5.23 (`nacl_crystal`)
      - _Requirements: 6.1, 6.2_
    - [x] 5.34.5 Bench the per-frame cost of `eeqbc-dsf` against `sqe-dsf` and `baseline`
      - `water_liquid --bench` under `baseline`, `sqe-dsf`, and `eeqbc-dsf` in one invocation with the 5.25 per-phase timers; record mean frame time, Charge_Model and Electrostatics_Solver fractions, mean CG and adjoint iterations per solve in `.check/t534/bench.json` and in the task 5.27 Fidelity_Report inputs
      - Task 5.25 already produces this: `node scripts/validate.js T48` runs exactly these three presets (`tests/phaseBT48.js`) and writes `.check/t534/bench.json`; 5.34.5 can reuse that file (re-run T48 if the kernel changed since)
      - _Requirements: 26.1, 26.2_

  - [x] 5.21 Extend allocation coverage for electrostatics
    - `wasm-kernel/tests/alloc.rs`: `sqe-dsf` on `water_liquid`, `coul-ewald` on `nacl_crystal` (after task 5.23), zero allocations over 50 frames
    - _Requirements: 6.1, 6.2_

  - [x] 5.22 Add `--relax`, molecule scenes, dipole output, T42, and T44
    - `wasm-kernel/src/bin/qas_sim/relax.rs` (FIRE), scenes `mol_h2o`, `mol_hf`, `mol_hcl`, `mol_nh3`, `mol_nacl`, `water_dimer` with entries in a new `src/data/experimentCatalogPhaseB.js` (later Phase B scenes add theirs there); `dipole_D` per molecule in `--molecules` and the Matrix_Row; dipole and dimer Reference_Dataset entries (pending values read from NSRDS-NBS 10 and the CCSD(T)/CBS source); T42 and T44 in `scripts/validate/tests/phaseB.js`
    - _Requirements: 7.1, 24.1, 24.2, 24.3_

  - [x] 5.23 Add `nacl_crystal` and T43
    - 4×4×4 conventional cells (512 ions), Ewald presets, catalog entry; Born–Haber lattice-energy entry computed from NIST-JANAF inputs and the 564.02 pm lattice-constant entry; T43 compares relaxed lattice energy and constant
    - _Requirements: 7.1, 22.5_

  - [x] 5.24 Add T45, T67, `oil_water` with T46, and `nh3_hcl` with T47
    - T45 H_Bond_Count on `water_liquid` with the Luzar–Chandler criterion (R_OO < 350 pm, β < 30°, each H-bond counted for donor and acceptor) against the entry 3.61 ± 0.10 (Zheng et al. 2018 SCAN 3.60; DiStasio et al. 2014 PBE0+vdW+aNQE 3.62; band derivation and criterion recorded in the entry), band = entry uncertainty plus Reference_Tolerance (design D25)
    - T67 in a new `scripts/validate/tests/phaseB2.js` (registered in `registry.js`): Partial_RDFs of `water_liquid` from the `traj` detail; g_OO peak position 280(1) pm and height 2.57(5) (Skinner et al. 2013), O–O coordination to the first minimum 4.3(2) (Skinner et al. 2014), first intermolecular g_OH and g_HH peak positions read from Soper 2013; `metricsRdf.js` gains the `intermolecular` option
    - `oil_water` 32 CH₄ + 112 H₂O in 1750 pm, like-neighbour gain ≥ 0.10; `nh3_hcl` 32 NH₃ + 32 HCl in 2400 pm (density from a pre-sweep), ion-pair fraction ≥ 50 %, cluster sizes reported; catalog entries
    - _Requirements: 7.1, 8.1, 24.4, 24.5, 24.6, 24.7, 25.1, 25.2, 25.3, 25.4_

  - [x] 5.25 Add T48 with per-phase timing fractions
    - `wasm-kernel/src/bin/qas_sim/bench.rs` timers for the Charge_Model and the Electrostatics_Solver; T48 runs `water_liquid --bench` under `baseline` and `sqe-dsf` in one invocation and passes at ≤ 2.0×; the same invocation also times `eeqbc-dsf` (task 5.34), report-only, not gating
    - _Requirements: 26.1, 26.2_

  - [x] 5.26 Show charges and dipoles in the Sandbox_UI
    - Split `src/sim/inspectors.js` into `inspectorAtom.js` and `inspectorMolecule.js`; atom partial charge and Formal_Charge, molecule net charge and |μ| in D from snapshots; web-test-runner tests for the fields and for every new preset in the preset selector
    - _Requirements: 9.2, 9.3, 9.4, 9.7_

  - [x] 5.27 Fold decisions for the Phase B presets
    - Fidelity_Reports with `--phase B` for `g15-lj`, `g17-excl`, `g18-cells`, `g19-bo-dyn`, any `g37-*`, `coul-dsf`, `coul-ewald`, `sqe-dsf`, `sqe-ewald`, `eeqbc-dsf`, `eeqbc-ewald`, then `polar-1` built from the accepted ones; the Charge_Model decision compares `sqe-*` and `eeqbc-*` head to head in the same Fidelity_Report (`--phase B`), including the scenes where `sqe-*` falls back to the reference model and the 5.34.5 timings, and `polar-1` uses whichever Charge_Model is accepted; the `qeq-dsf`/`qeq-ewald` reference presets are reported for contrast only and are not fold candidates; DSF α chosen by the DSF − Ewald energy error sweep; `uff-geometric-g15` report for G1
    - Fold or reject per the fold flow; record dispositions, T22/T25/T48 timings, and close G15–G19 and G37 in `docs/physics-gaps.md`
    - _Requirements: 2.2, 2.3, 2.4, 2.5, 2.6, 6.4, 6.5, 23.9_

  - [x] 5.28 Document the electrostatics and re-run deferred Phase A tests
    - `docs/physics-electrostatics.md` (SQE equations with the Δχ term, HSTF parameters, Cordero-based Gaussian radii, the S1 convention, the SQE edge rule and fallback, bond hardness, constant hardness; the EEQBC cutoff CG port of task 5.34 with its cutoff error, open point E1, and measured cost; the plain-QEq reference model; DSF and Ewald parameters; the Charge_Model cost and long-term plan, including the dynamic-charge task 11.10; references) linked from `docs/physics-engine.md`; G16 closed with the Coulomb form in use
    - Re-run every Phase A Target_Test deferred at checkpoint 4 under the new `baseline` and `polar-1`; update the deferral rows and the Ground-Truth table
    - _Requirements: 8.6, 10.4, 10.5, 22.7_

  - [ ]* 5.29 Extend the reporter-independence property test to Charge_Model presets
    - `wasm-kernel/tests/reporter_independence_g19.rs`: generator adds `sqe-dsf` and `sqe-ewald` combined with `g19-bo-dyn`; asserts equal state hashes, equal Charge_Fragment assignments, and equal partial-charge bits for every threshold pair
    - **Property 17: Reporter thresholds do not change trajectories or charges under G19**
    - **Validates: Requirements 21.9, 21.10, 23.7**

  - [x] 5.30 B-LEPS: smooth LEPS gate and conservative barrier surface (G38, G44)
    - Added at checkpoint 4 (maintainer approval 2026-11-24) for the T24 `knallgas_3d_ign`, T27, T28, T33, T66, and T12 deferrals in `UPGRADE_TODO.md`
    - New preset `leps-smooth` built on `BASELINE`: weight the 3D-LEPS correction by a smooth function of the attacker's free valence instead of the binary free-atom test (G38: today the term is off at every transition state), and make the kernel force −∇PE across BO_ON so the PE steps of up to ≈ 23 kJ/mol at the BO_σ = BO_ON crossing (1-2 exclusion and LEPS gate) go away; `BASELINE`, `leps-oh`, `so-quench`, and every other preset stay byte-identical (Property 1)
    - `path/reactions.rs`: Path_Profiles `oh_h2o2` (OH + H₂O₂ → H₂O + HO₂) and `ho2_oh` (HO₂ + OH → H₂O + O₂) with Reference_Dataset barrier and reaction-energy entries (G44: the T33 chain stops at OH)
    - Unit test: under `leps-smooth` the finite-difference gradient of PE equals the kernel force along the `oh_h2` and `h_h2` Path_Profiles (no step at BO_ON)
    - Fold decision: `npm run fidelity -- --item leps-smooth --baseline baseline --candidate leps-smooth --phase A`, judged on T27, the T29 barriers, T66, T12, T24 (`knallgas_3d_ign`), T28, T33, with T5 and T24 `knallgas` re-checked; fold or reject per the fold flow; record the disposition, re-run the `so` Fidelity_Report, update the deferral rows, and close G38 and G44 in `docs/physics-gaps.md` when their tests pass
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 11.2, 11.3, 12.2, 13.5, 16.1, 16.3, 39.10_

  - [x] 5.31 B-HB: hydrogen-bond cohesion in water (G39, G40)
    - Added at checkpoint 4 (maintainer approval 2026-11-24) for the T39 and T41 deferrals in `UPGRADE_TODO.md`; runs after 5.1 (`g15-lj`) and 5.11 (`coul-dsf`) so LJ and Coulomb cohesion are in place
    - New preset `hb-intermol` built on `BASELINE`: exclude or damp the BO_σ of H···O pairs in different BO_Graph fragments in the overcoordination sum (G39: an H-bond contact adds Δ ≈ 0.07 to the saturated donor H and acceptor O, and `overcoord_linear` cancels the attraction), or add an explicit H-bond term; `BASELINE` and every existing preset stay byte-identical (Property 1)
    - Unit test: the `diag_g36.rs` water-dimer O···O scan has a well under `hb-intermol` (reference D_e ≈ 21 kJ/mol at R_OO ≈ 291 pm), and the H₃O sink that G27 closed does not return on `knallgas`
    - Fold decision: `npm run fidelity -- --item hb --baseline baseline --candidate hb-intermol --phase A`, judged on T39 (g_OO peak, D), T41, T40, the dimer scan, and the `water_liquid` block-averaged pressure (G40: ≈ 7800 bar at 997 kg/m³ against ≈ 1 bar), with T24 re-checked; fold or reject per the fold flow; record the disposition, update the deferral rows, and close G39 and G40 in `docs/physics-gaps.md` when their tests pass
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 20.1, 20.4, 20.5_

  - [x] 5.32 B-VAL: π valence, formed-fragment angles, N≡N, and per-element θ₀ (G41, G42, G43, G45)
    - Added at checkpoint 4 (maintainer approval 2026-11-24) for the T34 and T28 deferrals in `UPGRADE_TODO.md` and the open findings of T35 and T36
    - New preset `val-pi` built on `BASELINE`: count BO_π in the over/under-coordination sum (`valence_pi` on today's `baseline`; G41: σ-only valence makes O=O and N–N look under-coordinated, so O₂ and N₂ form O₄–O₁₆ and N₄/N₆ clusters at 298 K), and generate angle terms for fragments formed during a run (G42: every O₃ is a 60° ring of 153–155 pm bonds, reference 127.17 pm and 116.8°); `BASELINE` and every existing preset stay byte-identical (Property 1)
    - `parse_smiles` accepts `#`, with a bond-order-dependent N–N well (σ + π + π) or a triple-bond pair row (G43: N₂ is seeded as a single N–N with a per-scene 941.2 kJ/mol `bond_de` at 145 pm; real N≡N is 109.8 pm); keep the SMILES isotope/charge-bracket test and Property 1 passing
    - Per-element θ₀ in the angle table (N 106.7°; G45: `uff_angle` gives N the tetrahedral 109.5°, NH₃ settles at 110.7–111.3°) as part of `val-pi` or its own preset
    - Fold decision: `npm run fidelity -- --item val --baseline baseline --candidate val-pi --phase A`, judged on T34, T36, T28, T35, with T5, T11, and T24 re-checked; fold or reject per the fold flow; record the disposition, update the deferral rows, and close G41, G42, G43, and G45 in `docs/physics-gaps.md` when their tests pass
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 13.2, 17.3, 18.2, 18.4_

  - [x] 5.35 B-LEPS2: conservative reactive entrance channel (G38, follow-up of 5.30)
    - Added at checkpoint 6 (maintainer approval 2026-11-29). Task 5.30 showed that the `knallgas`, `h2_f2` and `h2_cl2` chemistry of `baseline` rests on the old 3D-LEPS block: with only that block removed, T5 gives `oh=0`, T9 `HF=0` and T29 HCl 8 (`docs/physics-leps-smooth.md`, "Why the chemistry stops")
    - Diagnosis: separate the three parts of the old block, its energy term, its non-gradient force (the part of the kernel force that is not −∇PE), and its PE step at BO_σ = BO_ON, with diagnostic presets or an ignored test in `wasm-kernel/tests/` that switch each part off on its own; run `knallgas` (T5), `h2_f2` (T9), `h2_cl2` (T29) and the `oh_h2`, `h_h2`, `cl_h2`, `h_cl2` Path_Profiles; record which part drives each reaction in `docs/physics-leps-smooth.md` or a new `docs/physics-leps-cons.md`
    - New preset (e.g. `leps-cons`) built on `BASELINE`: an entrance-channel term that keeps the driving part found by the diagnosis with force = −∇E (no PE step at BO_ON); `BASELINE` and every existing preset stay byte-identical (Property 1)
    - Unit test: under the new preset the finite-difference gradient of PE equals the kernel force along the `oh_h2`, `h_h2`, `cl_h2` and `h_cl2` Path_Profiles
    - Fold decision: `npm run fidelity -- --item leps --baseline baseline --candidate <preset> --phase A`; the candidate must keep T5, T9 (gates) and T29 passing and lower the T27 (`oh_h2`) and T29 (`cl_h2`, `h_cl2`) barrier errors against `baseline`; T24 (`knallgas`, `knallgas_3d_ign`), T12, T33 and T66 re-checked; fold or reject per the fold flow; record the disposition, update the deferral rows, and close G38 in `docs/physics-gaps.md` if its tests pass
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 11.2, 11.3, 12.2, 12.5, 13.4, 13.5_

  - [x] 5.37 Scope the `hb-intermol` small-bond-order overcoordination force to the damped H···O pairs
    - Added at checkpoint 6 (maintainer approval 2026-11-29). The 5.31 fold keeps the overcoordination force for pairs with B < 1e-4 (`forces.rs`: with `hb_intermol` set only B + B_π = 0 is skipped) for every pair, not only for the H···O pairs that `pair::hb_damp` damps; this changed 12 `baseline` manifest cells (`.check/t531/hb-fold-cells.txt`), among them scenes with no H–O pairs (`ammonia_gas`, `mol_nh3`, `isotope_ch4`, `n2_h2`, `nh3_hcl`)
    - New preset (e.g. `hb-scoped`) built on `BASELINE`: the B < 1e-4 terms are kept only for the inter-fragment H–O pairs damped by `pair::hb_damp` and skipped for every other pair, as before 5.31; the force stays −∇E; `BASELINE` and every existing preset stay byte-identical (Property 1)
    - Unit tests: `tests/hb_intermol_gradient.rs` passes under the new preset; the overcoordination force of a non-H–O pair with B < 1e-4 is zero under it
    - Fold decision: `npm run fidelity -- --item hb --baseline baseline --candidate <preset> --phase A`, with T39, T41, T44, T45, T67 and the dimer scan re-checked; fold or reject per the fold flow; record the disposition, the manifest `allowed_changes` entry, and the T45/T67 deferral rows
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.2, 20.1, 24.3, 24.4, 24.6_

  - [x] 5.38 Fix the T30 OH⁻ identification and the Property 3 preset generator
    - Added at checkpoint 6 (maintainer approval 2026-11-29); test code only, no kernel change and no preset
    - (a) `scripts/validate/tests/phaseA2.js`: T30 identifies an OH⁻ by its fixed charge −1.33, which a Charge_Model overwrites (under `polar-1` it finds 2–3 OH⁻ at load, task 5.28). Identify an OH⁻ by topology (an O with one H and no other partner in the frame-0 bond list) or by Formal_Charge −1, so T30 finds the 4 OH⁻ of `neutralization_3d` under every preset; `phaseA2.test.js` gains a row with Charge_Model charges; the T30 metrics under `baseline` stay unchanged
    - (b) `scripts/parity/experiments.test.js`: the Property 3 generator sends `dsf-long` to scenes with more than 128 atoms, which the kernel rejects (`elec.rs` `DSF_LONG_MAX_ATOMS`); filter the generated presets by each scene's size constraints so every generated case is a scene × preset pair the kernel accepts
    - _Requirements: 4.2, 14.3, 14.4_

  - [x] 5.39 Gate T44 on R_OO
    - Added at checkpoint 6: the T44 `definition` Threshold_Update proposed by task 5.31 was approved by the maintainer on 2026-11-29 (`UPGRADE_TODO.md` "Approved Threshold Updates"); test code only, no kernel change and no preset
    - `scripts/validate/tests/phaseB.js` `checkT44`: pass also needs R_OO within the `water_dimer.R_OO` band, 291.2 ± 15.06 pm (Klopper et al. 2000, R_e 291.2 ± 0.5 pm, plus Reference_Tolerance); D_e, R_OO and both bands stay in the output; the R_OO condition applies only while the approval row exists (read with `parseApprovals`), so the old definition applies without it; `phaseB.test.js` covers both cases
    - Expected result: T44 fails on R_OO under `baseline` (273.7 pm; the relaxed dimer bends 26° off linear because no term favours a linear O–H···O). Record a T44 row in `UPGRADE_TODO.md` "Phase B checkpoint: approved deferrals" with the metric, the cause, and the follow-up (a directional H-bond term, judged with T45 and T67), for maintainer approval at checkpoint 6
    - _Requirements: 2.5, 8.6, 24.3_

  - [ ] 5.40 Redefine the reaction Target/Gate tests for a conservative surface
    - Added at checkpoint 6 (maintainer decision 2026-11-30: go conservative, G38). The `knallgas`, `h2_f2` and `h2_cl2` reactions of `baseline` run on the old 3D-LEPS block's non-gradient force, which does work on every close encounter (task 5.35, `docs/physics-leps-cons.md`). `leps-cons` (force = −∇E, no PE step) puts the barriers on their references (oh_h2 20.45/20.50, h_h2 39.96/40.17, cl_h2 32.95/32.89, h_cl2 7.09/7.11, f_h2 5.91/5.94, h_f2 9.49/9.50 kJ/mol; Fidelity_Score 0.3726 → 0.0625, `docs/fidelity/leps-20261130.md`), but T5 and T9 fail and T29 and T24 collapse. The cause is the test conditions: T5 runs 4.5 ps at 298 K after the photon spark (which photolyses all 4 O₂, `.check/t540/p-k0.tsv`), T9 0.75 ps at 298 K, T29 needs 32 HCl in 30 ps, and T24 has fixed windows, which is too short and cold for barrier-limited chemistry. Real H₂/O₂, H₂/F₂ and H₂/Cl₂ mixtures need ignition (spark, heat or photolysis) and react by chain propagation
    - Test-definition work only: no kernel physics change, no new KernelConfig_Preset, `BASELINE` unchanged. The new conditions are run settings (bath, frames, seed, photon energy); no scene variant was needed, so the `knallgas` scene, its seed 11, T4 and the start-hash manifest stay as they are (Req 12.5). The CLI accepts the task 5.35 diagnostics as preset names `<preset>+leps-block=<mode>` (`args.rs`, `matrix/spec.rs`), so the Validation_Suite can run under them
    - Scope: T5 (`knallgas`), T9 (`h2_f2`), T24 (`knallgas`, `knallgas_3d_ign`), T29 (`h2_cl2`), and every other test that leans on the old block. Find which by running the Validation_Suite (with SEEDS) under `baseline`, `leps-cons` and the `--leps-block off` diagnostic (`baseline+leps-block=off`) and listing the tests whose outcome changes. Candidates from task 5.35 (`.check/t535/`): T21 (seed sweep 1/6 → 0/6), T32 (4/6 → 0/6; the old block also acts on free F⁻/Cl⁻ ions next to a water H–O, so this is ion behaviour, not a reaction), T12 and T33 (identical under both presets, probably not affected; confirm). For a test whose `baseline` pass comes from the old block acting on a non-reactive system (T32), record the finding and propose either a definition or no change, with the reason
    - For each affected test, propose a `definition` Threshold_Update based on real experimental conditions:
      - ignition with the existing `Spark` (photon), `Photolysis` or `ThermalPulse` kinds and a sourced energy: the photon energy of a stated wavelength in the measured absorption band of O₂, F₂ or Cl₂, or a pulse temperature and duration tied to a measured ignition temperature;
      - bath temperature and run length that give barrier-limited steps a fair number of attempts: estimate the expected reactive events per window from the reference barriers with transition-state theory or Arrhenius (k = A·exp(−E_a/RT), A from a cited evaluation or the kernel collision rate), the number densities and the volume, and state the expected product count with its 95 % Poisson interval. Delivered as a mass-action integration of the cited elementary steps over the window (`scripts/validate/rates/mechanism.js` `integrate`, `poissonRange`, `poissonFloor`; steps in `rates/sourcedMechanisms.js`) instead of a Rate_Estimator count ↔ rate conversion. Scale check: exp(−E_a/RT) is 2.6·10⁻⁴ for 20.5 kJ/mol at 298 K and 0.19 at 1500 K; for the kernel O + H₂ barrier (44 kJ/mol) it is 1.9·10⁻⁸ at 298 K;
      - pass criteria as product counts per ignition event (e.g. HCl per photolysed Cl₂, H₂O per ignition) or as a yield relative to the estimated expectation, counted as molecules (fragments), not as bonds. Delivered: product molecules summed over seeds +0..+5 at or above the 1 % Poisson floor of the mechanism expectation; the per-seed counts, Σ/λ and the product per photolysed molecule are reported;
      - discrimination: each new definition must still fail on a physically wrong kernel. Show that it fails a no-reaction control (the same run without ignition, or `--leps-block off`) and a wrong product (O₂ lost to O₄–O₁₄ clusters, no HF or HCl formed, F₂ or Cl₂ left). Where the old block reacts without ignition, add a no-ignition check of the reactants, as T4 does for `knallgas`;
      - each definition cites its source (e.g. evaluated elementary rate constants such as Baulch et al., J. Phys. Chem. Ref. Data 34, 757 (2005) for H₂/O₂, the NIST Chemical Kinetics Database, measured ignition temperatures or photolysis quantum yields) or gives its derivation in `docs/physics-leps-cons.md` or a new `docs/test-redefinition.md`; no value comes from an unnamed source
    - Record every proposal in `UPGRADE_TODO.md` "Proposed Threshold Updates" (test id, kind `definition`, old and new definition, Reference_Dataset entry or derivation, cost, proposer task 5.40, approver left blank). Implement each new definition behind its approval row, read with `parseApprovals` as task 5.39 did for T44, so the Validation_Suite keeps the old definition until approval (Req 2.5, 12.4); the tests cover both cases (`reactionYield.test.js`, `reactionProposed.test.js`). The measurement-only switch `node scripts/validate.js <ids> --config <preset> --proposed` applies the proposed definitions; the default run never does
    - Measure: run every proposed definition and its controls on seeds +0..+5 under `baseline`, `leps-cons` and `baseline-pre-b` (also run: `baseline+leps-block=off`); report per test and preset the metrics, the pass count, the expected count from the estimate, and whether the definition discriminates (fails the controls and the wrong-product case). Record the table in `UPGRADE_TODO.md` next to the proposals and the logs in `.check/t540/`
    - Cost: report the wall time of each new definition, the change of the full `node scripts/validate.js` run (about 75 min today) and of `--gates-only`, and T22/T25 (budgets 4 ms and 8 ms per frame) for any scene the definitions touch. Aim at no more than about 10 % added to the full run; state a larger cost in the Threshold_Update for approval
    - Stop: the task ends with the proposals recorded and waits for maintainer approval of the definitions; task 5.36 uses only approved definitions
    - Delivered (2026-11-30, `docs/test-redefinition.md`): five `definition` rows, T5 `40000`, T9 `6000`, T24 `40000`, T29 `20000` and T21 `0` (T21 removed); no change for T32 (ion model, G46), T19, T17, T27, and T12/T33 confirmed independent of the block. Code: `scripts/validate/tests/reactionDefs.js`, `reactionYield.js`, `baselineProposed.js` (T5, T9), `experimentsT24Proposed.js`, `phaseA1.js` (T29), `experiments.js` (T21). Under `--proposed`, `baseline` and `baseline-pre-b` pass T5 and T9, `leps-cons` T5 only; T24 (`knallgas_3d_ign` no-ignition block) and T29 fail under every preset. The two kernel faults found are G49 (reactions without ignition at 1500 K) and G50 (`leps-cons` exit-channel wells) in `docs/physics-gaps.md`, now tasks 5.42 and 5.41. All five rows were approved by the maintainer on 2026-11-30 (`UPGRADE_TODO.md` "Approved Threshold Updates"; a per-seed floor the maintainer first added was withdrawn the same day)
    - _Requirements: 2.5, 8.3, 8.6, 12.3, 12.4, 12.5, 13.3, 13.4, 13.5, 15.4, 37.3_

  > **Parked 2026-11-30 (maintainer decision): physics frozen at the current BASELINE; work moves to the UI spec; resume from 5.41.** (applies to 5.41, 5.42 and 5.36; no checkbox or task ID changed)
  - [ ] 5.41 Remove the post-barrier wells of `leps-cons` (G50)
    - Added on 2026-11-30 by the maintainer decision that approved the task 5.40 definitions. Under `leps-cons` the F–H–H and Cl–H–H collinear profiles have wells 15.9 and 45.6 kJ/mol below HX + H after the barrier (`baseline` and `baseline-pre-b` ≤ 0.8 kJ/mol); F and Cl stay stuck on H₂ as H₂F / H₂Cl / HCl₂, so under `leps-cons` the approved T9 gives HF 3 over six seeds (floor 8) and T29 HCl 82 (floor 155) (`.check/t540/wells.out`, `docs/physics-gaps.md` G50)
    - First, test code only: update the unit tests that assume no approval rows in `UPGRADE_TODO.md`. With the task 5.40 rows approved, 14 of the 271 `scripts/validate` node tests fail: `fidelity.test.js` (4: the stubbed fold runs meet the multi-run T5/T9 cases), `tests/baseline.test.js` (1: T5 bond-type check), `tests/experiments.test.js` (3: T21 in the registry and the Matrix_Spec), `tests/reactionProposed.test.js` (2: "the repo has no approval rows yet", T21 in `EXPERIMENTS`) and `tests/realism.seeds.test.js` (4: seed blocks T5, T9, T21). Each test either passes an explicit `UPGRADE_TODO.md` text (`''` for the old definitions) or asserts the approved state; no assertion is dropped without a replacement
    - New preset (e.g. `leps-cons2`) built on `BASELINE`, conservative like `leps-cons` (force = −∇E, no PE step), with the exit-channel wells removed (for example the F–H–H and Cl–H–H entrance-channel parameters fitted to the barrier and to the absence of a well, as G50 proposes): along the `f_h2` and `cl_h2` Path_Profiles, and every other profile, no point after the barrier lies more than 1 kJ/mol below the HX + H products, and each barrier stays within its current `leps-cons` error of the reference (oh_h2 20.45 vs 20.50, h_h2 39.96 vs 40.17, cl_h2 32.95 vs 32.89, h_cl2 7.09 vs 7.11, f_h2 5.91 vs 5.94, h_f2 9.49 vs 9.50 kJ/mol); `BASELINE`, `leps-cons` and every existing preset stay byte-identical (Property 1)
    - Unit test (e.g. in `tests/leps_cons_gradient.rs` and `path.rs`): under the new preset the finite-difference gradient of PE equals the kernel force along the `oh_h2`, `h_h2`, `cl_h2`, `h_cl2`, `f_h2` and `h_f2` Path_Profiles, and no point of the `f_h2` and `cl_h2` exit channels lies more than 1 kJ/mol below the products
    - Run the approved T9 and T29 under the new preset (`node scripts/validate.js T9 T29 --config <preset>`), with T5 and T24 as checks; record the per-seed counts, the sum against the floor and the no-ignition blocks. The T29 gating no-ignition block is expected to fail until G49 is fixed (task 5.42)
    - Fold decision: `npm run fidelity -- --item leps --baseline baseline --candidate <preset> --phase A` under the approved definitions; fold or reject per the fold flow (on fold, the pre-fold physics stays selectable as a named preset and the manifest gains an `allowed_changes` entry); record the disposition in `UPGRADE_TODO.md` and update G50 in `docs/physics-gaps.md`
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 11.2, 11.3, 12.2, 12.5, 13.4, 13.5_

  - [ ] 5.42 Diagnose and fix the reactions that occur without ignition at 1500 K (G49)
    - Added on 2026-11-30 by the maintainer decision that approved the task 5.40 definitions. At 1500 K with no ignition every preset converts H₂ + O₂ to H₂O₂/H₂O (and HO₂, HO₄) and H₂ + Cl₂ to HCl; real gas makes ≤ 2·10⁻³ initiations over six seeds in that window (`.check/t540/thermal.out`, `p-k60.tsv`, `p-k3d.tsv`, `p-cl2.tsv`; `docs/physics-gaps.md` G49), so the gating no-ignition blocks of the approved T24 `knallgas_3d_ign` and T29 fail under every preset
    - Diagnosis: in the no-ignition runs of `knallgas`, `knallgas_3d_ign` and `h2_cl2` at 1500 K, find the initiation path: which pair or triple forms the first radical or product (the first BROKEN/FORMED `--events` lines and the fragments at that frame), and its barrier on the kernel surface (e.g. new four-centre `h2_o2` and `h2_cl2` Path_Profiles) against the reference. References: H₂ + O₂ → HO₂ + H is about 230 kJ/mol endothermic (ΔrH 230.3 kJ/mol, ATcT); the H₂ + Cl₂ initiation is Cl₂ + M → 2 Cl + M (k = 3.85·10⁻¹¹ exp(−196 kJ/RT) cm³ s⁻¹, Baulch et al. 1981); the concerted four-centre H₂ + X₂ path is not the thermal mechanism (Sullivan, J. Chem. Phys. 46, 73 (1967)). Record the finding in `docs/physics-gaps.md` G49
    - Fix as a new preset built on `BASELINE` (it may build on the task 5.41 preset), conservative (force = −∇E, no PE step); `BASELINE` and every existing preset stay byte-identical (Property 1). The preset must make the no-ignition blocks of the approved T24 `knallgas_3d_ign` and T29 keep every H₂, O₂ and Cl₂ on every seed +0..+5, keep the ignited T5, T9, T24 and T29 yields at or above their floors, and leave the Path_Profile barriers of the preset it builds on unchanged
    - Unit tests: under the new preset, −∇E along every new Path_Profile, and the initiation-path barrier at or above its sourced reference value
    - Fold decision: `npm run fidelity -- --item leps --baseline baseline --candidate <preset> --phase A` under the approved definitions; fold or reject per the fold flow; record the disposition in `UPGRADE_TODO.md` and update G49 in `docs/physics-gaps.md`
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 8.3, 11.1, 11.2, 11.3, 12.4, 12.5, 13.4, 13.5_

  - [ ] 5.36 Fold the conservative entrance channel and pass the redefined T24/T5 on every seed
    - Added at checkpoint 6 (maintainer approval 2026-11-29); rewritten after the maintainer decision of 2026-11-30 (go conservative, G38); updated on 2026-11-30 after the maintainer approved the task 5.40 definitions. Runs after tasks 5.41 (G50) and 5.42 (G49) and uses only approved definitions (`UPGRADE_TODO.md` "Approved Threshold Updates": T5 `40000`, T9 `6000`, T24 `40000`, T29 `20000`, T21 `0`)
    - History (diagnosis, kept for the record): under `baseline` (`val-pi`, task 5.32) T24 `knallgas` H₂O was 5, 5, 1, 4, 5, 4 and the T5 Seed_Sweep 5/6; T24 `knallgas` passed on every seed when spec 1 closed and regressed across the Phase B folds (5.27: seed +0 3; 5.31: seeds +3, +4, +5 below 4; 5.32: seed +2 1). The task 5.35 diagnosis showed that the `knallgas` chain under the old `baseline` rests on the old 3D-LEPS block's non-gradient force (`docs/physics-leps-cons.md`), so restoring the old definitions on the old block is no longer the goal
    - Candidate: the best conservative candidate from tasks 5.35 (`leps-cons`), 5.41 (e.g. `leps-cons2`) and 5.42 (the G49 fix), which may combine `leps-cons2` with the G49 fix in one preset built on `BASELINE` (on the folded `BASELINE` where 5.41 or 5.42 already folded a part); force = −∇E, no PE step; as a new preset, `BASELINE` and every existing preset stay byte-identical (Property 1); the candidate keeps the gradient tests of `leps-cons`, 5.41 and 5.42 (`path.rs`, `tests/leps_cons_gradient.rs`) passing
    - Fold decision: `npm run fidelity -- --item leps --baseline baseline --candidate <preset> --phase A` under the approved definitions; fold into `BASELINE` only on an accept verdict
    - Acceptance, under the folded `BASELINE` and the approved definitions: T5 and T24 `knallgas` pass (Σ H₂O ≥ 5 over seeds +0..+5; no per-seed floor, a larger span if more margin is needed); Gate_Tests 15/15, including T9; no Phase B gain lost (T41, T39 r_peak, T44 D_e, T35, T36, and the `polarity`, `hb` and `val` Fidelity_Scores no worse than before the fold); barrier errors at or below the `leps-cons` levels (oh_h2 20.447 vs 20.50, h_h2 39.96 vs 40.17, cl_h2 32.952 vs 32.89, h_cl2 7.087 vs 7.11, f_h2 5.91 vs 5.94, h_f2 9.49 vs 9.50 kJ/mol; T27 and T29 report oh_h2, cl_h2 and h_cl2)
    - On fold: keep the pre-fold physics selectable as a named preset (e.g. `baseline-pre-cons`), add the manifest `allowed_changes` entry, record the disposition in `UPGRADE_TODO.md` ("What NOT to change", an RE 5.36 row, the T5/T9/T24/T29 rows, the T21 and SEEDS rows of the Ground-Truth table, and the deferral rows), and close G38 in `docs/physics-gaps.md` if its tests pass. On reject: keep `baseline`, keep the preset selectable, and record the disposition and the failing metrics for checkpoint 6
    - Note on the task 5.40 text: a cancelled earlier run changed parts of the task 5.40 text in this file. On 2026-11-30 the 5.40 text was reviewed against what 5.40 delivered (`docs/test-redefinition.md`) and corrected, with its checkbox left as it was: the T5 photon spark photolyses all 4 O₂ (not one); the new conditions are run settings only (no scene variant) plus the `<preset>+leps-block=<mode>` diagnostic names; the expectation comes from the mass-action integration in `rates/mechanism.js`, not from the Rate_Estimator; the pass is the summed 1 % Poisson floor; the `--proposed` command has no `SEEDS`; `baseline+leps-block=off` was measured too; and a "Delivered" bullet records the outcome
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 8.4, 8.6, 11.2, 11.3, 12.2, 12.4, 12.5, 13.4, 13.5_

> **Parked 2026-11-30 (maintainer decision): physics frozen at the current BASELINE; work moves to the UI spec; resume from 5.41.** (applies to checkpoint 6; no checkbox or task ID changed)
- [ ] 6. Checkpoint - Phase B polarity
  - T42–T48 and T67 pass on every seed or have approved deferrals (`UPGRADE_TODO.md` "Phase B checkpoint: approved deferrals", approved 2026-11-29 for T42, T43, T45, T46, T47 and T67, plus the T44 R_OO row from task 5.39); T44 (D_e) and T48 pass; the outcomes of tasks 5.35–5.42 are recorded: 5.35 fold disposition and G38 status, 5.37 fold disposition with the `hb` re-run, 5.38 T30 measurable under every preset and Property 3 generating only accepted scene × preset pairs, 5.39 T44 gated on R_OO, 5.40 redefined reaction tests approved by the maintainer on 2026-11-30 (the five `definition` Threshold_Updates in "Approved Threshold Updates", with the `baseline`/`leps-cons`/`baseline-pre-b` measurements and the cost), 5.41 conservative preset without the `leps-cons` exit-channel wells (wells, barriers, the approved T9 and T29 under it, fold disposition, G50 status), 5.42 G49 initiation path, its fix preset (the T24 `knallgas_3d_ign` and T29 no-ignition blocks under it), fold disposition and G49 status, 5.36 fold disposition and G38 status; T5 and T24 `knallgas` pass under `baseline` with the approved definitions, Σ H₂O ≥ 5 over seeds +0..+5 (required before Phase C, maintainer decisions 2026-11-29 and 2026-11-30; per-seed floor withdrawn 2026-11-30); deferred Phase A tests re-run and their status recorded; Gate_Tests 15/15; Golden_Test, Properties 1–3 pass; T22 and T25 within budget. Ensure all tests pass, ask the user if questions arise.

> **Parked 2026-11-30 (maintainer decision): physics frozen at the current BASELINE; work moves to the UI spec; resume from 5.41.** (applies to Phase C (7 and 8); no checkbox or task ID changed)
- [ ] 7. Phase C: dynamic composition and decay
  - [ ] 7.1 Replace `MAX_ATOMS` with a scene-load Atom_Capacity
    - Design D19 and Component 23: `ATOM_CAPACITY_LIMIT = 4096`, `MIN_CAPACITY = 512`, `HEADROOM = 256`, `MAX_NBR = 320`; `State::with_capacity`, `Scratch::with_capacity`, `CellList::with_capacity`; runtime `st.cap` and `st.pair_words` replace `MAX_ATOMS` and `PAIR_WORDS` in `types.rs`, `scratch.rs`, `forces.rs` (`const WORDS`), `report.rs`, `integrator.rs`, `align.rs`, `bonds.rs`, `manybody.rs` (stack array moved to `scratch`), `scenes.rs`, `lib.rs`, and `bin/qas_sim.rs`; neighbour-bounded `pair_cap` with an overflow check before each push (`OBS_FAULT`, `PairCapacity`); row-limited bitset clears; scene load rejects scenes above the limit; `wasm_add_atom` returns −1 when no slot is free
    - Measure: `--bench` T22 and T25 before and after; Wasm_Build `memory.buffer.byteLength` after loading `water_liquid`, `knallgas_3d`, and a 4096-atom argon lattice; record both in `UPGRADE_TODO.md`. A budget overrun is handled only by a proposed Threshold_Update with the measured cost (no fallback to 512)
    - Example tests: the 4096-atom lattice loads in the CLI and the Wasm_Build with equal initial hashes; a 4097-atom scene is rejected with the limit message
    - Acceptance: Golden_Test, Property 1, and `alloc.rs` pass
    - _Requirements: 3.2, 6.1, 6.6, 6.7, 6.8, 6.9, 6.11, 34.2_

  - [ ] 7.2 Build the Nuclide_Table and Element_Table sources and generators
    - `scripts/tables/build.js`: fetch IAEA LiveChart `ground_states` and `decay_rads` for the nuclides listed in design Component 11, NIST ASD ionization energies, electron affinities, and the spin–orbit columns `so_atom_kj`, `so_oh_kj` from task 3.17; compute 64-point allowed-shape β CDFs; write `reference/nuclides.v1.json`, `reference/elements.v1.json` (Open Babel χ, J, R; UFF x₁/D₁ for the 7 new elements), and `wasm-kernel/src/tables/{nuclides,elements,ionization}.inc`
    - `scripts/tables/check.js` regenerates in memory and fails on any difference; run it in the Check_Command `spec` stage
    - _Requirements: 7.3, 7.4, 28.1, 28.2, 28.3, 28.4, 39.6_

  - [ ]* 7.3 Write property test for generated tables in `scripts/tables/check.test.js`
    - **Property 22: Generated kernel tables equal their JSON source**
    - **Validates: Requirements 28.4**

  - [ ]* 7.4 Write property test for tabulated decays in `scripts/tables/decays.test.js`
    - **Property 23: Every tabulated decay conserves nucleons and charge, and its Q-value matches the masses**
    - **Validates: Requirements 28.5, 28.6**

  - [ ] 7.5 Expand the element set to 24 indices
    - `EL_SYMS` in `layout.rs`, `bin/qas_sim/output.rs`, and `qas_sim.rs` gain He, Li, Be, B, Ne, Al, Si at 16–22; `N_ELEMENTS = 24`; `EL_TABLE` and the pair table from the generated includes; `copy_el_table` and `load_pair_table` remap 16-element inputs; new pairs non-bonding (noble flag); `src/data/elements*.js` gain the new elements in a new split file
    - Acceptance: Property 1 passes
    - _Requirements: 3.4, 28.2, 28.3_

  - [ ] 7.6 Implement the Atom_Composition model
    - `wasm-kernel/src/physics/composition.rs`: `Composition` buffers, `N_NATURAL`, `derive(st, slot)`; load from `el_idx`, bracket SMILES, and D9 formal charges; Natural atoms keep their stored mass; bracket grammar `[<A>?<sym><charge>?]` in `layout.rs::parse_smiles`; `--atoms` prints `z n ne q formal`
    - _Requirements: 27.1, 27.2, 27.3, 27.4, 27.5, 27.6, 27.7_

  - [ ]* 7.7 Write property test for derived properties in `wasm-kernel/tests/composition_derive.rs`
    - **Property 21: Derived atom properties follow the composition**
    - **Validates: Requirements 27.2, 27.3, 27.4, 27.5, 27.6**

  - [ ] 7.8 Implement the Energy_Ledger
    - `wasm-kernel/src/physics/ledger.rs`: eight columns per frame, thermostat work from the O step, rest-mass column; `--obs` and Matrix_Row `ledger_sum`, `ledger_drift_max`; Observables extension to `OBS_LEN` 20 (including `frag_changes` and `fault_code`)
    - _Requirements: 29.3, 33.8_

  - [ ] 7.9 Implement the Composition_API
    - `composition::apply_op` with the six operations, validation and error codes, most-abundant-nuclide rule, momentum-preserving mass change, IE/EA energies by charge state, Composition_Events (capacity 128); `pending_ops` ring drained at frame start; CLI `--tickle <frame>:<slot>:<op>`; wasm `wasm_tickle`, `wasm_comp_events`
    - _Requirements: 4.4, 29.1, 29.2, 29.3, 29.4, 29.5, 29.6, 30.1, 30.2_

  - [ ] 7.10 Extend the inactive-models test to composition code paths
    - `wasm-kernel/tests/inactive_models.rs` covers Natural_Mode scenes with the composition buffers present and an empty op queue
    - _Requirements: 3.3_

  - [ ]* 7.11 Write property test for composition operations in `wasm-kernel/tests/composition_ops.rs`
    - **Property 24: Composition operations round trip, and invalid ones change nothing**
    - **Validates: Requirements 29.2, 29.3, 29.4, 29.5, 29.7**

  - [ ]* 7.12 Write property test for sequential ionization in `wasm-kernel/tests/composition_ionization.rs`
    - **Property 25: Sequential ionization costs the sum of ionization energies**
    - **Validates: Requirements 30.1, 30.2, 30.4**

  - [ ] 7.13 Implement electron transfer and `harpoon_nacl` with T52
    - `wasm-kernel/src/physics/transfer.rs` (design Component 13), preset `etransfer`; scene `harpoon_nacl` (16 Na + 16 Cl, 4000 pm, 298 K, 6000 frames) with `dsf-long` and an entry in a new `src/data/experimentCatalogPhaseC.js`; IE(Na), EA(Cl), and R_c entries; T52 in `scripts/validate/tests/phaseC.js`
    - _Requirements: 2.1, 7.1, 31.1, 31.2, 31.3, 31.4, 31.5_

  - [ ]* 7.14 Write property test for electron transfer in `wasm-kernel/tests/transfer.rs`
    - **Property 26: Electron transfer conserves charge and energy**
    - **Validates: Requirements 31.1, 31.2, 31.3**

  - [ ] 7.15 Implement the Decay_Engine
    - `wasm-kernel/src/physics/decay.rs`: per-nuclide p = −expm1(−λ·s·Δt); keyed draws; modes α, β⁻, β⁺, EC, γ, n; shake-off electrons; exact energy and momentum closure (design Component 14); Decay_Log (capacity 256) with overflow counting; preset `decay`; CLI `--decay-scale` and Decay_Events in `--events`; wasm `wasm_set_decay_scale`, `wasm_decay_log`
    - Unit tests: one fixed-key event per mode (⁸Be, ³H, ²²Na β⁺ and EC, ⁴¹Ar)
    - _Requirements: 2.1, 32.1, 32.2, 32.3, 32.4, 32.5, 32.6, 32.7, 32.8_

  - [ ]* 7.16 Write property test for decay probability in `wasm-kernel/tests/decay_probability.rs`
    - **Property 27: Decay decisions follow the per-substep probability**
    - **Validates: Requirements 32.1**

  - [ ]* 7.17 Write property test for decay conservation in `wasm-kernel/tests/decay_conservation.rs`
    - **Property 28: Decay events conserve nucleons, charge, energy, and momentum**
    - **Validates: Requirements 32.2, 32.3, 32.4, 32.5, 32.6**

  - [ ]* 7.18 Write property test for Decay_Log overflow in `wasm-kernel/tests/decay_overflow.rs`
    - **Property 29: Decay_Log overflow does not stop decays**
    - **Validates: Requirements 32.7**

  - [ ] 7.19 Implement Particle_Transport
    - `wasm-kernel/src/physics/particles.rs`: buffer of 256, 25 pm segments, ESTAR/ASTAR stopping tables (water, Ar) in `reference/stopping.v1.json` and a generated include, deposition by electron count within 200 pm, ionization through `apply_op`, secondary electrons, KE cap 50 kJ/mol per atom per substep, e⁻/α/e⁺ stop rules, γ and ν escape, non-finite check with `OBS_FAULT` (design Component 15)
    - Unit tests: positron gives two opposite 511 keV photons; α stop gives a neutral He atom
    - _Requirements: 33.1, 33.2, 33.3, 33.4, 33.5, 33.6, 33.7, 33.10_

  - [ ]* 7.20 Write property test for ledger closure in `wasm-kernel/tests/ledger.rs`
    - Generated `decay_chain`-like and `harpoon_nacl`-like scenes with γ = 0; extended with `fh-tunnel` scenes in task 9.5
    - **Property 30: The Energy_Ledger closes and states stay finite**
    - **Validates: Requirements 33.8, 33.10, 36.3**

  - [ ]* 7.21 Write property test for repeatability in `wasm-kernel/tests/determinism_repeat.rs`
    - Extend the existing test with `decay` and `etransfer` presets and a 1-thread vs default-thread Matrix_Sweep comparison
    - **Property 4: Runs are reproducible across repeats and thread counts**
    - **Validates: Requirements 5.2, 5.4**

  - [ ] 7.22 Add the composition experiments T49, T50, T51, and T53
    - `isotope_h2_d2` (64 H₂ + 64 D₂ as `[2H][2H]`, 3200 pm, 298 K, 6000 frames), T49 against 1.413670 and the ω_e ratio (D₂ ω_e entry read from the NIST WebBook); `half_life` (1000 ⁴¹Ar, s for t½,eff = 3 ps, 10000 frames), T50 with the exponential fit and 3σ binomial band; `decay_chain` (120 H₂O + 4 HTO + 4 [²²Na⁺] + 4 [Cl⁻] + 4 [⁸Be] in 1564 pm, s for t½,eff(²²Na) = 3 ps, 10000 frames), T51 ledger and conservation per frame; T53 `--bench` of `water_cluster` and `knallgas_3d` with composition present vs `baseline`, ≤ 1.05×; entries in `experimentCatalogPhaseC.js`
    - _Requirements: 8.1, 34.1, 34.2, 34.3, 34.4_

  - [ ] 7.23 Expose composition and decay in the browser
    - Snapshot v2 in `src/sim/simProtocolLayout.js`, `simProtocolDecode.js`, `simCoreSnapshot.js` (composition and charges, version-1 decode kept); `simClient.tickle(slot, op)` and the worker command in `simCoreControlCmds.js`, applied at the next frame start; Inspector Z, N or "natural", n_e, symbol, mass number, and six buttons; Experiment_HUD decay counts by mode and the Decay_Time_Scale label; web-test-runner tests
    - _Requirements: 4.4, 9.3, 9.5, 9.6, 9.7, 32.9_

  - [ ]* 7.24 Write property test for the snapshot round trip in `src/sim/simProtocol.composition.test.js`
    - **Property 20: Composition round trips through the snapshot**
    - **Validates: Requirements 27.8**

  - [ ] 7.25 Extend parity to composition and decay
    - `scripts/parity/experiments.js` compares the Decay_Log, Composition_Events, and charge bits for the Phase C experiments; generator of `scripts/parity/experiments.test.js` gains `--tickle` events and the `decay` and `etransfer` presets
    - _Requirements: 4.2, 4.3, 4.4_

  - [ ] 7.26 Allocation coverage, fold decisions, and documentation for Phase C
    - `alloc.rs` adds `decay` on `decay_chain`, `decay` on `half_life` (1000 atoms, Atom_Capacity 1280), and `etransfer` on `harpoon_nacl`; Fidelity_Reports with `--phase C` for `etransfer` and `decay` (fold or reject per the fold flow); `docs/physics-composition.md` (data model, tables and sources, Composition_API energies, decay kinematics, transport, ledger, non-bonding new elements) linked from `docs/physics-engine.md`; `UPGRADE_TODO.md` rows
    - _Requirements: 2.2, 2.3, 2.4, 2.6, 6.2, 10.4, 10.5_

  - [ ]* 7.27 Write property test for capacity independence in `wasm-kernel/tests/capacity_independence.rs`
    - Generated scenes up to 600 atoms run at two capacities (multiples of 64 up to 4096); atom additions beyond the capacity are refused with the state unchanged; 32 cases
    - **Property 37: Trajectories do not depend on the Atom_Capacity**
    - **Validates: Requirements 6.6, 6.9, 6.10**

- [ ] 8. Checkpoint - Phase C composition
  - T49–T53 pass on every seed or have approved deferrals; Gate_Tests 15/15; Golden_Test and Properties 1–3 pass; T22, T25, T53 within budget. Ensure all tests pass, ask the user if questions arise.

> **Parked 2026-11-30 (maintainer decision): physics frozen at the current BASELINE; work moves to the UI spec; resume from 5.41.** (applies to Phase D (9 and 10); no checkbox or task ID changed)
- [ ] 9. Phase D: quantum effects
  - [ ] 9.1 Add ZPE reporting to the pair profile
    - `wasm-kernel/src/bin/qas_sim/profile.rs`: `--isotopes <A>,<B>`; D_e from the well, ω from the curvature at r_e and the isotope reduced mass, ZPE = ½ħω (ħ = 63.507799 amu·pm²/fs), D₀; T3 unchanged
    - _Requirements: 35.1, 35.4_

  - [ ]* 9.2 Write property test for frequency scaling in `wasm-kernel/tests/zpe.rs`
    - **Property 31: Harmonic frequency scales as 1/√μ and D₀ = D_e − ZPE**
    - **Validates: Requirements 35.1, 35.3**

  - [ ] 9.3 Add T56 and evaluate the `hh-de` preset
    - D₀(H₂), D₀(HD), D₀(D₂) entries (Liu 2009, Sprecher 2010, Liu 2010); T56 in `scripts/validate/tests/phaseD.js`; preset `hh-de` (H–H D_e 458.39 kJ/mol on `BASELINE`); Fidelity_Report with `--phase D`; fold or reject per the fold flow
    - _Requirements: 2.1, 2.2, 7.1, 35.2_

  - [ ] 9.4 Implement the Feynman–Hibbs Tunneling_Model
    - `wasm-kernel/src/physics/jet.rs` (third-order forward-mode jet, three variables, stack values) and `tunnel.rs` (pair FH terms with analytic u′, u″, u‴; LEPS triple FH terms via jets; `transmission`); `KernelConfig.tunneling`; preset `fh-tunnel`
    - Unit test: an NVE D + H₂ test state (built in the test, 200 frames) under `fh-tunnel` keeps the Energy_Ledger within 10⁻⁶ relative
    - _Requirements: 2.1, 36.1, 36.2, 36.3_

  - [ ] 9.5 Extend the regression and ledger tests to tunneling
    - `inactive_models.rs` covers builds with the tunneling code present and `tunneling: None`; the Property 30 generator in `ledger.rs` adds `fh-tunnel` NVE scenes; `alloc.rs` adds `fh-tunnel` on `d_h2`
    - _Requirements: 6.2, 36.3, 36.5_

  - [ ]* 9.6 Write property test for the transmission factor in `wasm-kernel/tests/tunnel.rs`
    - **Property 32: Tunneling transmission factor bounds**
    - **Validates: Requirements 36.4**

  - [ ] 9.7 Implement the rare-event rate tooling
    - CLI `--umbrella <slots>:<xi_pm>:<k>` in `wasm-kernel/src/bin/qas_sim/umbrella.rs` (CLI-side bias, ξ per frame) and a Matrix axis `umbrella`; `scripts/validate/rates/wham.js` and `bc.js` (TST from W(ξ), κ from 64 shooting trajectories) per design Component 19
    - Unit tests: WHAM on synthetic harmonic histograms recovers the known profile; BC on a 1D double-well model gives κ ≤ 1
    - _Requirements: 37.3_

  - [ ] 9.8 Add the KIE experiment T57
    - Scenes `kie_cl_h2` and `kie_cl_d2` (1 Cl + 1 H₂ or D₂ + 30 Ar, 3200 pm, 298 K) with entries in a new `src/data/experimentCatalogPhaseD.js`; Cl + H₂ and Cl + D₂ Arrhenius entries and the derived KIE 7.5 ± 1.1; T57 computes k_H/k_D in rare-event mode with Rate_Tolerance, reporting event counts and intervals
    - _Requirements: 7.1, 37.1, 37.3_

  - [ ] 9.9 Add the low-temperature exchange experiment T58
    - Scene `d_h2` (1 D + 1 H₂ + 30 Ar, 3200 pm, catalog entry) at 200 K and 1000 K, with and without `fh-tunnel`; measured D + H₂ entries: 200 K 1.50·10⁻¹⁸ ± 0.23·10⁻¹⁸ cm³ molecule⁻¹ s⁻¹ (Mitchell & Le Roy 1973, Arrhenius form 2.42·10⁻¹²(T/298)² exp(−2700 K/T), 167–346 K) and 1000 K 2.58·10⁻¹² ± 0.33·10⁻¹² (Michael & Fisher 1990, 3.75·10⁻¹⁰ exp(−4980 K/T), 655–1980 K), each noting the isotopologue-proxy reading (design D21); T58 passes when the `fh-tunnel` rate is within Rate_Tolerance at both temperatures; rare-event mode at both temperatures and direct counting at 1000 K as a cross-check; classical rate and enhancement factor reported
    - _Requirements: 7.1, 37.2, 37.3, 37.6_

  - [ ] 9.10 Add the Secondary_Target_Test T65 for H + H₂ against quantum theory
    - Scene `h_h2` (1 H + 1 H₂ + 30 Ar, 3200 pm, catalog entry) under `fh-tunnel` at 200 K and 1000 K in rare-event mode, counting every atom exchange; theory entries of kind `theory_k_T` read from the converged quantum-dynamics sources in the design research table (Mielke et al. 2003; Lique, Honvault & Faure 2012, Boltzmann-summed over initial j with the conversion to the distinguishable-atom rate recorded as a `derivation`; BKMP2 results as a cross-check), with `method` and `surface` named; T65 registered with `secondary: true` in `phaseD.js`, Rate_Tolerance
    - _Requirements: 7.1, 8.8, 37.5, 37.6_

  - [ ] 9.11 Fold decisions and documentation for Phase D
    - Fidelity_Report with `--phase D` for `fh-tunnel` (fold or reject per the fold flow); `docs/physics-quantum.md` (ZPE reporting, FH equations and limits, rare-event method, the T58/T65 tradeoff) linked from `docs/physics-engine.md`; `UPGRADE_TODO.md` rows
    - _Requirements: 2.2, 2.3, 2.4, 2.6, 10.4, 10.5_

- [ ] 10. Checkpoint - Phase D quantum effects
  - T56–T58 pass or have approved deferrals; the Secondary_Target_Test T65 metric and status are recorded in `UPGRADE_TODO.md`; Gate_Tests 15/15; Golden_Test and Properties 1–3 pass. Ensure all tests pass, ask the user if questions arise.

> **Parked 2026-11-30 (maintainer decision): physics frozen at the current BASELINE; work moves to the UI spec; resume from 5.41.** (applies to the extras (11) and the final checkpoint (12); no checkbox or task ID changed)
- [ ] 11. Extras (optional)
  - [ ]* 11.1 Add the heat-capacity experiment T59
    - C_V of `water_liquid` and an Ar gas scene from energy fluctuations and from a ±10 K finite difference; NIST WebBook entries
    - _Requirements: 38.1_

  - [ ]* 11.2 Add the vapor-pressure experiment T60
    - Ar liquid–vapor slab scene at two temperatures; vapor density from the slab profile, pressure from the ideal-gas term of the vapor region; NIST WebBook saturation entries; Rate_Tolerance
    - _Requirements: 38.2_

  - [ ]* 11.3 Add the calorimetry experiment T61
    - Reaction energy of 2H₂ + O₂ → 2H₂O from the Energy_Ledger thermostat column on `knallgas_3d_ign`, corrected to the simulated conditions; NIST-JANAF reaction enthalpy entry
    - _Requirements: 38.3_

  - [ ]* 11.4 Add the equilibrium experiment T62
    - `no2_n2o4` scene; K from Product_Counts at equilibrium; NIST-JANAF-derived K entry; Rate_Tolerance
    - _Requirements: 38.4_

  - [ ]* 11.5 Add the vibrational-spectrum experiment T63
    - `scripts/validate/metricsVacf.js` (VACF and one-sided spectrum), H₂O band positions on a water gas scene against NIST IR band entries
    - _Requirements: 38.5_

  - [ ]* 11.6 Write property test for the VACF spectrum in `scripts/validate/metricsVacf.test.js`
    - **Property 34: VACF spectrum integrates to the mean squared velocity**
    - **Validates: Requirements 38.7**

  - [ ]* 11.7 Add the thermal-conductivity experiment T64
    - Green–Kubo heat-flux autocorrelation on `argon_liquid` (heat-flux output in the `traj` detail); NIST entry; Rate_Tolerance
    - _Requirements: 38.6_

  - [ ]* 11.8 Add neutron capture and the Szilard–Chalmers experiment T54
    - Preset `decay-ncap` with thermal capture cross sections from the Reference_Dataset and capture-γ recoil; ethyl iodide scene with ¹²⁷I capture; fraction of recoils that break the C–I bond
    - _Requirements: 33.9, 34.5_

  - [ ]* 11.9 Add the radiolysis experiment T55
    - Electron irradiation of `water_liquid` through Particle_Transport; G(H₂) and G(OH) per 100 eV deposited against radiolysis-yield entries; Rate_Tolerance
    - _Requirements: 34.6_

  - [ ]* 11.10 Add dynamic (extended-Lagrangian) charges as preset `sqe-xl`
    - Later, optional Phase B extra; runs after tasks 5.33 and 5.27. The split charges p_e become dynamic variables propagated with the atoms in the velocity-Verlet substep (fictitious mass M_p, weak friction or a low-temperature thermostat on the charge variables), or a time-reversible extended Lagrangian with auxiliary split charges tethered to the last solve; choose one by the drift and timing comparison below and record why (design Component 9 "Dynamic charges")
    - Aim: about one CG solve per frame or fewer, with energy drift comparable to `sqe-dsf-sub1`; a re-synchronising solve when ‖∂E/∂p‖_∞ exceeds a preset bound; edges with s_e below a preset s_min slaved to their instantaneous equilibrium (κ_e → ∞ makes their charge frequency unbounded); new edges start at p = 0, ṗ = 0; charge kinetic energy reported with E_tot
    - Config: dynamic-charge `ChargeModel` variant with M_p, friction, s_min, the re-sync bound, and the solver settings fixed in the preset; preallocated `scratch.sqe_v` (ṗ per edge), zero allocations; preset-first, never `BASELINE`
    - References: Rick, Stuart & Berne, J. Chem. Phys. 101, 6141 (1994) (fluctuating charges); Nistor & Müser, Phys. Rev. B 79, 104303 (2009) (split-charge dynamics); Niklasson, Phys. Rev. Lett. 100, 123004 (2008) (time-reversible extended Lagrangian); Nomura, Small, Kalia, Nakano & Vashishta, Comput. Phys. Commun. 192, 91 (2015) (extended-Lagrangian QEq); dissipative split-charge formalism (D-SQE), J. Chem. Phys. 161, 184112 (2024), arXiv:2408.08791, as background only (its code is GPL-3.0 and is not copied)
    - _Requirements: 2.1, 21.1, 21.6, 21.17, 21.18_

  - [ ]* 11.11 Compare `sqe-xl` with `sqe-dsf` in `wasm-kernel/tests/sqe_xl.rs`
    - Energy drift (E_tot + charge kinetic energy) over 2000 frames on `water_liquid` against `sqe-dsf` and `sqe-dsf-sub1`; T48-style per-frame timing (`--bench`) of `sqe-xl` against `sqe-dsf`, report-only; charges stay within the Charge_Model band of the solved charges; CLI/wasm bitwise parity of a 200-frame run
    - _Requirements: 21.6, 21.17, 21.18, 26.2_

- [ ] 12. Final checkpoint - Ensure all tests pass
  - Run `npm run check`; every stage passes. Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP. Properties 1, 2, and 3 (tasks 1.5, 5.20, 3.25) and the R1 node tests (task 1.3, Req 1.4) are intentionally required: every later preset and the browser path depend on them. Task 5.10 is required because Req 23.8 asks for the `#[ignore]` removal.
- Property tests use `proptest` (256 cases for pure functions, 100 for kernel-state properties, 32 for binary- or worker-spawning properties) and `fast-check` (`numRuns: 200`), each tagged `// Feature: realism-expansion, Property N: <title>`. Property numbering restarts at 1 for this spec.
- Values marked *pending* in the design research table are read from the named source in the task that adds the entry; no reference value may come from anywhere else.
- Every physics task ships a preset and never edits `BASELINE`; only the fold sub-tasks (3.5, 3.22, 5.27, 5.30–5.32, 5.35–5.37, 5.41, 5.42, 7.26, 9.3, 9.11) change `BASELINE`, and only on an accept verdict.
- Tasks 5.35–5.39 were added at checkpoint 6 by the maintainer on 2026-11-29, together with the Phase B deferrals and the T44 R_OO Threshold_Update in `UPGRADE_TODO.md`. Of the wave 5.38/5.39, only 5.39 writes `UPGRADE_TODO.md`; 5.35 and 5.36 both may change the `leps` item and `config.rs`, so they run in separate waves, 5.36 last.
- Task 5.40 was added at checkpoint 6 by the maintainer decision of 2026-11-30 (go conservative, G38), and task 5.36 was rewritten on the same date to fold the conservative entrance channel under the redefined tests. 5.40 is placed after 5.39 and before 5.36 in file order and runs before 5.36: 5.36 starts only after the 5.40 `definition` Threshold_Updates are approved.
- Tasks 5.41 (G50) and 5.42 (G49) were added by the maintainer on 2026-11-30, when the five task 5.40 `definition` Threshold_Updates were approved (`UPGRADE_TODO.md`; a per-seed floor added at the same time was withdrawn the same day); task 5.36 and checkpoint 6 were updated on the same date. Both new tasks are placed after 5.40 and before 5.36 in file order. They are not file-disjoint: each adds a KernelConfig_Preset in `config.rs`, may change the conservative entrance-channel code (`physics/leps_cons.rs`), and writes `UPGRADE_TODO.md`, `docs/physics-gaps.md` and the start-hash manifest. So they run in separate waves, 5.41, then 5.42, then 5.36, then checkpoint 6.
- The former design open questions (fragment graph, T58 reaction, atom count, T45 reference, spin–orbit) were decided by the maintainer on 2026-11-23; the decisions are in design "Maintainer Decisions" and drive tasks 3.17–3.22, 5.16, 5.24, 5.29, 7.1, 7.27, 9.9, and 9.10.
- The Charge_Model was changed from plain QEq (task 5.16) to split-charge equilibration (SQE) by the maintainer on 2026-11-24 (design D6, risk R2, `UPGRADE_TODO.md`); task 5.33 implements it and tasks 5.17–5.19, 5.21, 5.25, 5.27, 5.28, 5.29, and `polar-1` were updated to the `sqe-*` presets. The plain-QEq presets `qeq-dsf`, `qeq-ewald`, `qeq-dsf-sub1` of task 5.16 stay selectable as reference presets. On the same date the maintainer fixed the SQE specification to Verstraelen et al. 2009 with the HSTF parameters (task 5.33.1), added EEQBC as a second Charge_Model, ported as a cutoff CG model (task 5.34; `eeqbc-dsf`, `eeqbc-ewald`) and compared with SQE at the fold (task 5.27), and added dynamic charges as the optional follow-up task 11.10 (`sqe-xl`).
- Charge_Model solver settings (`tol`, `max_iter`, `interval`) are part of each preset, because changing them changes trajectories; a different setting is a new preset.
- GPU acceleration is future work (design "Future Work"); new buffers stay structure-of-arrays with fixed strides (design D26).
- Every new scene needs an Experiment_Catalog entry (Gate P2); Phase A–D scenes use `experimentCatalogPhaseA.js` … `experimentCatalogPhaseD.js`, and the optional extras add `experimentCatalogExtras.js`. P3 and P4 pick up new scenes from `--list-scenes` automatically.
- Tasks within a wave of the dependency graph write disjoint files; tasks that share a file (`scenes.rs`, `config.rs`, a phase test file, a catalog split file, `realism.v1.json`) are in different waves.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.4", "1.8", "1.10"] },
    { "id": 1, "tasks": ["1.2", "1.5", "1.6", "1.9", "1.11"] },
    { "id": 2, "tasks": ["1.3", "1.7", "1.14", "1.15", "1.19"] },
    { "id": 3, "tasks": ["1.12", "1.16", "1.17"] },
    { "id": 4, "tasks": ["1.13", "1.18", "1.20"] },
    { "id": 5, "tasks": ["2"] },
    { "id": 6, "tasks": ["3.1"] },
    { "id": 7, "tasks": ["3.2", "3.3"] },
    { "id": 8, "tasks": ["3.4"] },
    { "id": 9, "tasks": ["3.5"] },
    { "id": 10, "tasks": ["3.6"] },
    { "id": 11, "tasks": ["3.7"] },
    { "id": 12, "tasks": ["3.8"] },
    { "id": 13, "tasks": ["3.9"] },
    { "id": 14, "tasks": ["3.10"] },
    { "id": 15, "tasks": ["3.11"] },
    { "id": 16, "tasks": ["3.12"] },
    { "id": 17, "tasks": ["3.13"] },
    { "id": 18, "tasks": ["3.14", "3.15"] },
    { "id": 19, "tasks": ["3.16"] },
    { "id": 20, "tasks": ["3.17"] },
    { "id": 21, "tasks": ["3.18"] },
    { "id": 22, "tasks": ["3.19", "3.20"] },
    { "id": 23, "tasks": ["3.21"] },
    { "id": 24, "tasks": ["3.22"] },
    { "id": 25, "tasks": ["3.23", "3.24"] },
    { "id": 26, "tasks": ["3.25", "3.26"] },
    { "id": 27, "tasks": ["4"] },
    { "id": 28, "tasks": ["5.1"] },
    { "id": 29, "tasks": ["5.2", "5.3"] },
    { "id": 30, "tasks": ["5.4", "5.5"] },
    { "id": 31, "tasks": ["5.6", "5.7"] },
    { "id": 32, "tasks": ["5.8", "5.9"] },
    { "id": 33, "tasks": ["5.10", "5.11"] },
    { "id": 34, "tasks": ["5.12", "5.13"] },
    { "id": 35, "tasks": ["5.14", "5.15", "5.16"] },
    { "id": 36, "tasks": ["5.33.1"] },
    { "id": 37, "tasks": ["5.17", "5.18", "5.19", "5.20", "5.29", "5.33.2", "5.34.1"] },
    { "id": 38, "tasks": ["5.22", "5.34.2"] },
    { "id": 39, "tasks": ["5.23", "5.34.3"] },
    { "id": 40, "tasks": ["5.21", "5.24"] },
    { "id": 41, "tasks": ["5.25", "5.26", "5.33.3"] },
    { "id": 42, "tasks": ["5.34.4", "5.34.5"] },
    { "id": 43, "tasks": ["5.27"] },
    { "id": 44, "tasks": ["5.28"] },
    { "id": 45, "tasks": ["5.30", "5.31", "5.32"] },
    { "id": 46, "tasks": ["5.38", "5.39"] },
    { "id": 47, "tasks": ["5.37"] },
    { "id": 48, "tasks": ["5.35"] },
    { "id": 49, "tasks": ["5.40"] },
    { "id": 50, "tasks": ["5.41"] },
    { "id": 51, "tasks": ["5.42"] },
    { "id": 52, "tasks": ["5.36"] },
    { "id": 53, "tasks": ["6"] },
    { "id": 54, "tasks": ["7.1", "7.2"] },
    { "id": 55, "tasks": ["7.3", "7.4", "7.5", "7.27"] },
    { "id": 56, "tasks": ["7.6"] },
    { "id": 57, "tasks": ["7.7", "7.8"] },
    { "id": 58, "tasks": ["7.9"] },
    { "id": 59, "tasks": ["7.10", "7.11", "7.12", "7.13"] },
    { "id": 60, "tasks": ["7.14", "7.15"] },
    { "id": 61, "tasks": ["7.16", "7.17", "7.18", "7.19"] },
    { "id": 62, "tasks": ["7.20", "7.21", "7.22"] },
    { "id": 63, "tasks": ["7.23"] },
    { "id": 64, "tasks": ["7.24", "7.25"] },
    { "id": 65, "tasks": ["7.26"] },
    { "id": 66, "tasks": ["8"] },
    { "id": 67, "tasks": ["9.1"] },
    { "id": 68, "tasks": ["9.2", "9.3"] },
    { "id": 69, "tasks": ["9.4", "9.7"] },
    { "id": 70, "tasks": ["9.6", "9.8"] },
    { "id": 71, "tasks": ["9.9"] },
    { "id": 72, "tasks": ["9.5", "9.10"] },
    { "id": 73, "tasks": ["9.11"] },
    { "id": 74, "tasks": ["10"] },
    { "id": 75, "tasks": ["11.1"] },
    { "id": 76, "tasks": ["11.2"] },
    { "id": 77, "tasks": ["11.3"] },
    { "id": 78, "tasks": ["11.4"] },
    { "id": 79, "tasks": ["11.5"] },
    { "id": 80, "tasks": ["11.6", "11.7"] },
    { "id": 81, "tasks": ["11.8"] },
    { "id": 82, "tasks": ["11.9"] },
    { "id": 83, "tasks": ["11.10"] },
    { "id": 84, "tasks": ["11.11"] },
    { "id": 85, "tasks": ["12"] }
  ]
}
```
