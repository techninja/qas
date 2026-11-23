# Requirements Document

## Introduction

QAS (Quantum Atomic Sandbox) is a browser chemistry sandbox backed by a Rust physics kernel (`wasm-kernel/`). The kernel compiles to WebAssembly for the browser (via `wasm-pack`, see `scripts/build-wasm.js`) and to a native CLI harness (`qas_sim`, via `cargo run --features cli`). The ground-truth suite in `scripts/validate.js` has 11 tests (T1–T11), and all 11 pass as of commit `40a8639`.

This feature finishes the platform buildout in three parts:

1. **Agent-runnable tooling.** The workspace currently has no Rust toolchain (`cargo`, `rustup`, `wasm-pack` are absent from `PATH` and `~/.cargo/bin`). The CI workflow (`.github/workflows/spec.yml`) runs no Rust build and no physics validation. The node-test step in CI also references a `tests/` directory that does not exist. This feature adds a reproducible, non-interactive bootstrap and one command that builds and tests everything.
2. **Expanded experiment support.** The work covers the remaining experiment targets in `UPGRADE_TODO.md`: E3 peroxide thermal decomposition, E4 NaCl solvation, and E6 argon clustering. It adds validation coverage for catalog scenes that have none today (`methane_burn`, `neutralization`, `sodium_water`, `hf_water`) and makes T6 test real argon atoms. T6 currently runs `water_cluster` without any Ar and checks only the KE ratio.
3. **Physics engine buildout and interactivity.** The work covers the gaps in `docs/physics-gaps.md` (G3, G4, G6, G7, G8, G9, G10, G11), the reported-bond hysteresis described in `docs/physics-engine.md`, thermodynamic observables (temperature, pressure, energy), and sandbox controls that let users change those quantities and watch the results.
4. **Matrix sweeps for data gathering.** `wasm-kernel/src/bin/qas_sim.rs` already has four fixed sweeps (`--sweep` over γ, `--sweep-spark` over γ × spark frame, `--sweep-morse` over Morse scale × spark frame, `--sweep-photon` over photon energy × spark frame). They run in parallel through a Rayon `par_sweep`, but their axes and values are compiled in and they accept only legacy JSON scene files. Requirement 22 adds a general N-dimensional Matrix_Sweep over scene, preset, seed, and physical parameters in one process, and makes the Validation_Suite, the seed sweep, and the Fidelity_Report use it instead of one process per run. The four existing sweeps keep their output unchanged.

`UPGRADE_TODO.md` describes G2 in terms of `BO_ON`/`BO_OFF` Schmitt thresholds. Commit `614ddd3` removed that Schmitt trigger. The kernel now reports bonds using `BO_REPORT_ON = 0.40` and `BO_REPORT_OFF = 0.10` (`wasm-kernel/src/physics/bonds.rs`) and keeps `BO_ON = 0.15` as the physics exclusion threshold (`wasm-kernel/src/physics/types.rs`). These requirements target the current code, and Requirement 9 restates G2 for the reported-bond layer.

The architecture principles in `UPGRADE_TODO.md` remain binding. The Physics_Kernel owns all forces, integration, bond events, and boundaries. Scenes store intent (SMILES, ratio, seed, domain) and are laid out in Rust. The browser and the CLI share one scene catalog.

The "What NOT to change" list in `UPGRADE_TODO.md` is no longer an absolute constraint. Physical realism is the deciding criterion (Requirement 19). A Protected_Item stays as it is unless a Fidelity_Report shows that changing it brings the simulation closer to the Reference_Dataset. Each item on the list was re-evaluated:

| Protected_Item | Physics model? | Disposition |
|---|---|---|
| `BOND_TABLE` BDE / r₀ / α values | Yes | Kept by default. Open to change under Requirement 19 and Requirement 21. |
| `bondHelpers.js` Pauling ionic % formula | Yes (charge model) | Kept by default. Open to change under Requirement 19. |
| `elements.js` `epsilon` / `sigma` (LJ parameters) | Yes | Reinstated as gap G1. Evaluated under Requirement 20. |
| BAOAB integrator structure | Yes | Kept by default. Open to change under Requirement 19, measured by thermostat statistics. |
| `R_GAS`, `K_COUL` | Exact physical constants | Kept. A changed value would move the simulation away from the reference values. |
| `grid_fill` seeds (knallgas 11, h2_f2 11, methane_burn 5) | No (initial condition) | Kept for the Baseline_Tests. Seed sensitivity is reported under Requirement 19. |
| `moleculeDetector.js` connected-component graph | No (graph algorithm) | Kept. Realism does not apply. |
| Clearstack spec constraints | No (code conventions) | Kept. Requirement 18 covers these constraints. |

`docs/physics-gaps.md` marks G1 (LJ mixing rule) as "not a priority" only because of this list. Requirement 20 reinstates G1.

## Glossary

- **QAS**: The Quantum Atomic Sandbox application in this repository.
- **Toolchain_Bootstrap**: The setup script that installs and verifies the Rust toolchain components that the build and test scripts need.
- **Toolchain_Doctor**: The read-only check that reports whether each required tool is present, which version is installed, and whether that version satisfies the pinned requirement.
- **Required_Tools**: `rustup`, the pinned stable Rust toolchain (`cargo`, `rustc`), the `wasm32-unknown-unknown` target, `wasm-pack`, Node.js ≥ 24, and the Playwright Chromium browser.
- **Check_Command**: The single npm entry point that runs every build and test stage non-interactively and in sequence.
- **Check_Stage**: One step of the Check_Command: toolchain doctor, wasm build, CLI build, Rust unit tests, spec compliance, node tests, browser tests, Matrix_Sweep smoke, or physics validation.
- **Check_Report**: The machine-readable JSON file written by the Check_Command that records the outcome, duration, and failure output of every Check_Stage.
- **Physics_Kernel**: The Rust crate in `wasm-kernel/`, which computes all forces, integration, bond orders, bond events, and boundary conditions.
- **Wasm_Build**: The `wasm-pack` build of the Physics_Kernel copied to `src/vendor/wasm-kernel/` by `scripts/build-wasm.js`.
- **CLI_Harness**: The native `qas_sim` binary built from `wasm-kernel/src/bin/qas_sim.rs`.
- **Scene_Catalog**: The Rust scene definitions in `wasm-kernel/src/scenes.rs` plus the layout code in `wasm-kernel/src/layout.rs`.
- **Experiment_Catalog**: The display metadata list in `src/data/experimentCatalog.js`.
- **Validation_Suite**: The ground-truth physics test runner in `scripts/validate.js`.
- **Gate_Test**: A Validation_Suite test whose failure makes the Validation_Suite exit with a non-zero code.
- **Target_Test**: A Validation_Suite test that reports its metric and pass/fail status but does not affect the Validation_Suite exit code until it is promoted to a Gate_Test.
- **Baseline_Tests**: The Gate_Tests T1–T11 with the thresholds defined in `scripts/validate.js` at commit `40a8639`.
- **BO**: The continuous bond order BO_ij(r) between atoms i and j, including σ and π components.
- **Bond_Reporter**: The Physics_Kernel component that converts BO values into the reported bond list and bond events returned by `get_bonds` and `get_bond_events`.
- **Transition_Pair**: An atom pair whose BO lies between the Bond_Reporter OFF threshold and the Bond_Reporter ON threshold, and which is not currently reported as bonded.
- **Wasm_Bridge**: `src/sim/wasmBridge.js`, the JS module that calls the Wasm_Build exports.
- **Renderer**: The canvas rendering modules in `src/sim/renderer*.js`.
- **EHT_Solver**: `src/sim/ehtSolver.js`, the extended-Hückel solver used for orbital display only.
- **Sandbox_UI**: The sandbox page in `src/pages/sandbox/` and its controls.
- **Experiment_HUD**: The experiment status display driven by `src/sim/experimentHud.js` and `src/sim/reactionRules.js`.
- **Observables**: Instantaneous temperature (K), pressure (bar), kinetic energy, potential energy, and total energy (kJ/mol) computed by the Physics_Kernel.
- **Plane_Alignment**: The PCA principal-plane torque described in `docs/physics-engine.md` §3D Projection.
- **Spec_Check**: `node scripts/spec.js all`, the Clearstack compliance check (lint, formatting, 150-line file limit, import aliases).
- **Protected_Item**: A physics model, parameter set, or value listed under "What NOT to change" in `UPGRADE_TODO.md` whose disposition table entry in the Introduction marks it as open to change: `BOND_TABLE` values, the `bondHelpers.js` ionic % formula, `elements.js` `epsilon`/`sigma`, and the BAOAB integrator structure.
- **Reference_Dataset**: A versioned file in the repository that lists experimental or high-level reference values with a cited source and an uncertainty for each value. Examples are gas-phase bond lengths, bond dissociation energies, vibrational frequencies, bond angles, liquid density, radial distribution function (RDF) peak positions, self-diffusion coefficients, dimer well depths, and the Maxwell–Boltzmann velocity distribution.
- **Realism_Metric**: One simulated quantity paired with its Reference_Dataset entry, scored as the absolute relative error |simulated − reference| / |reference|.
- **Fidelity_Score**: The mean Realism_Metric error over a fixed list of Realism_Metrics.
- **Fidelity_Report**: A generated document that lists, for a Baseline_Variant and a Candidate_Variant, every Realism_Metric value, the Fidelity_Score, and the Baseline_Test results.
- **Baseline_Variant**: The Physics_Kernel configuration with the Protected_Item at its value before the proposed change.
- **Candidate_Variant**: The Physics_Kernel configuration with the proposed change to a Protected_Item applied.
- **Realism_Gain**: The condition that the Candidate_Variant Fidelity_Score is lower than the Baseline_Variant Fidelity_Score and that no single Realism_Metric error increases by more than 5 percentage points.
- **Conservative_Pair_Force**: The Morse/bond-order pair force equal to the exact negative gradient −dV/dr of the pair energy V(r) = De·[e^{−2u} − 2·BO_σ(r)·e^{−u}], u = α(r − r0), including the dBO_σ/dr term. It is shipped as the `conservative-bo` Candidate_Variant preset.
- **Current_Pair_Force**: The Morse pair force at commit `40a8639`, 2αDe·e^{−u}(e^{−u} − BO_σ), which omits the dBO_σ/dr term. It is kept as the `baseline` fallback preset.
- **Pair_Cutoff**: The distance beyond which the Physics_Kernel computes no Morse/bond-order interaction for a pair, 2.4·r0 of the pair.
- **Noble_Wall**: The Morse Pauli repulsion term applied, with zero covalent attraction, to pairs in which either atom has max valency 0. It is shipped as the `noble-wall` Candidate_Variant preset.
- **Threshold_Update**: A change to a Baseline_Test threshold that is looser than the threshold at commit `40a8639`, justified because the old threshold encoded less realistic behaviour.
- **KernelConfig_Preset**: A named Physics_Kernel configuration selected with the CLI_Harness `--config <name>` option or the Wasm_Bridge `wasm_set_config(name)` setting, for example `baseline`, `legacy-40a8639`, `conservative-bo`, or `noble-wall`.
- **Legacy_Sweeps**: The four fixed sweeps already in the CLI_Harness: `--sweep`, `--sweep-spark`, `--sweep-morse`, and `--sweep-photon`.
- **Matrix_Axis**: One named input dimension of a Matrix_Sweep with an ordered list of values. The axis names are `scene`, `preset`, `seed`, `bath`, `gamma`, `morse`, `spark`, `photon`, and `frames`.
- **Matrix_Block**: A named set of Matrix_Axes plus output options. The Matrix_Cells of a Matrix_Block are the Cartesian product of its Matrix_Axis value lists.
- **Matrix_Spec**: The ordered list of Matrix_Blocks for one Matrix_Sweep, given either as `--matrix` options (one Matrix_Block) or as a JSON matrix file.
- **Matrix_Cell**: One simulation run for one combination of Matrix_Axis values in one Matrix_Block.
- **Cell_Coordinates**: The Matrix_Block index followed by the index of each Matrix_Axis value within its value list, in the canonical axis order `scene`, `preset`, `seed`, `bath`, `gamma`, `morse`, `spark`, `photon`, `frames`.
- **Matrix_Sweep**: One CLI_Harness process that runs every Matrix_Cell of a Matrix_Spec and writes one Matrix_Row per Matrix_Cell.
- **Matrix_Row**: The output record of one Matrix_Cell: its Cell_Coordinates, its effective axis values, its metrics, and its status.
- **Deterministic_Columns**: Every Matrix_Row field except the frame-time fields.
- **Cell_Cap**: The largest Matrix_Cell count the CLI_Harness runs without an explicit `--max-cells` override.
- **Sweep_Runner**: The node entry point `scripts/sweep.js`, run with `npm run sweep -- <args>`, that builds the CLI_Harness once, runs one Matrix_Sweep, and stores its output under `.check/sweeps/`.

## Requirements

### Requirement 1: Rust Toolchain Bootstrap

**User Story:** As a developer or coding agent, I want one non-interactive command that installs the Rust toolchain the build needs, so that I can build the Physics_Kernel on a clean machine without manual steps.

#### Acceptance Criteria

1. THE QAS repository SHALL declare the pinned Rust toolchain channel and the `wasm32-unknown-unknown` target in a toolchain file at the root of `wasm-kernel/`.
2. WHEN the Toolchain_Bootstrap is run, THE Toolchain_Bootstrap SHALL install each missing Required_Tool without prompting for user input.
3. WHEN the Toolchain_Bootstrap is run and a Required_Tool is already installed at a satisfying version, THE Toolchain_Bootstrap SHALL leave that Required_Tool unchanged.
4. WHEN the Toolchain_Bootstrap finishes, THE Toolchain_Bootstrap SHALL print the name and installed version of each Required_Tool.
5. IF the Toolchain_Bootstrap fails to install a Required_Tool, THEN THE Toolchain_Bootstrap SHALL exit with a non-zero code and print the failing tool name and the command that failed.
6. WHEN the Toolchain_Bootstrap installs `rustup`, THE Toolchain_Bootstrap SHALL print the shell `PATH` entry needed to use `cargo` in a new shell.
7. FOR ALL machine states, running the Toolchain_Bootstrap twice in a row SHALL produce the same installed tool versions as running the Toolchain_Bootstrap once (idempotence).

### Requirement 2: Toolchain Verification

**User Story:** As a coding agent, I want a read-only toolchain check, so that I can find out what is missing before I start a long build.

#### Acceptance Criteria

1. WHEN the Toolchain_Doctor is run, THE Toolchain_Doctor SHALL report the presence, installed version, and pinned-version status of each Required_Tool.
2. THE Toolchain_Doctor SHALL complete without installing, removing, or modifying any tool.
3. IF any Required_Tool is missing or below the pinned version, THEN THE Toolchain_Doctor SHALL exit with a non-zero code and print the command that installs the missing Required_Tool.
4. WHEN all Required_Tools are present at satisfying versions, THE Toolchain_Doctor SHALL exit with code 0.

### Requirement 3: Single Non-Interactive Build and Test Command

**User Story:** As a coding agent, I want one command that builds and tests everything and exits, so that I can verify a change end to end without starting watchers or servers.

#### Acceptance Criteria

1. THE Check_Command SHALL run these Check_Stages in order: Toolchain_Doctor, Wasm_Build, CLI_Harness build, Rust unit tests, Spec_Check, node tests, browser tests, Matrix_Sweep smoke, Validation_Suite.
2. THE Check_Command SHALL run every Check_Stage in single-execution mode, with no file watchers, no development servers, and no interactive prompts.
3. IF the Toolchain_Doctor Check_Stage fails, THEN THE Check_Command SHALL skip the remaining Check_Stages and exit with a non-zero code.
4. IF a Check_Stage other than the Toolchain_Doctor fails, THEN THE Check_Command SHALL continue running the remaining independent Check_Stages and exit with a non-zero code.
5. IF the Wasm_Build Check_Stage fails, THEN THE Check_Command SHALL mark the browser tests Check_Stage as skipped.
6. IF the CLI_Harness build Check_Stage fails, THEN THE Check_Command SHALL mark the Matrix_Sweep smoke Check_Stage and the Validation_Suite Check_Stage as skipped.
7. WHEN the Check_Command finishes, THE Check_Command SHALL write a Check_Report containing each Check_Stage name, status (passed, failed, or skipped), duration in seconds, and the last 50 lines of output for failed Check_Stages.
8. WHEN the Check_Command finishes, THE Check_Command SHALL print a summary table with one row per Check_Stage.
9. WHEN the Check_Command is invoked with a list of Check_Stage names, THE Check_Command SHALL run only the named Check_Stages and the Check_Stages they depend on.
10. WHERE the `--quick` option is given, THE Check_Command SHALL run the Validation_Suite with Gate_Tests only and skip Target_Tests.
11. THE Check_Command SHALL write the Check_Report to a gitignored path.

### Requirement 4: Continuous Integration Parity

**User Story:** As a maintainer, I want CI to run the same stages an agent runs locally, so that a change that passes locally also passes in CI.

#### Acceptance Criteria

1. WHEN a push or pull request targets `main`, THE CI workflow SHALL install the Required_Tools using the Toolchain_Bootstrap.
2. WHEN a push or pull request targets `main`, THE CI workflow SHALL run the Check_Command.
3. THE CI workflow SHALL locate node test files with the same discovery rule as `scripts/test.js`.
4. WHEN the CI workflow finishes, THE CI workflow SHALL upload the Check_Report as a build artifact.

### Requirement 5: Rust Unit and Property Tests for the Physics Kernel

**User Story:** As a physics developer, I want fast unit and property tests on the kernel's pure functions, so that force-field regressions are caught before the slower Validation_Suite runs.

#### Acceptance Criteria

1. THE Physics_Kernel SHALL include Rust tests runnable with `cargo test` from `wasm-kernel/` on the native target.
2. FOR ALL pair distances r with 0 < r < Pair_Cutoff and all element pairs in the pair table, the Conservative_Pair_Force SHALL match the negative central finite difference of the pair energy V(r), including the dBO_σ/dr contribution, within a relative tolerance of 1e-4 (model-based property).
3. FOR ALL pair distances r ≥ 0, the σ component of BO SHALL lie in [0, 1] and SHALL be non-increasing in r (invariant).
4. FOR ALL angle triplets with cos θ in [-0.9999, 0.9999], the angle forces on A, B, and C SHALL sum to zero within 1e-9 kJ/mol/pm (invariant).
5. FOR ALL atom configurations, the total force summed over all atoms, excluding thermostat and boundary forces, SHALL be zero within 1e-6 kJ/mol/pm per atom (momentum conservation invariant).
6. FOR ALL rigid rotations and translations of an atom configuration, the total potential energy SHALL be unchanged within a relative tolerance of 1e-9 (invariant).
7. THE Physics_Kernel SHALL provide the Conservative_Pair_Force as the `conservative-bo` Candidate_Variant preset and the Current_Pair_Force as the `baseline` fallback preset.
8. WHEN the Fidelity_Report for the `conservative-bo` preset shows a Realism_Gain and all Baseline_Tests pass with the `conservative-bo` preset, THE QAS repository SHALL make the Conservative_Pair_Force the default pair force.
9. IF the Fidelity_Report for the `conservative-bo` preset shows no Realism_Gain or any Baseline_Test fails with the `conservative-bo` preset, THEN THE Physics_Kernel SHALL keep the Current_Pair_Force as the default pair force.

### Requirement 6: Baseline Regression Protection

**User Story:** As a maintainer, I want the 11 existing tests to keep passing at their current thresholds, so that the buildout does not regress working physics.

#### Acceptance Criteria

1. THE Validation_Suite SHALL keep the Baseline_Tests as Gate_Tests with thresholds equal to or stricter than the thresholds at commit `40a8639`, except for a Threshold_Update approved under Requirement 19.
2. WHEN any change to the Physics_Kernel is complete, THE Validation_Suite SHALL report all Baseline_Tests as passing.
3. THE Scene_Catalog SHALL keep the `grid_fill` seeds for `knallgas` (11), `h2_f2` (11), and `methane_burn` (5).
4. WHEN a Validation_Suite test threshold is changed, THE Validation_Suite SHALL record the previous threshold and the new threshold in `UPGRADE_TODO.md` under the test's entry.

### Requirement 7: Validation Suite Structure and Output

**User Story:** As a coding agent, I want to run selected physics tests and read their results as data, so that I can iterate on one experiment without re-running the full suite.

#### Acceptance Criteria

1. THE Validation_Suite SHALL classify every test as either a Gate_Test or a Target_Test.
2. WHEN invoked with one or more test ids, THE Validation_Suite SHALL run only the named tests.
3. WHERE the `--json` option is given, THE Validation_Suite SHALL write each test's id, classification, pass status, metric values, and expected thresholds as JSON to standard output.
4. WHEN all Gate_Tests pass, THE Validation_Suite SHALL exit with code 0 regardless of Target_Test results.
5. IF any Gate_Test fails, THEN THE Validation_Suite SHALL exit with code 1.
6. IF the CLI_Harness exits with a non-zero code during a test, THEN THE Validation_Suite SHALL mark that test as failed and include the CLI_Harness standard-error output in the test detail.
7. WHEN the Validation_Suite starts, THE Validation_Suite SHALL build the CLI_Harness once before launching parallel test runs.

### Requirement 8: Catalog Parity Between Browser and CLI

**User Story:** As a maintainer, I want every browser experiment to have a matching Rust scene, so that the browser and CLI never drift apart.

#### Acceptance Criteria

1. THE QAS test suite SHALL include a test that fails when any Experiment_Catalog id has no matching Scene_Catalog id.
2. THE QAS test suite SHALL include a test that fails when any Scene_Catalog id has no matching Experiment_Catalog entry.
3. FOR ALL Scene_Catalog ids, loading the scene through the Wasm_Build and through the CLI_Harness with the same seed SHALL produce identical initial atom positions, velocities, and element assignments (model-based property).
4. FOR ALL Scene_Catalog ids, running the CLI_Harness twice with the same scene id, seed, and frame count SHALL produce identical output (determinism).
5. THE QAS test suite SHALL include a test that fails when an Experiment_Catalog entry with `trigger: true` has no `expected_products` list.

### Requirement 9: Reported-Bond Hysteresis and Transition Pairs (G2)

**User Story:** As a user, I want bonds to appear and disappear cleanly, with forming and breaking bonds shown as in-between states, so that the bond display matches the chemistry instead of flickering.

#### Acceptance Criteria

1. WHEN the BO of an unreported pair rises above the Bond_Reporter ON threshold, THE Bond_Reporter SHALL add the pair to the reported bond list and emit a bond-formed event.
2. WHEN the BO of a reported pair falls below the Bond_Reporter OFF threshold, THE Bond_Reporter SHALL remove the pair from the reported bond list and emit a bond-broken event.
3. WHILE the BO of a reported pair stays at or above the Bond_Reporter OFF threshold, THE Bond_Reporter SHALL keep the pair in the reported bond list.
4. THE Bond_Reporter SHALL use an ON threshold of 0.55 and an OFF threshold of 0.25 as defaults, per `docs/physics-engine.md` §Bond Order.
5. THE Physics_Kernel SHALL expose the list of Transition_Pairs with their BO values to the Wasm_Bridge and the CLI_Harness once per frame.
6. THE Bond_Reporter SHALL leave all force computations unchanged; the reported bond list SHALL be an output only.
7. FOR ALL BO time series, the sequence of bond events for a pair SHALL alternate strictly between formed and broken (invariant).
8. IF the default thresholds cause a Baseline_Test to fail, THEN THE Validation_Suite SHALL report the failing Baseline_Test, and the thresholds SHALL stay at the previous values until the Baseline_Tests pass.

### Requirement 10: Force-Field Corrections (G3, G4, G7, G8, G11)

**User Story:** As a physics developer, I want the remaining force-field gaps closed, so that forces are continuous and match the documented model.

#### Acceptance Criteria

1. THE Physics_Kernel SHALL compute the Morse pair force as the sum of a Pauli repulsion term that is independent of BO and a covalent attraction term scaled by BO (G3).
2. FOR ALL pairs and distances, the split Morse force SHALL equal the current combined Morse force within a relative tolerance of 1e-12 (model-based property, G3).
3. WHERE the `noble-wall` preset is selected, THE Physics_Kernel SHALL apply the Noble_Wall to every pair in which either atom has max valency 0.
4. THE Physics_Kernel SHALL weight the Lennard-Jones force for non-excluded pairs by (1 − BO), clamped to [0, 1], with no step change at any BO threshold (G4).
5. FOR ALL non-excluded pairs, the Lennard-Jones force SHALL be a continuous function of r over the Lennard-Jones cutoff range (invariant, G4).
6. WHILE an atom is overcoordinated and a bonded neighbour sits inside r0, THE Physics_Kernel SHALL apply an overcoordination force that pushes that pair apart (G7).
7. THE Physics_Kernel SHALL place the hard-core backstop threshold for bonded pairs inside the Morse inner wall at 0.5 × r0 of the pair (G8).
8. THE Physics_Kernel SHALL determine Coulomb 1-2 exclusion with the existing exclusion bitset in constant time per pair (G11).
9. FOR ALL atom configurations, the Coulomb forces computed with the exclusion bitset SHALL equal the Coulomb forces computed with the previous bond scan (model-based property, G11).
10. WHEN T6 and T14 pass with the `noble-wall` preset, all Baseline_Tests pass with the `noble-wall` preset, and the Fidelity_Report for the `noble-wall` preset shows a Realism_Gain, THE QAS repository SHALL make the Noble_Wall part of the default configuration.
11. IF T6 or T14 fails with the `noble-wall` preset, or the Fidelity_Report for the `noble-wall` preset shows no Realism_Gain, THEN THE Physics_Kernel SHALL keep a Morse force of zero for pairs in which either atom has max valency 0 in the default configuration.

### Requirement 11: Thermodynamic Observables

**User Story:** As a student, I want to see temperature, pressure, and energy as real numbers, so that changing conditions in the sandbox has a measurable meaning.

#### Acceptance Criteria

1. THE Physics_Kernel SHALL compute the Observables once per frame.
2. THE Physics_Kernel SHALL compute instantaneous temperature from kinetic energy using 3N − 3 degrees of freedom for N active atoms.
3. THE Physics_Kernel SHALL compute pressure from the virial theorem using the periodic domain volume.
4. THE CLI_Harness SHALL include temperature, pressure, kinetic energy, potential energy, and total energy as columns in its per-frame output.
5. THE Wasm_Bridge SHALL expose the Observables to the Sandbox_UI once per frame without allocating new buffers per frame.
6. WHILE the friction coefficient γ is 0 and no spark, drag, or energy injection is active, THE Physics_Kernel SHALL keep the total energy of the `water_cluster` scene within 2% of the initial total energy over 1000 frames (energy conservation, Target_Test T15).
7. WHILE the bath temperature is held at T_bath with γ greater than 0, THE Physics_Kernel SHALL report a mean instantaneous temperature over frames 200–600 within 15% of T_bath for the `water_cluster` scene (Target_Test T16).

### Requirement 12: Expanded Experiment Validation

**User Story:** As an educator, I want each classroom experiment to have a physics test, so that I can trust that the demonstration shows the correct outcome.

#### Acceptance Criteria

1. THE Scene_Catalog SHALL include an argon scene in which argon atoms are present alongside or instead of water.
2. WHEN the argon scene runs for 300 frames at 298 K, THE Validation_Suite SHALL verify that no reported bond involves an argon atom (T6 replacement, Gate_Test).
3. WHEN the argon scene runs at a bath temperature of 77 K, THE Validation_Suite SHALL verify that the mean Ar–Ar nearest-neighbour distance at the final frame is less than the mean Ar–Ar nearest-neighbour distance at frame 0 (E6, Target_Test T14).
4. WHEN the `peroxide_decomp` scene runs with a bath temperature of 450 K, THE Validation_Suite SHALL verify that at least one O–O bond breaks (E3, Target_Test T12).
5. WHEN the `nacl_water` scene runs for 500 frames at 298 K, THE Validation_Suite SHALL verify that the Na–Cl distance at the final frame exceeds the Na–Cl distance at frame 0 (E4, Target_Test T13).
6. WHEN the `methane_burn` scene runs with a spark, THE Validation_Suite SHALL report the count of C–O and O–H bonds formed, and verify that at least one C–O bond forms (Target_Test T17).
7. WHEN the `neutralization` scene runs, THE Validation_Suite SHALL verify that at least one H₂O molecule forms (Target_Test T18).
8. WHEN the `sodium_water` scene runs with a spark, THE Validation_Suite SHALL verify that at least one Na–O bond forms (Target_Test T19).
9. WHEN the `hf_water` scene runs for 500 frames at 298 K, THE Validation_Suite SHALL report the H–F and H–O bond counts and verify that every F atom stays bonded to at most one H atom (Target_Test T20).
10. WHEN the `knallgas` scene runs for 3000 frames with a spark, THE Validation_Suite SHALL report the O–H bond count against a target of 8 (E1 completion, Target_Test T21).
11. WHEN a Target_Test passes on 3 consecutive Check_Command runs, THE Validation_Suite SHALL list that Target_Test as a promotion candidate in its summary output.

### Requirement 13: New Experiments in the Browser

**User Story:** As a user, I want the new experiments available in the sandbox lab drawer, so that I can run the same scenarios the tests validate.

#### Acceptance Criteria

1. WHEN a scene is added to the Scene_Catalog, THE Experiment_Catalog SHALL include an entry with the same id, a name, an equation, a description, and tags.
2. THE Experiment_Catalog SHALL include an `expected_products` list for every experiment whose outcome is checked by a Validation_Suite test.
3. WHEN a user selects an experiment in the lab drawer, THE Sandbox_UI SHALL load the scene through the Wasm_Bridge using the Scene_Catalog id.
4. WHILE an experiment with `expected_products` is running, THE Experiment_HUD SHALL show the current count of each expected product and the highest verdict reached.

### Requirement 14: Interactive Physics Controls

**User Story:** As a student, I want to change temperature, friction, volume, and time flow while the simulation runs, so that I can explore how conditions drive reactions.

#### Acceptance Criteria

1. WHEN a user changes the bath temperature control, THE Sandbox_UI SHALL send the new bath temperature to the Physics_Kernel before the next frame.
2. WHEN a user changes the friction control, THE Sandbox_UI SHALL send the new γ value to the Physics_Kernel before the next frame and display the value in fs⁻¹.
3. WHEN a user changes the domain volume control, THE Physics_Kernel SHALL rescale the periodic domain and all atom positions by the same factor in each axis.
4. FOR ALL volume changes, rescaling the domain SHALL preserve the fractional coordinates of every atom within 1e-9 (invariant).
5. WHEN a user presses the step control while the simulation is paused, THE Sandbox_UI SHALL advance the simulation by exactly one frame.
6. WHILE the simulation is running, THE Sandbox_UI SHALL display temperature, pressure, and total energy from the Observables, updated at least 4 times per second.
7. WHILE the simulation is running, THE Sandbox_UI SHALL plot the last 300 frames of temperature and total energy.
8. WHEN a user drags an atom, THE Physics_Kernel SHALL apply the drag as a force within the force computation, and THE Sandbox_UI SHALL leave atom positions unchanged outside the Physics_Kernel.
9. WHEN a user resets an experiment, THE Physics_Kernel SHALL reload the scene from the Scene_Catalog with the original seed.

### Requirement 15: Molecule Orientation for Display (G6)

**User Story:** As a user, I want planar molecules like water to face the camera, so that a 2D projection shows their shape instead of a line.

#### Acceptance Criteria

1. WHERE Plane_Alignment is enabled, THE Physics_Kernel SHALL apply a torque to each bonded cluster of 3 or more atoms that rotates the cluster's principal-plane normal toward the z axis.
2. WHERE Plane_Alignment is enabled, THE Physics_Kernel SHALL scale the torque by the planarity factor η = 1 − 2λ_min/(λ₁ + λ₂) of the cluster's mass-weighted covariance.
3. FOR ALL bonded clusters, applying the Plane_Alignment force for one substep SHALL change each bond length and each bond angle by less than 1e-6 relative to the values without Plane_Alignment (invariant).
4. FOR ALL tetrahedral CH₄ geometries, the Plane_Alignment torque magnitude SHALL be less than 1% of the torque magnitude for a planar H₂O cluster with equal mass and extent.
5. THE Sandbox_UI SHALL provide a control that enables and disables Plane_Alignment.
6. THE CLI_Harness SHALL keep Plane_Alignment disabled unless an `--align` option is given, so that Baseline_Tests run without display aids.

### Requirement 16: Transition Bond Rendering and EHT Clusters (G9, G10)

**User Story:** As a user, I want to see bonds forming and breaking, so that I can watch a reaction happen.

#### Acceptance Criteria

1. WHILE a pair is a Transition_Pair, THE Renderer SHALL draw a dashed line between the two atoms with opacity equal to (BO − OFF) / (ON − OFF), clamped to [0, 1].
2. WHILE a pair is reported as bonded, THE Renderer SHALL draw a solid bond line.
3. WHEN the EHT_Solver builds clusters, THE EHT_Solver SHALL include Transition_Pairs as cluster edges so that reacting molecules share one Hamiltonian.
4. THE EHT_Solver SHALL compute bond indices with the Löwdin Wiberg bond index, so that every reported EHT bond index is greater than or equal to 0.

### Requirement 17: Performance Reporting

**User Story:** As a developer, I want to see how long a frame takes, so that physics additions do not make the sandbox unusable.

#### Acceptance Criteria

1. WHERE the `--bench` option is given, THE CLI_Harness SHALL report the mean and 95th-percentile wall-clock time per frame in milliseconds.
2. THE Validation_Suite SHALL include a Target_Test that runs the `water_cluster` scene with `--bench` and reports the mean time per frame against a target of 4 ms (Target_Test T22).
3. THE Physics_Kernel SHALL allocate no heap memory inside `step_frame` after the scene is loaded.

### Requirement 18: Project Conventions and Documentation

**User Story:** As a maintainer, I want the buildout to follow the project's existing rules and keep the docs current, so that the next session starts from accurate information.

#### Acceptance Criteria

1. THE QAS JavaScript source files added or changed by this feature SHALL pass the Spec_Check, including the 150-line file limit and `#` import aliases.
2. WHEN a gap from `docs/physics-gaps.md` is closed, THE QAS repository SHALL mark that gap as closed in `docs/physics-gaps.md` and add a row to the Completed Steps table in `UPGRADE_TODO.md`.
3. THE QAS repository SHALL update the G2 entries in `UPGRADE_TODO.md` and `docs/physics-gaps.md` to describe the Bond_Reporter thresholds instead of the removed Schmitt trigger.
4. THE QAS repository SHALL document the Toolchain_Bootstrap, Toolchain_Doctor, and Check_Command usage in `README.md`.
5. THE QAS repository SHALL update the Ground-Truth Test Suite table in `UPGRADE_TODO.md` with every Gate_Test and Target_Test id, its classification, and its latest metric.

### Requirement 19: Physical Realism as the Deciding Criterion for Protected Items

**User Story:** As a physics developer, I want protected parameters and models to change only when the change makes the simulation more realistic, so that the "What NOT to change" list protects realism instead of freezing past choices.

#### Acceptance Criteria

1. THE QAS repository SHALL contain a Reference_Dataset in which every entry records the quantity, the reference value, the unit, the uncertainty, and the cited source.
2. THE Reference_Dataset SHALL include at minimum the gas-phase H₂O O–H bond length, the H₂O H–O–H angle, the bond dissociation energy and harmonic vibrational frequency of every `BOND_TABLE` pair, the liquid-water O–O RDF first-peak position at 298 K, the liquid-water self-diffusion coefficient at 298 K, the Ar–Ar dimer equilibrium distance and well depth, and the Maxwell–Boltzmann speed distribution for each element at a given temperature.
3. WHEN a change to a Protected_Item is proposed, THE Validation_Suite SHALL generate a Fidelity_Report that compares the Baseline_Variant and the Candidate_Variant on every Realism_Metric that the Protected_Item affects.
4. WHEN a Fidelity_Report shows a Realism_Gain and all Baseline_Tests pass for the Candidate_Variant, THE QAS repository SHALL accept the Candidate_Variant as the new default.
5. IF a Fidelity_Report shows no Realism_Gain, THEN THE QAS repository SHALL keep the Baseline_Variant as the default.
6. THE Physics_Kernel SHALL keep each replaced Protected_Item value selectable as a named fallback configuration through a CLI_Harness option and a Wasm_Bridge setting.
7. IF a Candidate_Variant shows a Realism_Gain and a Baseline_Test fails, THEN THE Validation_Suite SHALL report the failing Baseline_Test, the old threshold, the measured value, and the Reference_Dataset entry that the old threshold contradicts.
8. WHILE a proposed Threshold_Update has no recorded maintainer approval in `UPGRADE_TODO.md`, THE Validation_Suite SHALL keep the previous threshold and THE QAS repository SHALL keep the Baseline_Variant as the default.
9. WHEN a Threshold_Update is approved, THE QAS repository SHALL record in `UPGRADE_TODO.md` the test id, the old threshold, the new threshold, the Reference_Dataset entry that justifies the update, and the approving maintainer.
10. WHERE the Protected_Item is the BAOAB integrator structure, THE Fidelity_Report SHALL include the per-element mean kinetic temperature against the bath temperature, the per-element speed distribution compared with the Maxwell–Boltzmann distribution by a two-sample Kolmogorov–Smirnov statistic, and the T15 total-energy drift.
11. THE Validation_Suite SHALL report, for each `grid_fill` scene, the Baseline_Test and Target_Test results for the fixed seed and for 5 additional seeds, so that outcomes that depend on one seed are visible. The runs for this seed sweep come from a Matrix_Sweep (Requirement 22.28).
12. WHEN a Protected_Item default is changed or confirmed by a Fidelity_Report, THE QAS repository SHALL update the "What NOT to change" list in `UPGRADE_TODO.md` with the item's disposition and a link to the Fidelity_Report.
13. FOR ALL Protected_Items, selecting the fallback configuration SHALL reproduce the Baseline_Variant Validation_Suite metrics exactly for the same scene, seed, and frame count (round-trip property).

### Requirement 20: LJ Mixing Rule and Non-Bonded Parameters (G1)

**User Story:** As a physics developer, I want the Lennard-Jones parameters and mixing rule chosen by agreement with reference data, so that intermolecular distances and van der Waals attraction are physically correct.

#### Acceptance Criteria

1. THE Physics_Kernel SHALL support two non-bonded parameter sets: the current `elements.js` `epsilon`/`sigma` values with Lorentz–Berthelot mixing (Baseline_Variant), and the UFF `uffX1`/`uffD1` values with geometric mixing `x_ij = √(x1_i·x1_j)`, `ε_ij = √(D1_i·D1_j)` (Candidate_Variant).
2. THE Wasm_Bridge SHALL send the non-bonded parameter set selected by the active configuration to the Physics_Kernel at scene load.
3. FOR ALL element pairs, the Candidate_Variant mixed distance and well depth SHALL equal the geometric means of the per-element UFF values within a relative tolerance of 1e-12 (model-based property).
4. WHEN the G1 Fidelity_Report is generated, THE Validation_Suite SHALL measure for both variants the Ar–Ar dimer equilibrium distance and well depth, the water O–O RDF first-peak position, the water self-diffusion coefficient, and the H₂O O–H bond length and H–O–H angle, against the Reference_Dataset.
5. WHEN the Candidate_Variant is evaluated, THE Physics_Kernel SHALL use the G8 backstop threshold of 0.5 × r0 for bonded pairs, so that the larger UFF distances do not trigger the backstop on bonded pairs.
6. IF the Candidate_Variant shows no Realism_Gain in the G1 Fidelity_Report, THEN THE Physics_Kernel SHALL keep the Baseline_Variant parameter set as the default.
7. WHEN the Candidate_Variant becomes the default, THE QAS repository SHALL mark G1 as closed in `docs/physics-gaps.md` and remove the "NOT a priority" note for G1 from `UPGRADE_TODO.md`.
8. WHILE either variant is active, THE Validation_Suite SHALL report T6 Ar inertness with no reported bond involving an argon atom.

### Requirement 21: Bond Table Fidelity Audit

**User Story:** As a physics developer, I want each `BOND_TABLE` entry checked against reference values, so that bond lengths, bond energies, and vibrational frequencies match experiment.

#### Acceptance Criteria

1. THE Validation_Suite SHALL compute for every `BOND_TABLE` pair the equilibrium distance r0, the dissociation energy De, and the harmonic frequency ω = α·√(2·De/μ) from the table parameters, where μ is the reduced mass.
2. THE Validation_Suite SHALL report the Realism_Metric error of r0, De, and ω for every `BOND_TABLE` pair against the Reference_Dataset.
3. WHEN the `water_cluster` scene runs for 500 frames at 298 K, THE Validation_Suite SHALL report the mean simulated O–H bond length and H–O–H angle against the Reference_Dataset (Target_Test T23).
4. IF a `BOND_TABLE` entry has a Realism_Metric error larger than the Reference_Dataset uncertainty plus 5%, THEN THE Validation_Suite SHALL list that entry as a correction candidate in the audit output.
5. WHEN a corrected `BOND_TABLE` entry is proposed, THE QAS repository SHALL apply the correction only under the Requirement 19 acceptance rule.

### Requirement 22: Matrix_Sweep

**User Story:** As a physics developer or coding agent, I want to run the Cartesian product of scenes, presets, seeds, and physical parameters in one parallel process, so that I can gather validation and realism data quickly and reproducibly.

#### Acceptance Criteria

1. WHERE one or more `--matrix <axis>=<values>` options are given, THE CLI_Harness SHALL run one Matrix_Cell for each element of the Cartesian product of the given Matrix_Axis value lists.
2. THE CLI_Harness SHALL accept these Matrix_Axis names and value types: `scene` (Scene_Catalog id), `preset` (KernelConfig_Preset name), `seed` (absolute integer, or `+k` as an offset from the scene's catalog seed), `bath` (K), `gamma` (fs⁻¹), `morse` (Morse scale factor), `spark` (spark frame number or `off`), `photon` (kJ/mol per target bond), and `frames` (frame count).
3. THE CLI_Harness SHALL accept a Matrix_Axis value list written as comma-separated values, as an inclusive integer range `a..b`, or as an inclusive seed-offset range `+a..+b`.
4. WHERE `--matrix-file <path>` is given, THE CLI_Harness SHALL read the Matrix_Spec from the JSON file and run the Matrix_Cells of each Matrix_Block in the order the Matrix_Blocks appear in the file.
5. WHEN a Matrix_Block gives no value list for `preset`, `seed`, `bath`, `gamma`, `morse`, or `spark`, THE CLI_Harness SHALL use the `baseline` preset, the scene's catalog seed, the scene's bath temperature, the scene's γ, the scene's Morse scale, and no spark respectively.
6. IF a Matrix_Spec contains an unknown axis name, a value that fails to parse, an unknown scene id or KernelConfig_Preset name, a repeated axis in one Matrix_Block, a Matrix_Block without a `scene` or `frames` axis, or a `photon` axis in a Matrix_Block whose `spark` list contains `off`, THEN THE CLI_Harness SHALL print the offending axis name and its valid values and exit with code 1 before running any Matrix_Cell.
7. IF a `--matrix` or `--matrix-file` option is combined with a Legacy_Sweeps option, THEN THE CLI_Harness SHALL print an error naming both options and exit with code 1 before running any simulation.
8. WHEN a Matrix_Sweep is requested, THE CLI_Harness SHALL print the Matrix_Cell count and the Cell_Cap to standard error before running any Matrix_Cell.
9. IF the Matrix_Cell count exceeds the Cell_Cap, THEN THE CLI_Harness SHALL exit with code 1 without running any Matrix_Cell.
10. THE CLI_Harness SHALL use a Cell_Cap of 512 when no `--max-cells <n>` option is given and a Cell_Cap of n when `--max-cells <n>` is given.
11. WHERE the `--dry-run` option is given, THE CLI_Harness SHALL print the Cell_Coordinates and effective axis values of every Matrix_Cell and exit with code 0 without running any Matrix_Cell.
12. THE CLI_Harness SHALL run all Matrix_Cells of one Matrix_Sweep on parallel worker threads within one process.
13. FOR ALL valid Matrix_Specs, the number of Matrix_Rows SHALL equal the sum over Matrix_Blocks of the product of the Matrix_Axis value-list lengths, and each combination of axis values in each Matrix_Block SHALL appear in exactly one Matrix_Row (invariant).
14. FOR ALL Matrix_Cells, the Deterministic_Columns of the Matrix_Row SHALL be byte-identical whether the Matrix_Sweep runs on 1 worker thread or on the default number of worker threads, and whether the Matrix_Cell runs alone or together with other Matrix_Cells (determinism).
15. THE CLI_Harness SHALL write Matrix_Rows in ascending lexicographic order of Cell_Coordinates.
16. FOR ALL single-cell Matrix_Specs, the captured standard output and the final state hash of the Matrix_Cell SHALL equal the standard output and the final state hash of a CLI_Harness single run with the equivalent options (model-based property).
17. THE CLI_Harness SHALL write in each Matrix_Row the Cell_Coordinates, the effective value of every Matrix_Axis, the final and mean KE ratio, the final and mean temperature, the mean pressure, the initial and final total energy, the maximum relative total-energy drift, the final reported-bond count by pair type, the bond-formed and bond-broken event counts by pair type, the final molecule formulas with counts, the mean and 95th-percentile frame time in milliseconds, the final state hash, the buffer overflow count, and a status of `ok` or `error`.
18. WHERE a Matrix_Block requests detail output, THE CLI_Harness SHALL add each requested item to the JSONL Matrix_Row: the captured standard output and standard error of the Matrix_Cell, the frame-0 and final atom positions with elements, or the final reported-bond list.
19. WHERE the `--matrix-out <prefix>` option is given, THE CLI_Harness SHALL write `<prefix>.csv` and `<prefix>.jsonl`, each with one Matrix_Row per Matrix_Cell.
20. WHEN a Matrix_Sweep runs without the `--matrix-out` option, THE CLI_Harness SHALL write the CSV Matrix_Rows to standard output.
21. FOR ALL Matrix_Rows, parsing the written CSV row and parsing the written JSONL row SHALL each give the Cell_Coordinates, axis values, and scalar metrics of the Matrix_Row that was written (round-trip property).
22. FOR ALL valid Matrix_Specs, printing the parsed Matrix_Spec as JSON and parsing that JSON SHALL give an equal Matrix_Spec (round-trip property).
23. IF a Matrix_Cell fails during its run, THEN THE CLI_Harness SHALL write that Matrix_Row with status `error` and the error message, finish the remaining Matrix_Cells, and exit with code 1.
24. WHERE the `--no-timing` option is given, THE CLI_Harness SHALL write the frame-time fields of every Matrix_Row as empty values.
25. FOR ALL Legacy_Sweeps options and legacy scene files listed in the golden manifest, the CLI_Harness output SHALL be byte-identical to the golden output recorded before the Matrix_Sweep was added (regression property).
26. WHEN `npm run sweep -- <args>` is run, THE Sweep_Runner SHALL build the CLI_Harness once, run one Matrix_Sweep with the given arguments, and write the Matrix_Rows to `.check/sweeps/<name>-<timestamp>.csv` and `.check/sweeps/<name>-<timestamp>.jsonl`, where `<name>` is the `--name` value, the matrix file name without extension, or `matrix`, and `<timestamp>` is the UTC start time as `YYYYMMDDTHHMMSSZ`.
27. WHEN the Sweep_Runner finishes, THE Sweep_Runner SHALL print the Matrix_Cell count and both output paths and exit with the CLI_Harness exit code.
28. WHEN the Validation_Suite runs the seed sweep of Requirement 19.11, THE Validation_Suite SHALL obtain all seed runs from one Matrix_Sweep.
29. WHEN the Validation_Suite runs one or more of the Target_Tests T12–T21 and T23, THE Validation_Suite SHALL obtain the simulation runs of those Target_Tests from one Matrix_Sweep per Validation_Suite invocation.
30. WHEN a Fidelity_Report is generated, THE Validation_Suite SHALL obtain the Baseline_Variant and Candidate_Variant runs from one Matrix_Sweep with a `preset` axis.
31. WHEN the Check_Command runs the Matrix_Sweep smoke Check_Stage, THE Check_Command SHALL run a Matrix_Sweep of 2 KernelConfig_Presets × 2 seeds at 40 frames once on 1 worker thread and once on the default number of worker threads.
32. IF the Matrix_Sweep smoke run writes a row count other than 4, repeats any Cell_Coordinates, or produces Deterministic_Columns that differ between the two thread counts, THEN THE Check_Command SHALL mark the Matrix_Sweep smoke Check_Stage as failed.
33. THE Check_Command SHALL limit the Matrix_Sweep smoke Check_Stage to at most 8 Matrix_Cells.
