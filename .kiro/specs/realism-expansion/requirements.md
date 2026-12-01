# Requirements Document

## Introduction

This feature builds on the completed spec `.kiro/specs/physics-platform-buildout/`. It reuses that spec's tooling and rules: the KernelConfig_Presets in `wasm-kernel/src/physics/config.rs`, the Matrix_Sweep (`npm run sweep`), the Validation_Suite registry in `scripts/validate/registry.js`, `scripts/validate/metrics.js`, the Fidelity_Tool (`npm run fidelity`, `scripts/validate/fidelity.js`), the Reference_Dataset `reference/realism.v1.json` (schema `reference/realism.schema.json`), and the parity scripts in `scripts/parity/`.

State at the start of this feature (`UPGRADE_TODO.md`, 2026-11-23, config `baseline` after the task 24.8 fold of `water-fix-3`): Gate_Tests 15/15 (T1–T11, P1–P4), Target_Tests 11/16. Failing targets that this feature addresses: T12 (peroxide O–O break), T18 (neutralization forms no H₂O), T21 (knallgas-complete), and T24 on `knallgas_3d` (H₂O 15,15,13,17,14,16 against a need of 32 on every seed). Known causes of the `knallgas_3d` shortfall: half the O₂ breaks in the spark, and the OH + H₂ → H₂O + H step has a barrier of about 30 kJ/mol under `baseline` against a real value of about 22 kJ/mol. Open gaps in `docs/physics-gaps.md` that this feature addresses: G15 (LJ sign inverted), G16 (Coulomb force falls off as 1/r³), G17 (exclusion over-spread), G18 (cell-list pair loss), G19 (reported bonds feed dynamics), G36 (liquid-water O–O RDF first peak 317.5 pm against 280 pm), and G37 (`rigid_motion` periodic invariance on `peroxide_decomp`, tests `#[ignore]`d).

The work is one spec in four phases, in this order. Every phase is proven by Lab_Experiments with Target_Tests against sourced Reference_Dataset entries:

1. **Phase A+B: experiment coverage and polarity.** A larger catalog of lab experiments (combustion, acid–base, dissolution, precipitation, decomposition, ozone, ammonia, argon, phase behaviour), `knallgas_3d` reaching its T24 target, G36, and a spin–orbit term for open-shell atoms and radicals so that kernel barriers compare with spin–orbit-inclusive reference values. Then dynamic partial charges, dipoles, hydrogen bonding, polar and non-polar interactions, proper long-range Coulomb (G16), and the G15/G17 force defects.
2. **Phase C: dynamic atom composition.** Atoms carry proton, neutron, and electron counts instead of fixed element labels. Element and isotope properties derive from those counts. Ionization, electron attachment, electron transfer, ions and isotopes in reactions, and seeded radioactive decay with emitted particles.
3. **Phase D: quantum effects.** Hydrogen tunneling, zero-point energy, and kinetic isotope effects, kept deterministic.
4. **Extras (optional or later).** Heat capacity, vapor pressure, reaction enthalpy, equilibrium constants, vibrational spectra, and thermal conductivity.

Conventions carried over from the previous spec, binding for every phase:

- Every physics change ships first as a selectable KernelConfig_Preset. It becomes the default only under the Fold_Rule: a Fidelity_Report with a Realism_Gain, all Baseline_Tests passing, and an approved Threshold_Update for any loosened threshold.
- The golden test stays frozen on preset `legacy-40a8639`. Scenes, presets, and golden output that exist at the start of this feature keep their output unchanged.
- The Wasm_Build and the CLI_Harness are compiled from the same Physics_Kernel source. Their run results stay bitwise equal (P4), and the Sim_Worker path (`scripts/parity/*`) stays equal to the CLI_Harness.
- The step loop allocates no heap memory after scene load. Stochastic processes draw only from seeded, deterministic random streams.

Test ids continue from T26. The new Target_Tests are T27–T67. Promotion of a Target_Test to a Gate_Test stays a maintainer decision.

| Phase | Target_Tests |
|---|---|
| A (experiments) | T24 (`knallgas_3d` row), T27–T41, T66, plus existing T12 and T18 |
| B (polarity, electrostatics) | T42–T48, T67 |
| C (composition, decay) | T49–T53, optional T54–T55 |
| D (quantum) | T56–T58, Secondary_Target_Test T65 |
| Extras (optional) | T59–T64 |

Maintainer decisions recorded on 2026-11-23 (they resolve the former design open questions): Charge_Fragments come from bond orders, not reported bonds (Requirement 21); T58 gates on measured D + H₂ rates, and H + H₂ is compared with quantum theory as a Secondary_Target_Test (Requirement 37); the atom count is not a realism cap (Requirement 6); T45 uses the Luzar–Chandler criterion and water structure is also gated on partial RDFs (Requirement 24); spin–orbit coupling is added as a physics preset (Requirement 39). The guiding rule is that realism in more situations wins over simplification, as long as it fits in the simulation, and better-understood physics wins over anything that fakes or omits an important aspect.

Out of scope: the larger UI rework (live canvas, Gaussian-splat renderer, floating windows, a new physics debug tool), which is a separate spec. Nuclear reactions other than radioactive decay and user composition edits (fission, fusion, neutron-induced reactions beyond the optional capture in Requirement 33) are out of scope. GPU acceleration (WebGPU compute in the browser, CUDA or wgpu natively) is out of scope for this spec and is recorded as future work in the design; the data layouts added by this spec must not preclude it.

## Glossary

- **QAS**: The Quantum Atomic Sandbox application in this repository.
- **Physics_Kernel**: The Rust crate in `wasm-kernel/`, the single source of truth for forces, integration, bond orders, bond events, boundaries, charges, composition, and decay.
- **CLI_Harness**: The native `qas_sim` binary built from `wasm-kernel/src/bin/qas_sim.rs` and `wasm-kernel/src/bin/qas_sim/`.
- **Wasm_Build**: The `wasm-pack` build of the Physics_Kernel copied to `src/vendor/wasm-kernel/` by the Wasm_Build_Script.
- **Wasm_Build_Script**: `scripts/build-wasm.js`, run by `npm run build:wasm`.
- **Toolchain_Probe**: `scripts/toolchain/probe.js`, which resolves binaries in `$CARGO_HOME/bin` and `PATH` and builds the child-process environment.
- **Wasm_Bridge**: The JS modules `src/sim/wasmBridge*.js` that call the Wasm_Build exports.
- **Sim_Worker**: The Web Worker in `src/sim/simWorker.js` that steps the Wasm_Build independently of rendering.
- **Parity_Harness**: The scripts in `scripts/parity/` that run the browser modules in node and compare their results to the CLI_Harness.
- **Check_Command**: `npm run check`, the single non-interactive build and test command.
- **Validation_Suite**: `scripts/validate.js` with its registry `scripts/validate/registry.js`.
- **Gate_Test**: A Validation_Suite test whose failure makes the Validation_Suite exit non-zero.
- **Target_Test**: A Validation_Suite test that reports its metric and status without affecting the exit code.
- **Baseline_Tests**: The Gate_Tests T1–T11 with the thresholds and approved definitions in effect at the start of this feature (`UPGRADE_TODO.md`, "Approved Threshold Updates").
- **Parity_Gates**: The Gate_Tests P1–P4 (catalog parity both ways, CLI/wasm initial-state parity, CLI/wasm run parity).
- **Golden_Test**: The Rust test that compares CLI_Harness output under preset `legacy-40a8639` with the recorded golden files in `wasm-kernel/tests/golden/`.
- **KernelConfig_Preset**: A named `KernelConfig` in `PRESETS` (`wasm-kernel/src/physics/config.rs`), selected by the CLI_Harness `--config <name>` option or the Wasm_Bridge `wasm_set_config(name)`.
- **Matrix_Sweep**: One CLI_Harness process that runs the Cartesian product of Matrix_Axis values and writes one Matrix_Row per cell (previous spec, Requirement 22).
- **Matrix_Row**: The output record of one Matrix_Sweep cell.
- **Deterministic_Columns**: Every Matrix_Row field except the frame-time fields.
- **Reference_Dataset**: `reference/realism.v1.json`; each entry has an id, quantity, value, unit, uncertainty, kind, conditions, and a cited source.
- **Reference_Tolerance**: The pass band |simulated − reference| ≤ uncertainty + 0.05·|reference|, the `isCorrectionCandidate` rule in `scripts/validate/metricsStats.js`.
- **Rate_Tolerance**: The pass band |log₁₀(simulated / reference)| ≤ log₁₀ 3 for rate constants, rate ratios, half-lives, and equilibrium constants.
- **Fidelity_Tool**: `npm run fidelity`, which writes a Fidelity_Report comparing a Baseline_Variant and a Candidate_Variant.
- **Fidelity_Report**: The generated document listing every Realism_Metric, the Fidelity_Score, and the Baseline_Test results for both variants.
- **Realism_Gain**: The Candidate_Variant Fidelity_Score is lower than the Baseline_Variant Fidelity_Score and no single Realism_Metric error increases by more than 5 percentage points.
- **Fold_Rule**: A KernelConfig_Preset becomes part of `baseline` only when its Fidelity_Report shows a Realism_Gain, the Candidate_Variant passes every Baseline_Test and Parity_Gate, and every loosened threshold has an approved Threshold_Update recorded in `UPGRADE_TODO.md`.
- **Threshold_Update**: A change to a test threshold or test definition that needs maintainer approval recorded in `UPGRADE_TODO.md` with test id, old and new value, Reference_Dataset entry, and approver.
- **Seed_Sweep**: A Matrix_Sweep over seeds `+0..+5` of a scene's catalog seed.
- **Scene_Catalog**: The Rust scene definitions in `wasm-kernel/src/scenes.rs` and `wasm-kernel/src/layout.rs`.
- **Experiment_Catalog**: The display metadata in `src/data/experimentCatalog.js` and its split files.
- **Lab_Experiment**: A Scene_Catalog scene with a matching Experiment_Catalog entry, an `expected_products` list, at least one Target_Test, and Reference_Dataset entries for every compared quantity.
- **Lab_Drawer**: The experiment picker in the Sandbox_UI.
- **Sandbox_UI**: The sandbox page in `src/pages/sandbox/` and its controls.
- **Inspector**: The Sandbox_UI panel that shows properties of the selected atom or molecule (`src/sim/inspectors.js`).
- **Experiment_HUD**: The experiment status display driven by `src/sim/experimentHud.js`.
- **Product_Count**: The count of a molecule formula in the Matrix_Row `products` field (the `molecules.rs` formula used by `--molecules`).
- **Macro_Variant**: A larger, fully 3D variant of a scene, with suffix `_3d`, a cubic periodic box whose side is a multiple of 800 pm, used when the small scene does not show the macroscopic outcome.
- **Path_Profile**: A CLI_Harness mode that prints the potential energy along a reaction coordinate for a fixed set of atoms, relaxing the remaining coordinates.
- **Charge_Model**: The Physics_Kernel component that computes per-atom partial charges each charge update from atom positions, electronegativity, and hardness. The Charge_Model is one of the Split_Charge_Model, the Bond_Capacitor_Model, or the plain-QEq reference model, selected by the KernelConfig_Preset.
- **Split_Charge_Model**: The split-charge equilibration (SQE) Charge_Model, whose unknowns are charges transferred across covalent BO_Graph edges, each restrained by a bond hardness.
- **Bond_Capacitor_Model**: The bond-capacitor electronegativity equilibration (EEQBC) Charge_Model, in which charge flows between atom pairs in proportion to a bond capacitance that decreases continuously with distance; the Bond_Capacitor_Model does not use the BO_Graph.
- **Dynamic_Charge_Preset**: A Charge_Model KernelConfig_Preset that propagates the charges (the split charges under the Split_Charge_Model) as dynamic variables together with the atom positions instead of solving for them at each charge update.
- **Electronegativity**: The electronegativity χ of an element in eV used by the selected Charge_Model, from the Reference_Dataset.
- **Hardness**: The self-Coulomb hardness of an element in eV used by the selected Charge_Model (J in the plain-QEq reference model, η in the Split_Charge_Model and the Bond_Capacitor_Model), from the Reference_Dataset.
- **BO_Graph**: The graph whose edges are the atom pairs with σ bond order BO_σ > BO_ON, the same pair set the Physics_Kernel uses for 1-2 exclusion and, under the G19 KernelConfig_Preset, for the hard-core backstop and plasma-break draws. The BO_Graph does not depend on Bond_Reporter thresholds.
- **Charge_Fragment**: A connected component of the BO_Graph, used as the unit of integer net charge in the Charge_Model.
- **Formal_Charge**: The integer charge of an atom: the scene-assigned charge in Phase A+B, and Z − n_e from Phase C on.
- **Electrostatics_Solver**: The Physics_Kernel component that computes Coulomb energy and forces between partial charges, including the long-range part in a periodic box.
- **Dipole_Moment**: The vector Σ qᵢ·rᵢ of a molecule with unwrapped coordinates, reported in debye.
- **H_Bond**: A donor–hydrogen···acceptor contact that meets the Luzar–Chandler geometric criterion: r(D···A) < 350 pm and β < 30°, where β is the angle ∠(A···D–H) at the donor between the D→H and D→A vectors (Luzar & Chandler, Phys. Rev. Lett. 76, 928 (1996)).
- **H_Bond_Count**: The mean number of H_Bonds per molecule, counting each H_Bond once for its donor molecule and once for its acceptor molecule (the convention of the reference values for the Luzar–Chandler criterion).
- **Partial_RDF**: A pair radial distribution function between two element types (for water g_OO, g_OH, g_HH, the intermolecular pairs only for g_OH and g_HH), with minimum-image distances.
- **Secondary_Target_Test**: A Target_Test whose result is reported at its phase checkpoint but whose failure does not need a deferral to pass the checkpoint.
- **Atom_Capacity**: The number of atom slots for which the Physics_Kernel allocates per-atom and per-pair buffers at scene load.
- **Atom_Capacity_Limit**: The largest Atom_Capacity the Physics_Kernel accepts, equal in the CLI_Harness and the Wasm_Build.
- **Spin_Orbit_Centre**: An atom whose current bonding state has a first-order spin–orbit splitting: a free atom with an open-shell ground term of non-zero orbital angular momentum (for example Cl ²P, F ²P, O ³P, S ³P, C ³P) or the O atom of an OH radical (X ²Π).
- **Spin_Orbit_Stabilization**: The energy ε by which the lowest fine-structure level of a Spin_Orbit_Centre lies below the degeneracy-weighted mean of its fine-structure levels, from NIST ASD level energies for atoms and the spin–orbit constant for OH.
- **Quench_Bond_Order**: The KernelConfig_Preset parameter q, in bond-order units: the Spin_Orbit_Stabilization of a Spin_Orbit_Centre is zero once the bond order added to its free-atom or OH state reaches q.
- **Plateau_Bond_Order**: The KernelConfig_Preset parameter p < q, in bond-order units: the Spin_Orbit_Stabilization keeps its full value while the added bond order is at most p.
- **Atom_Composition**: The per-atom triple (Z protons, N neutrons, n_e electrons). N may be Natural, meaning the natural isotopic mix of element Z.
- **Natural_Mode**: The Atom_Composition with N Natural and n_e chosen so the Formal_Charge equals the scene-assigned charge; the atom mass is the standard atomic weight used by the Physics_Kernel at the start of this feature.
- **Nuclide**: One (Z, N) pair with an explicit neutron count.
- **Nuclide_Table**: The sourced reference table of Nuclides with atomic mass, half-life, decay modes, branching ratios, Q-values, and emitted-particle energies.
- **Element_Table**: The per-element property table that the Physics_Kernel looks up by Z: mass, LJ parameters, valence, ReaxFF over-coordination parameters, UFF parameters, Electronegativity, Hardness, ionization energies, and electron affinity.
- **Composition_API**: The Physics_Kernel functions, CLI_Harness options, and Wasm_Bridge exports that add or remove one electron, proton, or neutron on one atom (the "quantum tickling" operations).
- **Composition_Event**: A record of one change to an Atom_Composition: frame, atom slot, old and new composition, cause (user edit, ionization, electron attachment, electron transfer, decay), and energy change.
- **Decay_Engine**: The Physics_Kernel component that decides and applies radioactive decays.
- **Decay_Event**: One radioactive decay: frame, substep, atom slot, parent Nuclide, daughter Nuclide, mode (α, β⁻, β⁺, EC, γ, n), Q-value, and emitted particles.
- **Decay_Log**: The fixed-capacity per-frame buffer of Decay_Events exposed to the CLI_Harness and the Wasm_Bridge.
- **Decay_Time_Scale**: A scene or run factor s ≥ 1 that multiplies every decay constant λ, so that half-lives far beyond simulated time can be measured; s = 1 means real half-lives.
- **Emitted_Particle**: An electron, positron, α particle, γ photon, neutron, or neutrino created by a Decay_Event.
- **Particle_Transport**: The Physics_Kernel component that moves Emitted_Particles, deposits their energy in atoms, and removes them when they stop, escape, or annihilate.
- **Energy_Ledger**: The per-frame account of kinetic, potential, particle, rest-mass, ionization, escaped, thermostat, and external-work energy.
- **Random_Stream**: A seeded counter-based random sequence owned by one Physics_Kernel process (thermostat, spark, decay, electron transfer, tunneling), keyed by scene seed, stream id, frame, substep, and atom slot.
- **Tunneling_Model**: The Physics_Kernel component that adds quantum tunneling of light atoms through barriers, shipped as a KernelConfig_Preset.
- **ZPE**: The harmonic zero-point energy ½·h·c·ω of a bond, with ω depending on the reduced mass of the isotopes.
- **KIE**: The kinetic isotope effect, the ratio k_H / k_D of rate constants for a reaction with H and with D.
- **Rate_Estimator**: The function in `scripts/validate/` that computes a rate constant from reactive event counts, concentrations, volume, and time.
- **Step_Loop**: The Physics_Kernel `step_frame` function and every function it calls.

## Requirements

### Requirement 1: Wasm Build Toolchain Resolution

**User Story:** As a coding agent, I want `npm run build:wasm` to find `wasm-pack` and its cargo children when the cargo bin directory is not on `PATH`, so that the Check_Command builds the Wasm_Build in a fresh shell.

#### Acceptance Criteria

1. WHEN `npm run build:wasm` runs in a shell whose `PATH` lacks `$CARGO_HOME/bin`, THE Wasm_Build_Script SHALL resolve `wasm-pack`, `cargo`, and `rustc` through the Toolchain_Probe and complete the Wasm_Build.
2. THE Wasm_Build_Script SHALL pass the Toolchain_Probe child environment to every child process it starts.
3. IF the Toolchain_Probe resolves no `wasm-pack` binary, THEN THE Wasm_Build_Script SHALL exit with code 1 and print every directory it searched and the install command `npm run toolchain:install`.
4. THE QAS test suite SHALL include a node test that runs the Wasm_Build_Script binary resolution with a `PATH` that lacks the cargo bin directory and checks the resolved absolute paths.

### Requirement 2: Preset-First Physics Changes and the Fold Rule

**User Story:** As a physics developer, I want every physics change to start as a selectable preset and become the default only on evidence, so that realism decisions stay reversible and documented.

#### Acceptance Criteria

1. WHEN a change to forces, charges, composition, decay, tunneling, integration, or scene physics is added, THE Physics_Kernel SHALL make the change selectable as a new KernelConfig_Preset and leave `baseline` unchanged.
2. WHEN a KernelConfig_Preset is proposed for folding, THE Fidelity_Tool SHALL produce a Fidelity_Report from one Matrix_Sweep that covers the Baseline_Tests, the Realism_Metrics the change affects, a Seed_Sweep of every affected `grid_fill` scene, and the Target_Tests of the current phase.
3. WHEN a Fidelity_Report satisfies the Fold_Rule, THE QAS repository SHALL fold the KernelConfig_Preset into `baseline` and keep the previous `baseline` selectable as a named preset.
4. IF a Fidelity_Report does not satisfy the Fold_Rule, THEN THE QAS repository SHALL keep `baseline` unchanged and keep the KernelConfig_Preset selectable.
5. WHILE a proposed Threshold_Update has no recorded maintainer approval in `UPGRADE_TODO.md`, THE Validation_Suite SHALL apply the previous threshold.
6. WHEN a KernelConfig_Preset is folded or rejected, THE QAS repository SHALL record the disposition, the Fidelity_Score change, the Baseline_Test results, and the report link in `UPGRADE_TODO.md` under "What NOT to change".

### Requirement 3: Backward Compatibility

**User Story:** As a maintainer, I want existing scenes, presets, and golden output to stay exactly as they are, so that the new physics cannot silently change validated results.

#### Acceptance Criteria

1. THE Golden_Test SHALL pass against the golden files recorded before this feature, with preset `legacy-40a8639`.
2. FOR ALL Scene_Catalog scenes and KernelConfig_Presets that exist at the start of this feature, the CLI_Harness final state hash and standard output for a fixed seed and frame count SHALL equal the values recorded at the start of this feature, until a KernelConfig_Preset is folded under the Fold_Rule (regression property).
3. WHILE every atom of a scene is in Natural_Mode and no Decay_Engine, Charge_Model, or Tunneling_Model option is active, THE Physics_Kernel SHALL produce the same state hash as the Physics_Kernel at the start of this feature.
4. THE Physics_Kernel SHALL accept every scene definition, element table, and pair table format accepted at the start of this feature.
5. THE Validation_Suite SHALL keep every Baseline_Test threshold equal to or stricter than its value at the start of this feature, except for an approved Threshold_Update.

### Requirement 4: CLI, Wasm, and Worker Parity for New Features

**User Story:** As a maintainer, I want every new scene, preset, and kernel feature to give the same result in the browser and the CLI, so that browser experiments show what the tests validate.

#### Acceptance Criteria

1. WHEN a scene is added to the Scene_Catalog, THE Validation_Suite SHALL include the scene in the Parity_Gates P3 and P4.
2. FOR ALL Scene_Catalog scenes and KernelConfig_Presets, the final state hash, the Decay_Log, the Composition_Events, and the per-atom partial charges from the Wasm_Build SHALL be bitwise equal to those from the CLI_Harness for the same scene, seed, preset, frame count, and timestamped user events (model-based property).
3. THE Parity_Harness SHALL drive the Sim_Worker path for every Lab_Experiment added by this feature and compare its Product_Counts and final state hash with the CLI_Harness Matrix_Row for the same seed.
4. WHEN a Composition_API operation is sent through the Sim_Worker at frame f, THE Sim_Worker SHALL apply the operation at the start of frame f, as the CLI_Harness does for the same operation at frame f.
5. THE `scripts/diag/parity-presets.js` script SHALL accept every KernelConfig_Preset added by this feature and report P4 per scene.

### Requirement 5: Determinism and Random Streams

**User Story:** As a physics developer, I want stochastic processes such as decay and tunneling to be seeded and reproducible, so that a test result does not depend on the run.

#### Acceptance Criteria

1. THE Physics_Kernel SHALL draw every random number for decay, electron transfer, tunneling, and particle emission from a Random_Stream keyed by scene seed, stream id, frame, substep, and atom slot.
2. FOR ALL scenes, seeds, and frame counts, running the CLI_Harness twice with the same inputs SHALL produce byte-identical output, including the Decay_Log and Composition_Events (determinism).
3. FOR ALL scenes, the thermostat and spark random sequences SHALL be identical whether or not the Decay_Engine and the Tunneling_Model are active (stream independence).
4. FOR ALL Matrix_Sweeps containing decay or tunneling cells, the Deterministic_Columns of each Matrix_Row SHALL be byte-identical on 1 worker thread and on the default worker thread count.
5. THE Physics_Kernel SHALL compute every transcendental function used by a stochastic decision with the same libm implementation in the CLI_Harness and the Wasm_Build.

### Requirement 6: Allocation and Performance Budgets

**User Story:** As a user, I want the new physics to keep the sandbox fast, so that larger experiments remain interactive.

#### Acceptance Criteria

1. THE Step_Loop SHALL allocate no heap memory after scene load, with every new buffer (charges, Ewald or damped-shifted terms, composition, Decay_Log, Emitted_Particles) preallocated at a fixed capacity.
2. THE `wasm-kernel/tests/alloc.rs` test SHALL cover the Charge_Model, the Electrostatics_Solver, the Decay_Engine, the Particle_Transport, and the Tunneling_Model.
3. THE Validation_Suite SHALL keep T22 (`water_cluster` mean ≤ 4 ms/frame) and T25 (`knallgas_3d` with spark mean ≤ 8 ms/frame) as Target_Tests under `baseline`.
4. WHEN a KernelConfig_Preset of this feature is evaluated for folding, THE Fidelity_Report SHALL include the T22 and T25 timings and the T48 and T53 timings for the Candidate_Variant.
5. IF a Candidate_Variant exceeds a T22, T25, T48, or T53 budget, THEN THE Fidelity_Report SHALL list the exceeded budget and the measured frame time, and THE QAS repository SHALL keep `baseline` unchanged unless the maintainer records an approved Threshold_Update for that budget that states the measured cost.
6. WHEN a scene is loaded, THE Physics_Kernel SHALL allocate every per-atom and per-pair buffer for an Atom_Capacity of at least the larger of 512 and the scene's atom count plus 256 slots of headroom, rounded up to a multiple of 64.
7. THE Physics_Kernel SHALL support an Atom_Capacity_Limit of at least 4096 atoms in both the CLI_Harness and the Wasm_Build.
8. IF a scene needs more atom slots than the Atom_Capacity_Limit, THEN THE Physics_Kernel SHALL reject the scene at load with an error that states the needed count and the limit.
9. IF an atom addition or a pair-list build would exceed a buffer preallocated for the current Atom_Capacity, THEN THE Physics_Kernel SHALL refuse the addition or stop the step with an error code that names the buffer and its capacity, without heap allocation.
10. FOR ALL scenes, seeds, and frame counts, the final state hash SHALL be independent of the Atom_Capacity for every Atom_Capacity at or above the scene's need (invariant).
11. WHEN the Fidelity_Tool evaluates a KernelConfig_Preset, THE Fidelity_Report SHALL list the Wasm_Build linear-memory size after loading the largest Lab_Experiment of the evaluated phase, and THE QAS repository SHALL record the measured size in `UPGRADE_TODO.md`.

### Requirement 7: Reference Dataset Extension

**User Story:** As a physics developer, I want every new compared quantity backed by a sourced reference value, so that pass and fail mean agreement with experiment.

#### Acceptance Criteria

1. WHEN a Target_Test compares a simulated quantity with a reference value, THE Reference_Dataset SHALL contain an entry for that quantity with value, unit, uncertainty, kind, conditions, and a source citation with DOI or URL.
2. THE Reference_Dataset SHALL validate against `reference/realism.schema.json`, extended with the kinds needed for rate constants, half-lives, dipole moments, hydration numbers, densities, lattice energies, ionization energies, electron affinities, isotope ratios, and equilibrium constants.
3. THE Nuclide_Table SHALL record for every Nuclide its source (NUBASE2020, AME2020, or NNDC ENSDF) and the uncertainty of each half-life, mass, and Q-value.
4. THE Element_Table SHALL record the source of every Electronegativity, Hardness, ionization energy, and electron affinity value.
5. IF a Reference_Dataset entry, Nuclide_Table entry, or Element_Table entry lacks a source or an uncertainty, THEN THE QAS test suite SHALL fail with the entry id.

### Requirement 8: Lab Experiment Definition and Phase Acceptance

**User Story:** As an educator, I want each new experiment to come with a scene, a catalog entry, expected products, and a sourced test, so that I can trust what the sandbox shows.

#### Acceptance Criteria

1. WHEN a Lab_Experiment is added, THE QAS repository SHALL add a Scene_Catalog scene, an Experiment_Catalog entry with the same id, name, equation, description, tags, and `expected_products`, and at least one Target_Test registered in `scripts/validate/registry.js`.
2. THE Validation_Suite SHALL obtain the runs of every Lab_Experiment Target_Test from one Matrix_Sweep per Validation_Suite invocation, including a Seed_Sweep of the scene.
3. THE Validation_Suite SHALL report for every Lab_Experiment Target_Test the metric per seed, the reference value, the Reference_Tolerance or Rate_Tolerance band, and the pass status per seed.
4. WHEN a Lab_Experiment Target_Test passes for every seed of the Seed_Sweep, THE Validation_Suite SHALL report the Target_Test as passing.
5. IF a small scene misses its Target_Test and a recorded diagnosis attributes the miss to box size, atom count, or 2D-like depth, THEN THE QAS repository SHALL add a Macro_Variant of the scene and run the same Target_Test on the Macro_Variant.
6. WHEN a phase checkpoint is reached, THE Validation_Suite SHALL report every Target_Test of that phase other than a Secondary_Target_Test as passing, or THE QAS repository SHALL record a maintainer-approved deferral for each failing Target_Test in `UPGRADE_TODO.md` with its metric, the known causes, and the follow-up.
7. WHEN a Lab_Experiment is added, THE Matrix_Sweep SHALL report every Product_Count named in its `expected_products` list in the Matrix_Row.
8. WHEN a phase checkpoint is reached, THE Validation_Suite SHALL report the metric and status of every Secondary_Target_Test of that phase, and THE QAS repository SHALL record them in the Ground-Truth Test Suite table of `UPGRADE_TODO.md`.

### Requirement 9: Minimal Browser Exposure

**User Story:** As a student, I want to run the new experiments and see charges and isotopes in the sandbox, so that the new physics is visible without the larger UI rework.

#### Acceptance Criteria

1. WHEN a Lab_Experiment is added, THE Lab_Drawer SHALL list the experiment and load its scene through the Sim_Worker by Scene_Catalog id.
2. THE Sandbox_UI preset selector SHALL list every KernelConfig_Preset added by this feature.
3. WHEN a user selects an atom, THE Inspector SHALL show the atom's partial charge, Formal_Charge, Z, N (or "natural"), n_e, element symbol, and mass number.
4. WHEN a user selects a molecule, THE Inspector SHALL show the molecule's net charge and Dipole_Moment magnitude in debye.
5. WHEN a user presses an add or remove button for an electron, proton, or neutron in the Inspector, THE Sandbox_UI SHALL send one Composition_API operation for the selected atom to the Sim_Worker.
6. WHILE a scene contains at least one Nuclide with a finite half-life, THE Experiment_HUD SHALL show the cumulative Decay_Event count by mode and the Decay_Time_Scale.
7. THE Sandbox_UI SHALL read every displayed charge, composition, and decay value from Sim_Worker snapshots and call no Physics_Kernel function from the main thread.

### Requirement 10: Conventions and Documentation

**User Story:** As a maintainer, I want the work to follow the project rules and keep the gap ledger current, so that the next session starts from accurate information.

#### Acceptance Criteria

1. THE JavaScript source files added or changed by this feature SHALL pass `node scripts/spec.js all`, including the 150-line file limit and `#` import aliases.
2. WHEN a gap in `docs/physics-gaps.md` is closed, THE QAS repository SHALL mark the gap closed with the closing task and evidence, and add a row to the Completed Steps table in `UPGRADE_TODO.md`.
3. WHEN a defect is found during this feature, THE QAS repository SHALL add it to `docs/physics-gaps.md` as a new gap G38 or higher with symptom, evidence path, proposed fix, and priority.
4. WHEN a Target_Test is added or its result changes, THE QAS repository SHALL update the Ground-Truth Test Suite table in `UPGRADE_TODO.md` with id, class, latest metric, and expected value.
5. WHEN the Charge_Model, the Electrostatics_Solver, the Atom_Composition model, the Decay_Engine, or the Tunneling_Model is added, THE QAS repository SHALL document its equations, parameters, and references in `docs/physics-engine.md` or a linked file under `docs/`.

### Requirement 11: Reaction Path Profiles

**User Story:** As a physics developer, I want to measure reaction barriers and reaction energies directly from the kernel, so that rate problems can be traced to a barrier height.

#### Acceptance Criteria

1. WHERE the `--path-profile <reaction>` option is given, THE CLI_Harness SHALL print the potential energy along the reaction coordinate of the named elementary reaction for the selected KernelConfig_Preset without running dynamics.
2. THE CLI_Harness SHALL support Path_Profiles for at least OH + H₂ → H₂O + H, H + H₂ → H₂ + H, Cl + H₂ → HCl + H, Cl + D₂ → DCl + D, H + Cl₂ → HCl + Cl, and O + H₂ → OH + H.
3. WHEN a Path_Profile is printed, THE CLI_Harness SHALL report the classical barrier height and the reaction energy in kJ/mol.
4. FOR ALL Path_Profiles, the printed reaction energy SHALL equal the difference of the separately computed product and reactant energies within 1e-6 kJ/mol (model-based property).

### Requirement 12: Knallgas 3D Water Yield (Phase A)

**User Story:** As an educator, I want the large 3D knallgas experiment to form water in the stoichiometric amount, so that the macroscopic result of the classic demonstration holds.

#### Acceptance Criteria

1. WHEN the T24 Target_Test runs on `knallgas_3d`, THE Validation_Suite SHALL keep the threshold H₂O ≥ 32 on every seed `+0..+5` 3000 frames after ignition.
2. WHEN the OH + H₂ Path_Profile is computed for a candidate KernelConfig_Preset, THE Validation_Suite SHALL compare the classical barrier with the Reference_Dataset entry for that barrier within Reference_Tolerance (Target_Test T27).
3. WHERE a `knallgas_3d` ignition variant is defined, THE Scene_Catalog SHALL select either photolysis of a stated number of O₂ molecules or a thermal ignition at a stated temperature and duration, and the scene definition SHALL record the choice.
4. IF the T24 window or ignition definition changes, THEN THE QAS repository SHALL record the change as a Threshold_Update and the Validation_Suite SHALL apply the old definition until the Threshold_Update is approved.
5. THE `knallgas` scene, its `grid_fill` seed 11, and its T4, T5, and T24 results SHALL stay unchanged unless a KernelConfig_Preset is folded under the Fold_Rule.

Note (maintainer decision 2026-11-30, conservative entrance channel, G38): the T5 and T24 run conditions and pass criteria named here (window, bath temperature, ignition, product threshold) may change through approved `definition` Threshold_Updates (Req 2.5, 12.4), proposed by task 5.40. Until such an update is approved, the Validation_Suite applies the current definition. The task 5.40 updates were approved on 2026-11-30 (`UPGRADE_TODO.md` "Approved Threshold Updates"): T5 and T24 count H₂O molecules summed over seeds +0..+5. There is no per-seed floor: a maintainer addition of one on 2026-11-30 was withdrawn the same day, because it fails a correct kernel about 57 % of the time; more statistical margin comes from a larger span (more seeds or a longer window).

### Requirement 13: Combustion Experiments (Phase A)

**User Story:** As an educator, I want methane and hydrogen–chlorine combustion experiments, so that the sandbox covers the common combustion demonstrations.

#### Acceptance Criteria

1. THE Scene_Catalog SHALL include a `methane_burn_3d` Macro_Variant with CH₄ : O₂ = 1 : 2.
2. WHEN `methane_burn_3d` runs for its stated window after ignition, THE Validation_Suite SHALL report the Product_Counts of CO₂, H₂O, CO, and CH₄, and pass when the CO₂ count is at least 50% of the stoichiometric maximum and the H₂O count is at least 50% of the stoichiometric maximum on every seed (Target_Test T28).
3. THE Scene_Catalog SHALL include an `h2_cl2` scene with H₂ : Cl₂ = 1 : 1 and photolysis of Cl₂ as ignition.
4. WHEN `h2_cl2` runs for its stated window after ignition, THE Validation_Suite SHALL pass when the HCl count is at least 50% of the stoichiometric maximum on every seed, and report the chain length as HCl formed per photolysed Cl₂ (Target_Test T29).
5. WHEN the H + Cl₂ and Cl + H₂ Path_Profiles are computed, THE Validation_Suite SHALL report both barriers against their Reference_Dataset entries within Reference_Tolerance as part of T29.

Note (maintainer decision 2026-11-30, conservative entrance channel, G38): the T29 window, bath temperature, ignition and HCl threshold, and the T9 (`h2_f2`) conditions inherited from the previous spec, may change through approved `definition` Threshold_Updates (Req 2.5), proposed by task 5.40. Until such an update is approved, the Validation_Suite applies the current definition.

### Requirement 14: Acid–Base Neutralization (Phase A)

**User Story:** As an educator, I want the neutralization experiment to form water, so that the acid–base demonstration shows the correct product.

#### Acceptance Criteria

1. WHEN the `neutralization` scene runs, THE Validation_Suite SHALL keep T18 with the threshold H₂O ≥ 1.
2. THE Scene_Catalog SHALL include a `neutralization_3d` Macro_Variant with H₃O⁺ and OH⁻ ions solvated in water.
3. WHEN `neutralization_3d` runs for its stated window at 298 K, THE Validation_Suite SHALL pass when at least 90% of the initial OH⁻ ions are converted to H₂O on every seed (Target_Test T30).
4. IF the `neutralization` or `neutralization_3d` scene forms no H₂O under a KernelConfig_Preset, THEN THE Validation_Suite SHALL report the final Product_Counts of H₃O, HO, and H₂O for that preset.

### Requirement 15: Dissolution and Precipitation (Phase A)

**User Story:** As an educator, I want salt dissolution and an insoluble-salt precipitation experiment, so that students can compare soluble and insoluble salts.

#### Acceptance Criteria

1. THE Scene_Catalog SHALL include a `nacl_dissolve_3d` scene with a NaCl crystal slab in liquid water at 298 K.
2. WHEN `nacl_dissolve_3d` runs for its stated window, THE Validation_Suite SHALL report the count of Na⁺ ions that left the slab, the Na–O RDF first-peak position, and the mean Na⁺ hydration number, and compare the Na–O peak and the hydration number with their Reference_Dataset entries within Reference_Tolerance (Target_Test T31).
3. THE Scene_Catalog SHALL include a `caf2_precipitate` scene with dispersed Ca²⁺ and F⁻ ions in water and a control block of dispersed Na⁺ and Cl⁻ ions at the same ion concentration.
4. WHEN `caf2_precipitate` and its control run for the same window, THE Validation_Suite SHALL pass when the fraction of Ca²⁺ with at least two F⁻ within the first Ca–F coordination shell exceeds the corresponding Na⁺–Cl⁻ contact-pair fraction of the control by at least 0.3 on every seed (Target_Test T32).

### Requirement 16: Hydrogen Peroxide Decomposition (Phase A)

**User Story:** As an educator, I want hydrogen peroxide to decompose at the correct rate when heated, so that the decomposition demonstration is quantitative.

#### Acceptance Criteria

1. WHEN `peroxide_decomp` runs with a bath temperature of 450 K, THE Validation_Suite SHALL keep T12 with the threshold O–O broken ≥ 1.
2. THE Scene_Catalog SHALL include a `peroxide_hot_3d` Macro_Variant run at a stated bath temperature at which the reference decomposition rate gives at least 10 expected events in the window.
3. WHEN `peroxide_hot_3d` runs, THE Validation_Suite SHALL report the Product_Counts of H₂O and O₂, and the Rate_Estimator first-order rate constant of H₂O₂ loss, and pass when the rate constant lies within Rate_Tolerance of the Reference_Dataset Arrhenius value at the bath temperature and O₂ ≥ 1 on every seed (Target_Test T33).

### Requirement 17: Ozone (Phase A)

**User Story:** As an educator, I want ozone to form from oxygen atoms and have the right shape, so that the ozone layer demonstration is correct.

#### Acceptance Criteria

1. THE Scene_Catalog SHALL include an `ozone` scene of O₂ with photolysis of a stated number of O₂ molecules as ignition.
2. WHEN `ozone` runs for its stated window, THE Validation_Suite SHALL report the O₃ Product_Count and pass when O₃ ≥ 1 on every seed (Target_Test T34).
3. WHEN an O₃ molecule exists at the end of the window, THE Validation_Suite SHALL compare its mean O–O bond length and O–O–O angle with the Reference_Dataset entries within Reference_Tolerance as part of T34.

### Requirement 18: Ammonia (Phase A)

**User Story:** As an educator, I want ammonia to have the correct geometry and the N₂/H₂ mixture to stay unreactive at room temperature, so that the sandbox shows why ammonia synthesis needs a catalyst.

#### Acceptance Criteria

1. THE Scene_Catalog SHALL include an `ammonia_gas` scene of NH₃ molecules at 298 K.
2. WHEN `ammonia_gas` runs for 500 frames at 298 K, THE Validation_Suite SHALL compare the mean N–H bond length and H–N–H angle with the Reference_Dataset entries within Reference_Tolerance and require every NH₃ molecule to stay intact (Target_Test T35).
3. THE Scene_Catalog SHALL include an `n2_h2` scene with N₂ : H₂ = 1 : 3 at 298 K and no ignition.
4. WHEN `n2_h2` runs for 3000 frames at 298 K, THE Validation_Suite SHALL pass when no N–N bond breaks and no N–H bond forms on every seed (Target_Test T36).

### Requirement 19: Argon Phase Behaviour (Phase A)

**User Story:** As a student, I want argon to condense and form a liquid with the correct structure, so that van der Waals forces are shown quantitatively.

#### Acceptance Criteria

1. THE Validation_Suite SHALL keep T6 (`argon_water`, no reported bond involving Ar) as a Gate_Test.
2. THE Scene_Catalog SHALL include an `argon_liquid` scene at the reference liquid density and 85 K.
3. WHEN `argon_liquid` runs for its stated window at 85 K, THE Validation_Suite SHALL compare the Ar–Ar RDF first-peak position, the mean pressure, and the self-diffusion coefficient with the Reference_Dataset entries within Reference_Tolerance (Target_Test T37).
4. THE Scene_Catalog SHALL include an `argon_phase` scene of Ar gas at a stated density, run at bath temperatures of 60 K and 150 K.
5. WHEN `argon_phase` runs at 60 K, THE Validation_Suite SHALL report the fraction of Ar atoms in clusters of 10 or more atoms and pass that half of Target_Test T38 when the fraction exceeds 0.5 on every seed.
6. WHEN `argon_phase` runs at 150 K, THE Validation_Suite SHALL report the same cluster fraction and pass that half of Target_Test T38 when the fraction stays below 0.1 on every seed.

### Requirement 20: Water Phase Behaviour and Liquid Structure (Phase A)

**User Story:** As a student, I want liquid water to have the correct structure and water vapor to behave as a gas, so that hydrogen-bonded water is realistic.

#### Acceptance Criteria

1. WHEN `water_liquid` runs for its stated window at 298 K, THE Validation_Suite SHALL compare the O–O RDF first-peak position (`water.rdf_oo_peak`, 280 pm), the density, and the self-diffusion coefficient with the Reference_Dataset within Reference_Tolerance (Target_Test T39, gap G36).
2. WHEN G36 is diagnosed, THE QAS repository SHALL record in `docs/physics-gaps.md` which term moves the O–O first peak from 280 pm to 317.5 pm, with Matrix_Sweep evidence.
3. THE Scene_Catalog SHALL include a `water_vapor` scene of water molecules at a stated gas density and 400 K.
4. WHEN `water_vapor` runs for its stated window at 400 K, THE Validation_Suite SHALL pass when the fraction of molecules in H-bonded clusters of 3 or more molecules stays below 0.2 on every seed (Target_Test T40).
5. WHEN `water_liquid` runs at 298 K, THE Validation_Suite SHALL report the fraction of molecules in the largest H-bonded cluster and pass when the fraction exceeds 0.9 (Target_Test T41).

### Requirement 21: Charge Equilibration (Phase B)

**User Story:** As a physics developer, I want partial charges that respond to geometry and bonding, so that polar molecules, ions, and solvation follow from the physics instead of fixed scene charges.

#### Acceptance Criteria

1. WHERE a Charge_Model KernelConfig_Preset is selected, THE Charge_Model SHALL compute per-atom partial charges by equalization of charge from Electronegativity, Hardness, a shielded Coulomb kernel, and a pairwise charge-transfer restraint (a bond hardness on each covalent BO_Graph edge under the Split_Charge_Model, a distance-dependent bond capacitance under the Bond_Capacitor_Model), at a fixed interval of substeps stated in the KernelConfig_Preset or, under a Dynamic_Charge_Preset, by propagation at every substep.
2. WHERE the Split_Charge_Model or the plain-QEq reference model is selected, THE Charge_Model SHALL constrain the sum of partial charges of every Charge_Fragment to the sum of the Formal_Charges of its atoms.
3. FOR ALL atom configurations under the Split_Charge_Model or the plain-QEq reference model, the sum of partial charges in every Charge_Fragment SHALL equal the sum of its Formal_Charges within 1e-9 e (invariant).
4. FOR ALL atom configurations, the Charge_Model result SHALL be unchanged within 1e-9 e under rigid rotation and translation and under permutation of atom slots with the corresponding permutation of charges (invariant).
5. FOR ALL molecules with symmetry-equivalent atoms, the Charge_Model SHALL assign charges equal within 1e-9 e to the equivalent atoms (invariant).
6. THE Charge_Model SHALL solve the charge equations, or under a Dynamic_Charge_Preset propagate the charges, in a fixed operation order with the iteration limit, tolerance, and interval stated in the KernelConfig_Preset, so that the result is bitwise deterministic in the CLI_Harness and the Wasm_Build.
7. IF the Charge_Model solve does not reach a residual below its stated tolerance, THEN THE Charge_Model SHALL keep the previous partial charges and increment the Observables overflow counter.
8. WHILE no Charge_Model KernelConfig_Preset is selected, THE Physics_Kernel SHALL use the scene-assigned fixed charges as at the start of this feature.
9. WHERE the Split_Charge_Model or the plain-QEq reference model is selected, THE Charge_Model SHALL build the Charge_Fragments of each charge update from the BO_Graph of the same substep.
10. FOR ALL Bond_Reporter threshold pairs, the Charge_Fragments, the partial charges, and the final state hash of a run under a Charge_Model KernelConfig_Preset combined with the G19 KernelConfig_Preset SHALL be independent of the thresholds (invariant).
11. WHERE the Split_Charge_Model is selected, THE Charge_Model SHALL bound charge transfer across each BO_Graph edge by a bond hardness that increases as the edge's BO_σ decreases toward BO_ON, so that the transfer across the edge falls to zero as BO_σ reaches BO_ON.
12. WHEN an isolated water molecule is relaxed under a Charge_Model KernelConfig_Preset, THE Charge_Model SHALL assign the oxygen a partial charge within the Charge_Model band of the Reference_Dataset and each hydrogen half that magnitude with the opposite sign, within Reference_Tolerance.
13. WHILE a condensed Charge_Model scene runs, THE Charge_Model SHALL keep every atom's partial-charge magnitude below the Reference_Dataset bound for that scene.
14. WHERE the Bond_Capacitor_Model is selected, THE Charge_Model SHALL constrain the sum of partial charges of all atoms to the sum of the Formal_Charges of all atoms.
15. FOR ALL atom configurations under the Bond_Capacitor_Model, the sum of partial charges of all atoms SHALL equal the sum of all Formal_Charges within 1e-9 e (invariant).
16. WHERE the Bond_Capacitor_Model is selected, THE Charge_Model SHALL reduce each pair's bond capacitance continuously to zero at the capacitance cutoff stated in the KernelConfig_Preset, so that partial charges, energy, and forces are continuous in the atom positions.
17. WHERE a Dynamic_Charge_Preset is selected, THE Charge_Model SHALL propagate the charges as dynamic variables with the atom positions at every substep.
18. WHERE a Dynamic_Charge_Preset is selected, THE Physics_Kernel SHALL report the kinetic energy of the charge variables as part of the total energy used for energy-drift measurement.

### Requirement 22: Long-Range Electrostatics and Coulomb Correction (Phase B, G16)

**User Story:** As a physics developer, I want Coulomb forces with the correct 1/r² long-range behaviour in a periodic box, so that ions and dipoles interact realistically.

#### Acceptance Criteria

1. WHERE an Electrostatics_Solver KernelConfig_Preset is selected, THE Electrostatics_Solver SHALL compute Coulomb energy and forces with Ewald summation, particle-mesh Ewald, or a damped-shifted force, with the choice and its parameters stated in the KernelConfig_Preset.
2. FOR ALL pairs of point charges at separations up to the real-space cutoff in a non-periodic setting, the Electrostatics_Solver force without damping SHALL equal K_COUL·qᵢ·qⱼ/r² within a relative tolerance of 1e-9 (model-based property, G16).
3. FOR ALL atom configurations, the Electrostatics_Solver forces SHALL equal the negative central finite difference of the Electrostatics_Solver energy within a relative tolerance of 1e-5 (model-based property).
4. WHEN the Electrostatics_Solver computes the energy of a rock-salt NaCl lattice of unit charges, THE Electrostatics_Solver SHALL reproduce the Madelung constant 1.747565 within a relative tolerance of 1e-4.
5. WHEN a `nacl_crystal` scene is relaxed at 0 K with the Charge_Model and Electrostatics_Solver presets, THE Validation_Suite SHALL compare the lattice energy and the lattice constant with the Reference_Dataset within Reference_Tolerance (Target_Test T43).
6. FOR ALL atom configurations, the total Electrostatics_Solver force summed over all atoms SHALL be zero within 1e-6 kJ/mol/pm per atom (momentum invariant).
7. WHEN the G16 fix is folded, THE QAS repository SHALL update `docs/physics-engine.md` to document the Coulomb form in use and close G16.

### Requirement 23: Force Defects G15, G17, G18, G19, G37 (Phase B)

**User Story:** As a physics developer, I want the known force-field defects fixed as presets, so that non-bonded interactions match the documented model.

#### Acceptance Criteria

1. WHERE the G15 KernelConfig_Preset is selected, THE Physics_Kernel SHALL apply the Lennard-Jones force as −dE_LJ/dr with repulsion for r below the LJ minimum and attraction above it.
2. FOR ALL non-excluded pairs under the G15 KernelConfig_Preset, the applied LJ force SHALL equal the negative central finite difference of the reported LJ energy within a relative tolerance of 1e-6 (model-based property).
3. WHERE the G17 KernelConfig_Preset is selected, THE Physics_Kernel SHALL exclude from Coulomb and LJ exactly the 1-2 and 1-3 pairs of the bond graph, independent of atom order.
4. THE `tests/coulomb_exclusion.rs::strict_1_2_and_1_3_exclusion` test SHALL run without `#[ignore]` under the G17 KernelConfig_Preset and pass.
5. FOR ALL periodic boxes with any number of cells per axis, the cell-list pair list SHALL contain every pair within R_CUT under minimum-image distance (invariant, G18).
6. WHERE the G19 KernelConfig_Preset is selected, THE Physics_Kernel SHALL compute the hard-core backstop skip and the plasma-break random draws from bond orders instead of the reported bond list, so that Bond_Reporter thresholds leave trajectories unchanged.
7. FOR ALL Bond_Reporter threshold pairs under the G19 KernelConfig_Preset, alone or combined with a Charge_Model KernelConfig_Preset, the final state hash of a run SHALL be independent of the thresholds (invariant).
8. WHEN G37 is diagnosed, THE QAS repository SHALL record the cause in `docs/physics-gaps.md`, and WHEN G37 is fixed, THE QAS repository SHALL remove the `#[ignore]` from both `tests/rigid_motion.rs` periodic-invariance tests.
9. WHEN the G1 `uff-geometric` candidate is re-run after G15 is fixed, THE Fidelity_Tool SHALL produce a new Fidelity_Report for G1 on top of the G15 KernelConfig_Preset.

### Requirement 24: Dipoles and Hydrogen Bonding (Phase B)

**User Story:** As a student, I want molecules to have the correct dipole moments and water to form hydrogen bonds of the right strength, so that polarity is quantitative.

#### Acceptance Criteria

1. THE CLI_Harness SHALL report per-molecule Dipole_Moments in debye in its `--molecules` output and in the Matrix_Row detail output.
2. WHEN gas-phase H₂O, HF, HCl, NH₃, and NaCl molecules are relaxed at 0 K under the Charge_Model KernelConfig_Preset, THE Validation_Suite SHALL compare each Dipole_Moment magnitude with its Reference_Dataset entry within Reference_Tolerance (Target_Test T42).
3. WHEN a water dimer is relaxed at 0 K, THE Validation_Suite SHALL compare the dimer binding energy and the O···O distance with the Reference_Dataset within Reference_Tolerance (Target_Test T44).
4. WHEN `water_liquid` runs at 298 K, THE Validation_Suite SHALL compare the H_Bond_Count with the Reference_Dataset entry computed with the same Luzar–Chandler criterion and the same counting convention, within a band equal to the spread of the cited reference values for that criterion plus Reference_Tolerance (Target_Test T45).
5. THE metrics module SHALL count H_Bonds with the Luzar–Chandler criterion in the Glossary, with minimum-image distances, and report the H_Bond_Count with the counting convention in the Glossary.
6. WHEN `water_liquid` runs at 298 K, THE Validation_Suite SHALL compare the g_OO first-peak position and height, the O–O coordination number to the first g_OO minimum, and the first intermolecular peak positions of g_OH and g_HH with Reference_Dataset entries from neutron and X-ray diffraction within Reference_Tolerance (Target_Test T67).
7. THE Reference_Dataset entry for T45 SHALL record the H_Bond criterion, the counting convention, and every source value that defines the band.

### Requirement 25: Polar and Non-Polar Interactions (Phase B)

**User Story:** As an educator, I want oil and water to separate and polar salts to dissolve only in polar solvents, so that "like dissolves like" emerges from the physics.

#### Acceptance Criteria

1. THE Scene_Catalog SHALL include an `oil_water` scene with a random mixture of a non-polar species and water at 298 K.
2. WHEN `oil_water` runs for its stated window, THE Validation_Suite SHALL compute the like-neighbour fraction and pass when the final value exceeds the frame-0 value by at least 0.10 on every seed (Target_Test T46).
3. THE Scene_Catalog SHALL include an `nh3_hcl` scene with gas-phase NH₃ and HCl at 298 K.
4. WHEN `nh3_hcl` runs for its stated window, THE Validation_Suite SHALL report the NH₄⁺–Cl⁻ ion-pair count and pass when at least 50% of the limiting reagent forms NH₄Cl ion pairs on every seed (Target_Test T47).

### Requirement 26: Electrostatics Performance (Phase B)

**User Story:** As a user, I want long-range electrostatics to stay fast enough for liquid scenes, so that polarity does not make the sandbox unusable.

#### Acceptance Criteria

1. THE Validation_Suite SHALL include a Target_Test that runs `water_liquid` with the Charge_Model and Electrostatics_Solver KernelConfig_Presets and `--bench`, and passes when the mean frame time is at most 2.0 times the `baseline` mean frame time measured in the same run (Target_Test T48).
2. WHEN T48 runs, THE Validation_Suite SHALL report the time spent in the Charge_Model and in the Electrostatics_Solver as fractions of the frame time.

### Requirement 27: Atom Composition Model (Phase C)

**User Story:** As a physics developer, I want each atom to carry its proton, neutron, and electron counts, so that ions, isotopes, and transmutation are part of the kernel state instead of fixed labels.

#### Acceptance Criteria

1. THE Physics_Kernel SHALL store an Atom_Composition for every atom slot in a preallocated buffer.
2. THE Physics_Kernel SHALL derive the element, the Element_Table row, the pair-table rows, the valence, and the Formal_Charge of every atom from its Atom_Composition.
3. THE Physics_Kernel SHALL derive the mass of an atom with explicit N from the Nuclide_Table atomic mass, corrected for n_e − Z electron masses, and the mass of a Natural_Mode atom from the standard atomic weight.
4. WHEN an Atom_Composition changes, THE Physics_Kernel SHALL update the derived properties of that atom before the next force evaluation without heap allocation.
5. WHEN a scene defines no composition for an atom, THE Physics_Kernel SHALL assign Natural_Mode for that atom.
6. THE Scene_Catalog SHALL accept per-species isotope and charge-state overrides, written as isotope-labelled SMILES atoms such as `[2H]` and `[Na+]`.
7. THE CLI_Harness SHALL print Z, N, n_e, partial charge, and Formal_Charge per atom in its per-atom detail output.
8. FOR ALL Atom_Compositions accepted by the Physics_Kernel, encoding the composition into the Wasm_Bridge snapshot layout and decoding the snapshot SHALL give the same Atom_Composition (round-trip property).

### Requirement 28: Nuclide and Element Tables (Phase C)

**User Story:** As a physics developer, I want a sourced nuclide table and element properties for every element that composition changes can produce, so that a changed atom always has physical properties.

#### Acceptance Criteria

1. THE Nuclide_Table SHALL cover every stable Nuclide of Z = 1–20, 26, 35, and 53, every radioactive Nuclide used by a Lab_Experiment, and every daughter Nuclide those decays produce.
2. THE Element_Table SHALL cover every Z that appears in the Nuclide_Table, adding at least He, Li, Be, B, and Ne to the 16 elements present at the start of this feature.
3. THE Element_Table SHALL give each added noble gas a maximum valency of 0.
4. THE QAS repository SHALL generate the Physics_Kernel copy of the Nuclide_Table and Element_Table from one JSON source, with a check that fails when the generated Rust include file differs from the JSON source.
5. FOR ALL Nuclide_Table entries with a decay mode, the daughter Nuclide SHALL appear in the Nuclide_Table and the decay SHALL conserve proton-plus-neutron count and charge when emitted particles are included (invariant).
6. FOR ALL Nuclide_Table entries, the Q-value of each decay mode SHALL equal the mass difference of parent and products times c² within the Nuclide_Table uncertainty (model-based property).

### Requirement 29: Composition Operations ("Quantum Tickling") (Phase C)

**User Story:** As a student, I want to add or remove an electron, proton, or neutron on an atom and watch the result, so that I can explore ions, isotopes, and unstable nuclei.

#### Acceptance Criteria

1. THE Composition_API SHALL provide six operations on one atom slot: add electron, remove electron, add proton, remove proton, add neutron, remove neutron.
2. WHEN a Composition_API operation is applied, THE Physics_Kernel SHALL write one Composition_Event with the energy change from the Nuclide_Table masses, ionization energies, or electron affinities.
3. WHEN a Composition_API operation changes the mass of an atom, THE Physics_Kernel SHALL keep the atom's momentum unchanged and record the resulting kinetic-energy change in the Energy_Ledger as external work.
4. IF a Composition_API operation would produce a (Z, N) pair absent from the Nuclide_Table, Z < 1, N < 0, or n_e < 0, THEN THE Physics_Kernel SHALL leave the state unchanged and return an error code naming the reason.
5. WHEN a Composition_API operation on an atom in Natural_Mode changes Z or N, THE Physics_Kernel SHALL first assign the most abundant Nuclide of that element as N.
6. THE CLI_Harness SHALL accept timestamped Composition_API operations as `--tickle <frame>:<slot>:<op>` options and apply them at the start of the stated frame.
7. FOR ALL atoms, applying an add operation followed by the matching remove operation SHALL restore the Atom_Composition, and the Energy_Ledger external-work total SHALL return to its prior value within 1e-9 kJ/mol (round-trip property).

### Requirement 30: Ionization and Electron Attachment (Phase C)

**User Story:** As a physics developer, I want ionization and electron attachment to cost and release the correct energies, so that ion formation is energetically realistic.

#### Acceptance Criteria

1. WHEN an electron is removed from an atom, THE Physics_Kernel SHALL charge the Energy_Ledger with the Element_Table ionization energy of the current charge state.
2. WHEN an electron is attached to an atom, THE Physics_Kernel SHALL credit the Energy_Ledger with the Element_Table electron affinity of the current charge state.
3. WHERE the Charge_Model KernelConfig_Preset is selected, THE Charge_Model SHALL use the changed Formal_Charge of the atom's Charge_Fragment from the next charge update.
4. FOR ALL elements in the Element_Table, removing k electrons in sequence SHALL charge the Energy_Ledger with the sum of the first k ionization energies within 1e-9 kJ/mol (model-based property).

### Requirement 31: Electron Transfer Between Atoms (Phase C)

**User Story:** As an educator, I want sodium and chlorine atoms to exchange an electron at the right distance, so that ionic bond formation follows from energetics.

#### Acceptance Criteria

1. WHERE the electron-transfer KernelConfig_Preset is selected, THE Physics_Kernel SHALL transfer one electron from a donor atom to an acceptor atom when the energy of the ion pair at the current separation, including the ionization energy, the electron affinity, and the Coulomb attraction, is lower than the energy of the neutral pair.
2. WHEN an electron transfer occurs, THE Physics_Kernel SHALL write one Composition_Event for each of the two atoms and keep the Energy_Ledger closed.
3. FOR ALL electron transfers, the total charge of the system SHALL be unchanged (invariant).
4. THE Scene_Catalog SHALL include a `harpoon_nacl` scene of Na and Cl atoms in the gas phase.
5. WHEN `harpoon_nacl` runs, THE Validation_Suite SHALL report the mean donor–acceptor separation at electron transfer and compare it with the harpoon crossing radius in the Reference_Dataset within Reference_Tolerance, and report the Na⁺Cl⁻ ion-pair count (Target_Test T52).

### Requirement 32: Radioactive Decay (Phase C)

**User Story:** As a student, I want unstable nuclei to decay with the correct half-lives and products, so that radioactivity is part of the simulation.

#### Acceptance Criteria

1. WHILE an atom holds a Nuclide with a finite half-life, THE Decay_Engine SHALL decide once per substep whether the atom decays, with probability 1 − exp(−λ·s·Δt), where λ = ln 2 / t½, s is the Decay_Time_Scale, and Δt is the substep length.
2. WHEN a decay occurs, THE Decay_Engine SHALL select the mode by the Nuclide_Table branching ratios, change the Atom_Composition to the daughter, create the Emitted_Particles of the mode, and write one Decay_Event to the Decay_Log.
3. THE Decay_Engine SHALL support the modes α, β⁻, β⁺, electron capture, isomeric γ transition, and neutron emission.
4. FOR ALL Decay_Events, the proton-plus-neutron count, the total charge including Emitted_Particles, and the total energy including the Q-value SHALL be conserved (invariant).
5. FOR ALL Decay_Events, the momentum of the daughter atom plus the Emitted_Particles SHALL equal the momentum of the parent atom within 1e-9 relative (invariant).
6. WHEN a β⁻ or β⁺ decay occurs, THE Decay_Engine SHALL sample the electron or positron energy from the Nuclide_Table spectrum shape and assign the rest of the Q-value to the neutrino.
7. IF the Decay_Log reaches its capacity within one frame, THEN THE Decay_Engine SHALL continue decaying atoms, count the unlogged Decay_Events, and report the count in the Observables overflow counter.
8. THE CLI_Harness SHALL accept `--decay-scale <s>` and print every Decay_Event in its `--events` output.
9. WHERE the Decay_Time_Scale differs from 1, THE Sandbox_UI and the CLI_Harness SHALL show the Decay_Time_Scale next to every displayed half-life and decay count.

### Requirement 33: Emitted Particles and Energy Deposition (Phase C)

**User Story:** As a physics developer, I want emitted particles to carry their energy into the surrounding matter or out of the box, so that radiation effects and energy conservation are realistic.

#### Acceptance Criteria

1. THE Particle_Transport SHALL store Emitted_Particles in a preallocated buffer with a stated capacity.
2. WHILE an electron, positron, or α particle is in flight, THE Particle_Transport SHALL move it in a straight line and deposit energy in atoms within a stated radius of its path according to the stopping power from the Reference_Dataset.
3. WHEN deposited energy at an atom exceeds the atom's current ionization energy, THE Particle_Transport SHALL ionize the atom through the Composition_API path.
4. WHEN deposited energy at an atom remains after ionization, THE Particle_Transport SHALL add the remainder to the atom's kinetic energy up to a stated per-atom cap per substep and carry any excess further along the particle path.
5. WHEN an α particle stops, THE Particle_Transport SHALL convert it into a He atom with two electrons attached through the electron-attachment path.
6. WHEN a positron stops, THE Particle_Transport SHALL remove it and one electron from the nearest atom and create two 511 keV γ photons with opposite momenta.
7. WHEN a γ photon or a neutrino is created, or a particle leaves the periodic domain through a non-periodic face or exceeds its stated maximum path length, THE Particle_Transport SHALL remove it and record its energy as escaped energy in the Energy_Ledger.
8. FOR ALL frames, the Energy_Ledger sum of kinetic, potential, particle, rest-mass, ionization, escaped, thermostat, and external-work energy SHALL be constant within 1e-6 relative while no thermostat acts and within the thermostat term otherwise (invariant).
9. WHERE the optional neutron-capture KernelConfig_Preset is selected, THE Particle_Transport SHALL capture thermal neutrons with the Reference_Dataset capture cross sections and emit the capture γ with recoil on the capturing atom.
10. FOR ALL substeps, no atom SHALL have a non-finite position, velocity, or force after energy deposition (invariant).

### Requirement 34: Composition Experiments (Phase C)

**User Story:** As an educator, I want experiments that show isotope effects, half-lives, decay conservation, and ion formation, so that the composition model is proven against measurements.

#### Acceptance Criteria

1. WHEN `isotope_h2_d2` (H₂ and D₂ gas at 298 K) runs, THE Validation_Suite SHALL compare the mean-speed ratio of H₂ to D₂ with √(m_D₂/m_H₂) and the stretch frequency ratio from the velocity autocorrelation spectrum with the Reference_Dataset ratio within Reference_Tolerance (Target_Test T49).
2. WHEN `half_life` (at least 1000 atoms of a radioactive Nuclide with a stated Decay_Time_Scale) runs, THE Validation_Suite SHALL fit the surviving-atom count to an exponential and pass when the fitted half-life divided by the Decay_Time_Scale lies within the 3σ binomial band of the Nuclide_Table half-life on every seed (Target_Test T50).
3. WHEN `decay_chain` (a scene with α, β⁻, and β⁺ emitters) runs, THE Validation_Suite SHALL pass when the Energy_Ledger closes within 1e-6 relative and the nucleon and charge totals including Emitted_Particles are unchanged on every frame (Target_Test T51).
4. THE Validation_Suite SHALL include a Target_Test that runs `water_cluster` and `knallgas_3d` with the Atom_Composition model in Natural_Mode and `--bench`, and passes when each mean frame time is at most 1.05 times the `baseline` mean frame time measured in the same run (Target_Test T53).
5. WHERE the optional Szilard–Chalmers experiment is added, THE Validation_Suite SHALL report the fraction of capture recoils that break the bond of the capturing atom in an ethyl iodide scene (optional Target_Test T54).
6. WHERE the optional radiolysis experiment is added, THE Validation_Suite SHALL compare the radiolysis yields of H₂ and OH per 100 eV deposited in water with the Reference_Dataset within Rate_Tolerance (optional Target_Test T55).

### Requirement 35: Zero-Point Energy (Phase D)

**User Story:** As a physics developer, I want bond zero-point energies and D₀ values that depend on isotope mass, so that isotope effects on bond energies are correct.

#### Acceptance Criteria

1. THE CLI_Harness SHALL report for every bonded pair profile the well depth D_e, the harmonic frequency ω from the reduced mass of the actual isotopes, the ZPE, and D₀ = D_e − ZPE.
2. WHEN pair profiles are computed for H₂, HD, and D₂, THE Validation_Suite SHALL compare each D₀ with the Reference_Dataset within Reference_Tolerance (Target_Test T56).
3. FOR ALL bonded pairs and isotopes, the reported ω SHALL scale as 1/√μ at fixed D_e and α within 1e-12 relative (model-based property).
4. THE Validation_Suite SHALL keep the T3 comparison of the classical well with D_e, as approved on 2026-11-23.

### Requirement 36: Tunneling (Phase D)

**User Story:** As a physics developer, I want hydrogen to tunnel through reaction barriers, so that low-temperature rates and isotope effects match experiment.

#### Acceptance Criteria

1. WHERE a Tunneling_Model KernelConfig_Preset is selected, THE Tunneling_Model SHALL add tunneling of H, D, and T through bond-breaking and abstraction barriers with a method stated in the KernelConfig_Preset (a WKB or Bell transmission correction, a Feynman–Hibbs effective potential, or a ring-polymer-inspired approximation).
2. THE Tunneling_Model SHALL be deterministic, drawing any random decision from a Random_Stream.
3. WHILE the Tunneling_Model is selected, THE Physics_Kernel SHALL keep the Energy_Ledger closed within 1e-6 relative over a run with no thermostat.
4. FOR ALL barriers and masses, the Tunneling_Model transmission factor SHALL be at least 1, decrease as mass increases, and approach 1 as temperature increases (invariant).
5. WHILE no Tunneling_Model KernelConfig_Preset is selected, THE Physics_Kernel SHALL produce the same state hash as without the Tunneling_Model code.

### Requirement 37: Kinetic Isotope Effect and Low-Temperature Rates (Phase D)

**User Story:** As an educator, I want measured isotope effects and tunneling-dominated rates, so that the quantum corrections are proven against experiment.

#### Acceptance Criteria

1. WHEN `kie_cl_h2` (Cl + H₂) and `kie_cl_d2` (Cl + D₂) run at 298 K, THE Validation_Suite SHALL compute k_H / k_D with the Rate_Estimator and compare it with the Reference_Dataset KIE within Rate_Tolerance (Target_Test T57).
2. WHEN the D + H₂ → HD + H reaction runs at 200 K and 1000 K under the Tunneling_Model and without the Tunneling_Model, THE Validation_Suite SHALL compare the Tunneling_Model rate constant at each temperature with the measured D + H₂ rate constant in the Reference_Dataset within Rate_Tolerance, and report the rate constant without the Tunneling_Model and the tunneling enhancement factor at each temperature (Target_Test T58).
3. THE Rate_Estimator SHALL report each rate constant with the event count and a 95% Poisson confidence interval.
4. FOR ALL event counts, concentrations, volumes, and times, the Rate_Estimator SHALL return a rate constant proportional to the event count and inversely proportional to the time and to the concentration product (metamorphic property).
5. WHEN the H + H₂ → H₂ + H exchange reaction runs at 200 K and 1000 K under the Tunneling_Model, THE Validation_Suite SHALL compare the distinguishable-atom exchange rate constant with the Reference_Dataset entry from converged quantum-dynamics thermal rates on a high-level H₃ potential energy surface within Rate_Tolerance (Secondary_Target_Test T65).
6. THE Reference_Dataset entries for T58 and T65 SHALL record that D + H₂ is a measured isotopologue proxy for H + H₂ and that the H + H₂ entry is a theoretical value, with the potential energy surface and the method named.

### Requirement 38: Additional Realism Experiments (Extras, Optional)

**User Story:** As a physics developer, I want further macroscopic measurements, so that the proof of realism covers thermal, equilibrium, and spectroscopic properties.

#### Acceptance Criteria

1. WHERE the heat-capacity experiment is added, THE Validation_Suite SHALL compute the isochoric heat capacity of liquid water and Ar gas from energy fluctuations or a finite temperature difference and compare it with the Reference_Dataset within Reference_Tolerance (optional Target_Test T59).
2. WHERE the vapor-pressure experiment is added, THE Validation_Suite SHALL compute the vapor pressure of Ar at two temperatures from a liquid–vapor coexistence scene and compare it with the Reference_Dataset within Rate_Tolerance (optional Target_Test T60).
3. WHERE the calorimetry experiment is added, THE Validation_Suite SHALL compute the reaction energy of 2H₂ + O₂ → 2H₂O from the Energy_Ledger heat removed by the thermostat and compare it with the Reference_Dataset reaction enthalpy, corrected to the simulated conditions, within Reference_Tolerance (optional Target_Test T61).
4. WHERE the equilibrium experiment is added, THE Validation_Suite SHALL compute the equilibrium constant of 2NO₂ ⇌ N₂O₄ from Product_Counts at equilibrium and compare it with the Reference_Dataset within Rate_Tolerance (optional Target_Test T62).
5. WHERE the vibrational-spectrum experiment is added, THE Validation_Suite SHALL compute the H₂O vibrational band positions from the velocity autocorrelation function and compare them with the Reference_Dataset IR band positions within Reference_Tolerance (optional Target_Test T63).
6. WHERE the thermal-conductivity experiment is added, THE Validation_Suite SHALL compute the thermal conductivity of liquid Ar by a Green–Kubo or non-equilibrium method and compare it with the Reference_Dataset within Rate_Tolerance (optional Target_Test T64).
7. FOR ALL velocity time series, the vibrational spectrum computed from the velocity autocorrelation function SHALL have its total integrated intensity equal to the mean squared velocity within 1e-6 relative (invariant).

### Requirement 39: Spin–Orbit Coupling of Open-Shell Atoms and Radicals (Phase A)

**User Story:** As a physics developer, I want the kernel to include the spin–orbit stabilization of open-shell atoms and OH radicals, so that reaction barriers and reaction energies can be compared with the spin–orbit-inclusive (experimentally relevant) reference values.

#### Acceptance Criteria

1. WHERE the spin–orbit KernelConfig_Preset is selected, THE Physics_Kernel SHALL add to the potential energy of every Spin_Orbit_Centre a term equal to −ε·S, where ε is the Spin_Orbit_Stabilization of the centre's state and S is a switching factor of the centre's bond orders.
2. THE Physics_Kernel SHALL set S to 1 while the bond order added to the centre's reference state (total bond order 0 for a free atom; bond order 1 to H and 0 to every other atom for OH) is at most the Plateau_Bond_Order, and to 0 when the added bond order reaches the Quench_Bond_Order.
3. THE Physics_Kernel SHALL compute S as a function of bond orders with continuous first and second derivatives, and SHALL apply the forces of the spin–orbit term as its exact negative gradient through the bond-order derivatives.
4. FOR ALL atom configurations under the spin–orbit KernelConfig_Preset, each spin–orbit force component SHALL equal the negative central finite difference of the spin–orbit energy within a relative tolerance of 1e-6 (model-based property).
5. FOR ALL Spin_Orbit_Centres, the spin–orbit energy SHALL equal −ε within 1e-12 kJ/mol while the added bond order is at most the Plateau_Bond_Order, 0 when it is at or above the Quench_Bond_Order, and SHALL be non-increasing in magnitude as the added bond order increases (invariant).
6. THE Element_Table and the Reference_Dataset SHALL record ε for every Spin_Orbit_Centre state with its source: NIST ASD fine-structure level energies for atoms, and the Huber–Herzberg spin–orbit constant for OH X ²Π.
7. WHILE the spin–orbit KernelConfig_Preset is selected, THE Physics_Kernel SHALL rebase the well depth of every pair that quenches a Spin_Orbit_Centre, so that the dissociation energy of each diatomic, measured to the lowest fine-structure levels of its fragments, equals the value without the spin–orbit KernelConfig_Preset.
8. FOR ALL diatomic pair profiles, the well depth under the spin–orbit KernelConfig_Preset SHALL equal the well depth without the spin–orbit KernelConfig_Preset within 1e-9 kJ/mol (invariant, keeps T3 unchanged).
9. WHEN a Path_Profile is printed under the spin–orbit KernelConfig_Preset, THE CLI_Harness SHALL report the barrier height and reaction energy with the spin–orbit term and without it, and the value of S at the barrier maximum for every Spin_Orbit_Centre.
10. WHEN the `oh_h2`, `cl_h2`, and `o_h2` Path_Profiles are computed under the spin–orbit KernelConfig_Preset, THE Validation_Suite SHALL compare each barrier and reaction energy with the spin–orbit term against the HTBH38/08 REF2 Reference_Dataset entries within Reference_Tolerance (Target_Test T66).
11. WHEN T27 and the T29 barrier checks run under a KernelConfig_Preset with the spin–orbit term, THE Validation_Suite SHALL compare the barriers without the spin–orbit term against the HTBH38/08 REF1 entries, so that T27 and T29 keep their definitions.
12. WHILE the spin–orbit KernelConfig_Preset is not selected, THE Physics_Kernel SHALL produce the same state hash as without the spin–orbit code.
