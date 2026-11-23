# Implementation Plan: Physics Platform Buildout

## Overview

The work runs in this order:

1. Install the Rust toolchain through the bootstrap and build the single non-interactive Check_Command.
2. Confirm T1–T11 pass and record golden CLI outputs (single runs and Legacy_Sweeps) before any force change.
3. Add KernelConfig presets and the Matrix_Sweep, so every later multi-run measurement runs as one parallel process.
4. Restructure the Validation_Suite, split oversized files, then add the Bond_Reporter, pure pair functions, and Observables.
5. Close the physics gaps as presets, add Plane_Alignment, new scenes, and T6/T12–T23 (Target_Tests read Matrix_Rows).
6. Build the Reference_Dataset and Fidelity_Report tooling on the Matrix_Sweep, then decide defaults with it.
7. Add the sandbox UI, then CI, then docs.

Languages follow the design: Rust (`wasm-kernel/`, tests with `proptest`) and JavaScript ES modules (`scripts/`, `src/`, tests with `node --test` + `fast-check` and web-test-runner). Every JS file added or changed must pass `node scripts/spec.js all` (≤ 150 lines, `#` import aliases) (Req 18.1).

Golden outputs are compared against a frozen preset `legacy-40a8639`. That preset equals `baseline` until task 13.10 folds G4/G7/G8 into `baseline`, so Property 36 and Property 43 keep testing the pre-change behaviour after defaults move (Req 19.13, 22.25).

## Tasks

- [x] 1. Toolchain bootstrap and doctor
  - [x] 1.1 Add `wasm-kernel/rust-toolchain.toml`
    - Pin the current exact stable channel (resolves design Open Question 1), `targets = ["wasm32-unknown-unknown"]`, `profile = "minimal"`, components `rustfmt`, `clippy`
    - _Requirements: 1.1_

  - [x] 1.2 Implement `scripts/toolchain/tools.js`
    - Required_Tools table (node, rustup, rust toolchain, wasm32 target, wasm-pack, Playwright Chromium) with probe, version regex, minimum, install command, dependencies, per the design table
    - Pure functions `parseVersion`, `compareVersions`, `evaluateTool`, `planInstall` (dependency order, no steps for satisfied tools)
    - Probes also look in `$CARGO_HOME/bin` (default `~/.cargo/bin`); binaries are called by absolute path
    - Add `fast-check` to `devDependencies` in `package.json`
    - _Requirements: 1.2, 1.3, 1.7, 2.1_

  - [x] 1.3 Write property test for install planning in `scripts/toolchain/tools.plan.test.js`
    - **Property 1: Install plan covers exactly the unsatisfied tools and is idempotent**
    - **Validates: Requirements 1.2, 1.3, 1.7**

  - [x] 1.4 Write property test for version parsing in `scripts/toolchain/tools.version.test.js`
    - **Property 2: Version parsing round trip and ordering**
    - **Validates: Requirements 2.1**

  - [x] 1.5 Implement `scripts/toolchain/doctor.js` and the `toolchain:doctor` npm script
    - Probe only, never install or modify; one line per tool (presence, version, pinned status)
    - Exit 1 with each failing tool's install command; exit 0 when all satisfy
    - _Requirements: 2.1, 2.2, 2.3, 2.4_

  - [x] 1.6 Implement `scripts/toolchain/bootstrap.js`, `scripts/bootstrap.sh`, and the `toolchain:install` npm script
    - `bootstrap.sh` (POSIX sh) checks `node --version` ≥ 24 and exits 2 with the install command otherwise (D7), then runs `bootstrap.js`
    - `bootstrap.js` runs `planInstall` steps with `stdio: 'inherit'` and no prompts; runs `rustup toolchain install` and `rustup target add` with cwd `wasm-kernel/`; installs wasm-pack with `cargo install wasm-pack --locked`; installs Playwright Chromium (`--with-deps` when `--ci` is given)
    - On a failed step print tool name and command, exit 1; after installing rustup print `export PATH="$HOME/.cargo/bin:$PATH"`; finish with a re-probe and the name/version table
    - _Requirements: 1.2, 1.3, 1.4, 1.5, 1.6, 1.7_

  - [x] 1.7 Write unit tests for doctor and bootstrap in `scripts/toolchain/doctor.test.js` and `scripts/toolchain/bootstrap.test.js`
    - Final table formatting, mocked failing install step (exit code and message), rustup `PATH` message, doctor runs probes only, doctor exit codes, `rust-toolchain.toml` parses and names the wasm32 target
    - _Requirements: 1.1, 1.4, 1.5, 1.6, 2.2, 2.3, 2.4_

  - [x] 1.8 Install and verify the toolchain on this machine
    - Run `sh scripts/bootstrap.sh`, then `npm run toolchain:doctor`; it must exit 0 with rustup, pinned toolchain, wasm32 target, wasm-pack, and Playwright Chromium present
    - Run the bootstrap a second time and confirm it installs nothing; fix the scripts if either run fails
    - _Requirements: 1.2, 1.3, 1.4, 1.7, 2.4_

- [x] 2. Single non-interactive Check_Command
  - [x] 2.1 Move `findTests` into `scripts/lib/findTests.js`
    - `scripts/test.js` imports it; behaviour unchanged
    - _Requirements: 4.3_

  - [x] 2.2 Implement `scripts/check/plan.js`
    - Pure `selectStages(requested, stages)` (dependency closure in STAGES order; empty selects all) and `nextStatus(stage, results)` (skipped if any dependency failed or skipped)
    - _Requirements: 3.3, 3.4, 3.5, 3.6, 3.9_

  - [x] 2.3 Write property test for stage selection in `scripts/check/plan.select.test.js`
    - **Property 3: Stage selection is the minimal dependency closure**
    - **Validates: Requirements 3.9**

  - [x] 2.4 Write property test for skip propagation in `scripts/check/plan.skip.test.js`
    - **Property 4: Skip propagation and exit code**
    - **Validates: Requirements 3.3, 3.4, 3.5, 3.6**

  - [x] 2.5 Implement `scripts/check/report.js`
    - Write `.check/report.json` per the Check_Report data model (name, status, durationS, 50-line `tail` for failed stages, `skippedBecause`); print the summary table
    - Add `.check/` to `.gitignore`
    - _Requirements: 3.7, 3.8, 3.11_

  - [x] 2.6 Write property test for the Check_Report in `scripts/check/report.test.js`
    - **Property 5: Check_Report round trip with bounded tail**
    - **Validates: Requirements 3.7**

  - [x] 2.7 Implement `scripts/check/run.js`, `scripts/check.js`, and the `check` npm script
    - STAGES list in Req 3.1 order as in the design; spawn with `shell: false`, `stdin: 'ignore'`, `CI=1`, `FORCE_COLOR=0`; tee output and keep a 50-line ring buffer per stage; per-stage timeout 20 minutes (`--timeout` overrides)
    - Accept stage names and `--quick`; unknown stage names exit 1 with the valid list
    - The `sweep` stage is added by task 5.14; until task 7.5 adds the flags, the `validate` stage calls `scripts/validate.js` with no extra arguments
    - _Requirements: 3.1, 3.2, 3.4, 3.9, 3.10_

  - [x] 2.8 Write unit tests for the Check_Command in `scripts/check/check.test.js`
    - Stage order, no `--watch`/server flags in any stage command, unknown stage name, exit code with a mocked failing stage
    - _Requirements: 3.1, 3.2, 3.4_

- [x] 3. Checkpoint - Toolchain and Check_Command
  - Run `npm run check`; all stages must pass, including T1–T11 in the existing `scripts/validate.js`. Ensure all tests pass, ask the user if questions arise.

- [x] 4. Baseline confirmation and golden capture (before any force change)
  - [x] 4.1 Switch layout and RNG math to the `libm` crate
    - Add `libm` to `[dependencies]` and `proptest` to `[dev-dependencies]` in `wasm-kernel/Cargo.toml`
    - `layout.rs` and `types.rs::normal` call `libm::{log, cos, sqrt, exp}` on both targets
    - Compare CLI output for `knallgas` before and after the switch and note any last-bit differences in the commit message
    - _Requirements: 5.1, 8.3_

  - [x] 4.2 Split CLI argument and output handling and add `--seed`, `--dump-init`, `--list-scenes`
    - Create `src/bin/qas_sim/args.rs` and `output.rs`; move existing flag parsing and printing there without changing existing output; leave the Legacy_Sweeps functions (`par_sweep`, `run_sweep*`, `sweep_*_row`) in `qas_sim.rs`
    - `--seed <u64>` overrides the layout seed (add a seed parameter to scene loading in `scenes.rs`); `--dump-init` prints frame-0 positions, velocities, elements as full-precision JSON; `--list-scenes` prints Scene_Catalog ids as JSON
    - _Requirements: 8.1, 8.2, 8.3, 19.11_

  - [x] 4.3 Confirm T1–T11 and capture golden outputs, including the Legacy_Sweeps
    - Run `node scripts/validate.js` and confirm all 11 tests pass
    - Add fixture scenes `wasm-kernel/tests/fixtures/legacy_knallgas.json` and `legacy_water.json` in the `LegacyScene` schema (the repository has no legacy scene file)
    - Write `scripts/capture-golden.js`: for a fixed list of `grid_fill` and explicit scenes × seeds × frame counts ≤ 300, run `qas_sim` and write the per-frame rows and final atoms to `wasm-kernel/tests/golden/` with a `manifest.json`; also record `--sweep` on `legacy_water.json` and `--sweep-spark`, `--sweep-morse`, `--sweep-photon` on `legacy_knallgas.json`, each at 200 frames
    - Run it once and keep the generated files
    - _Requirements: 6.2, 19.13, 22.25_

  - [x] 4.4 Write the golden reproduction test in `wasm-kernel/tests/determinism.rs`
    - For each manifest entry, run the built binary and assert byte-identical output; single-run and Legacy_Sweeps entries are separate test cases
    - Tags: `// Feature: physics-platform-buildout, Property 36: Fallback configuration reproduces baseline output` and `// Feature: physics-platform-buildout, Property 43: Legacy_Sweeps output is unchanged`
    - This test is not optional: it is the regression net for every later force change and for the Matrix_Sweep refactor of `main`
    - **Property 36: Fallback configuration reproduces baseline output**
    - **Property 43: Legacy_Sweeps output is unchanged**
    - **Validates: Requirements 19.13, 22.25**

  - [x] 4.5 Write property test for CLI determinism in `wasm-kernel/tests/determinism_repeat.rs`
    - Two runs with the same scene id, seed, and frame count produce byte-identical output
    - **Property 27: Same scene and seed give identical states across targets and runs (CLI half)**
    - **Validates: Requirements 8.4**

- [x] 5. KernelConfig presets and Matrix_Sweep
  - [x] 5.1 Implement `physics/config.rs`
    - `KernelConfig`, `NbSet`, `Backstop`, `PRESETS`, `find_config` per the design, plus `lj_smooth` and `overcoord_inner` flags for G4/G7; presets `baseline` and `legacy-40a8639` (identical for now, `report_on/off` 0.40/0.10)
    - `State` holds the active config; add the `wasm_set_config(name)` export in `lib.rs` and `--config <name>` in `args.rs`; unknown names are rejected with the valid list
    - The Legacy_Sweeps row functions apply the active config to each row's `State` without changing their output format
    - Update `wasm-kernel/tests/determinism.rs` to run every manifest entry (single runs and Legacy_Sweeps) with `--config legacy-40a8639`
    - _Requirements: 19.6, 19.13, 22.25_

  - [x] 5.2 Extract the single run into `src/bin/qas_sim/single.rs`
    - `RunParams` and `run_single(params, out: &mut dyn Write, err: &mut dyn Write, probe: &mut CellProbe)` per the design; `main` parses flags into `RunParams` and calls it with stdout/stderr
    - Add `--morse <f>`, `--spark-at <frame>`, `--photon <kJ/mol>`, `--state-hash` (FNV-1a 64 over final positions, velocities, element ids), and `--no-timing`
    - `CellProbe` records per-frame KE ratio, frame times, and bond events by pair type without changing printed output; the golden test (task 4.4) must still pass
    - _Requirements: 22.5, 22.16, 22.24_

  - [x] 5.3 Implement `src/bin/qas_sim/matrix/spec.rs`
    - `Axis` enum in canonical order (scene, preset, seed, bath, gamma, morse, spark, photon, frames), `AxisValues`, `MatrixBlock { id, axes, output, detail, obs_window }`, `MatrixSpec { name, blocks }`
    - `parse_axis_arg` (comma lists, `a..b`, `+a..+b`, `off`), `MatrixSpec::from_json` / `to_json` (shortest round-trip float format), `validate` with the Req 22.6 error list and messages naming the axis and valid values, `expand` to cells with Cell_Coordinates, defaults per Req 22.5
    - Pure module with no `State` access; expose it to `wasm-kernel/tests/` through a small lib target or `#[path]` include
    - _Requirements: 22.1, 22.2, 22.3, 22.4, 22.5, 22.6, 22.13_

  - [x] 5.4 Write property test for matrix expansion in `wasm-kernel/tests/matrix_expand.rs`
    - **Property 40: Matrix expansion covers every combination exactly once**
    - **Validates: Requirements 22.1, 22.9, 22.10, 22.13, 22.15**

  - [x] 5.5 Write property test for the Matrix_Spec in `wasm-kernel/tests/matrix_spec.rs`
    - **Property 45: Matrix_Spec round trip and validation**
    - **Validates: Requirements 22.2, 22.3, 22.4, 22.6, 22.22**

  - [x] 5.6 Implement `src/bin/qas_sim/molecules.rs` and `src/bin/qas_sim/matrix/row.rs`
    - `formulas(st)`: connected components of the reported-bond graph as Hill-order formulas with counts, using the `moleculeDetector.js` graph rule
    - `Row` with every Req 22.17 field; `Row::from_probe`; pair-type keys as `"A-B"` with elements in alphabetical order; `t_*`, `p_*`, `etot_*` written empty until task 11.5
    - `write_csv_header` (coordinates, effective axis values, scalar metrics, sorted union of `bonds.*`/`formed.*`/`broken.*` columns, `products`), `row_to_csv`, `row_to_jsonl` with optional `detail` items (`output`, `atoms`, `bond_list`)
    - _Requirements: 22.17, 22.18, 22.19, 22.21_

  - [x] 5.7 Write property test for Matrix_Row serialization in `wasm-kernel/tests/matrix_row.rs`
    - **Property 44: Matrix_Row CSV and JSONL round trip**
    - **Validates: Requirements 22.17, 22.19, 22.21**

  - [x] 5.8 Implement `src/bin/qas_sim/matrix/run.rs` and wire the matrix options into `main`
    - Options `--matrix`, `--matrix-file`, `--matrix-out <prefix>`, `--max-cells <n>` (default 512), `--dry-run`, `--no-timing`, `--threads <n>`, `--detail <list>`; command-line output flags apply to the `cli` block
    - Reject matrix options combined with a Legacy_Sweeps option; print `matrix cells=<n> cap=<cap> blocks=<k> threads=<t>` to stderr before running; exit 1 above the cap with no output files
    - Rayon pool; each cell builds a fresh `State`, applies preset, seed, and parameters, calls `run_single` with `Vec<u8>` sinks inside `catch_unwind`; error rows get `status: error`; sort rows by integer Cell_Coordinates; write CSV and JSONL to `<prefix>.*`, or CSV to stdout without `--matrix-out`; exit 1 if any row has status `error`
    - _Requirements: 22.1, 22.4, 22.7, 22.8, 22.9, 22.10, 22.11, 22.12, 22.15, 22.19, 22.20, 22.23, 22.24_

  - [x] 5.9 Write the determinism property test in `wasm-kernel/tests/matrix_determinism.rs`
    - Generate small Matrix_Specs (≤ 8 cells, ≤ 60 frames, catalog scenes, presets `baseline` and `legacy-40a8639`, random seeds and parameters); run the release binary with `--no-timing` under `RAYON_NUM_THREADS=1` and the default, and run each cell alone as a one-cell sub-matrix; compare Deterministic_Columns byte for byte
    - `ProptestConfig { cases: 32, .. }`; tag `// Feature: physics-platform-buildout, Property 41: Per-cell results do not depend on thread count or neighbouring cells`
    - This test is not optional: Target_Tests, the seed sweep, and Fidelity_Reports rely on it
    - **Property 41: Per-cell results do not depend on thread count or neighbouring cells**
    - **Validates: Requirements 22.12, 22.14**

  - [x] 5.10 Write property test for single-cell equivalence in `wasm-kernel/tests/matrix_single.rs`
    - Compare the one-cell `output` detail and `state_hash` with the single run using `--config`, `--seed`, `--bath`, `--gamma`, `--morse`, `--spark-at`, `--photon`, `--no-timing`, `--state-hash`
    - **Property 42: A single-cell matrix equals the equivalent single run**
    - **Validates: Requirements 22.5, 22.16**

  - [x] 5.11 Write unit tests for the matrix CLI in `wasm-kernel/tests/matrix_cli.rs`
    - Count and cap printed before any cell, cap refusal leaves no files, `--dry-run` exits 0, Legacy_Sweeps conflict exits 1, invalid specs name the axis, detail items only when requested, CSV on stdout without `--matrix-out`, forced cell error gives an `error` row and exit 1, `--no-timing` blanks frame times
    - _Requirements: 22.6, 22.7, 22.8, 22.9, 22.11, 22.18, 22.20, 22.23, 22.24_

  - [x] 5.12 Implement `scripts/lib/cli.js`, `scripts/sweep/run.js`, `scripts/sweep/parse.js`, `scripts/sweep.js`, and the `sweep` npm script
    - `cli.js`: memoised `buildCli()` (`cargo build --release --features cli --bin qas_sim`) and `runSim(args, {env})`
    - `run.js`: `runMatrix(spec, {name, maxCells, threads, noTiming})` writes `.check/sweeps/<name>-<ts>.matrix.json`, runs `qas_sim --matrix-file … --matrix-out .check/sweeps/<name>-<ts>`, returns parsed rows, paths, and exit code
    - `parse.js`: `parseJsonl`, `parseCsv`, `outputPaths(name, date)` with UTC `YYYYMMDDTHHMMSSZ`
    - `sweep.js`: `npm run sweep -- [--name n] [--matrix-file f] [--matrix a=v ...] [qas_sim flags]`; builds once, creates `.check/sweeps/`, prints the cell count and both paths, exits with the CLI exit code
    - _Requirements: 22.26, 22.27_

  - [x] 5.13 Write unit tests for the Sweep_Runner in `scripts/sweep/sweep.test.js`
    - Output paths and timestamp format, `--name` and matrix-file-name defaults, single build per process, exit-code passthrough, parse of a fixture CSV/JSONL pair
    - _Requirements: 22.26, 22.27_

  - [x] 5.14 Implement `scripts/sweep/smoke.js` and add the `sweep` Check_Stage
    - Smoke matrix `scene=knallgas preset=baseline,legacy-40a8639 seed=+0,+1 frames=40 --no-timing` (4 cells) run with `RAYON_NUM_THREADS=1` and with the default; fail on row count ≠ 4, repeated Cell_Coordinates, or differing files; also assert `--max-cells 3` exits 1 with no output file
    - Add `{ name: 'sweep', deps: ['cli'] }` to STAGES in `scripts/check.js` between `browser` and `validate`; update the stage-order expectations in `scripts/check/check.test.js` if task 2.8 created it
    - _Requirements: 3.1, 3.6, 22.31, 22.32, 22.33_

- [x] 6. Checkpoint - Baseline locked and Matrix_Sweep verified
  - Run `npm run check`; T1–T11, the golden test (single runs and Legacy_Sweeps), the Matrix_Sweep determinism test, and the `sweep` stage pass. Ensure all tests pass, ask the user if questions arise.

- [x] 7. Validation_Suite restructure
  - [x] 7.1 Implement `scripts/validate/harness.js` and `scripts/validate/parse.js`
    - `harness.js` re-exports `buildCli()` and `runSim(args)` from `scripts/lib/cli.js`; a non-zero code yields a failed result with stderr in `detail`
    - Move `parseTSV`, `parseAtoms`, `parseBondSummary` into `parse.js`; add `parseTransitions`
    - _Requirements: 7.6, 7.7_

  - [x] 7.2 Implement `scripts/validate/registry.js` and `scripts/validate/thresholds.js`
    - `test({id, kind, run})`; CLI parsing for ids, `--json`, `--json-out`, `--gates-only`, `--config`, `--seeds`; unknown ids exit 1 with the valid list; exit 1 only if a Gate_Test fails
    - Threshold records with frozen `baseline40a8639` and `direction`; a check that rejects a looser value unless `UPGRADE_TODO.md` has a matching row in an "Approved Threshold Updates" table
    - _Requirements: 6.1, 7.1, 7.2, 7.3, 7.4, 7.5, 19.8_

  - [x] 7.3 Write property test for the exit code and JSON output in `scripts/validate/registry.test.js`
    - **Property 6: Validation exit code depends on Gate_Tests only**
    - **Validates: Requirements 7.3, 7.4, 7.5**

  - [x] 7.4 Write property test for threshold strictness in `scripts/validate/thresholds.test.js`
    - **Property 7: Threshold strictness rule**
    - **Validates: Requirements 6.1, 19.8**

  - [x] 7.5 Port T1–T11 into `scripts/validate/tests/baseline.js` and reduce `scripts/validate.js` to an entry point
    - Same logic and thresholds as commit `40a8639`; all tests are Gate_Tests; T6 keeps its current check until task 16.3 replaces it
    - Split each test into `args` and a pure `check(stdout, stderr)` so the seed sweep and Fidelity_Report can apply it to Matrix_Row `output` details
    - `validate.js` builds once, then auto-discovers modules in `scripts/validate/tests/` and runs them in parallel
    - Update the `validate` stage in `scripts/check.js` to pass `--json-out .check/validate.json` and `--gates-only` under `--quick`
    - _Requirements: 3.10, 6.1, 6.2, 7.1, 7.2, 7.7_

  - [x] 7.6 Implement `scripts/validate/promotion.js` and run history
    - `scripts/check/report.js` appends `{runId, targetResults}` to `.check/history.json`
    - `promotion.js` lists Target_Tests that passed in the 3 most recent runs; `registry.js` prints them and adds `promotionCandidates` to the JSON output
    - _Requirements: 12.11_

  - [x] 7.7 Write property test for promotion in `scripts/validate/promotion.test.js`
    - **Property 8: Target_Test promotion rule**
    - **Validates: Requirements 12.11**

  - [x] 7.8 Implement parity Gate_Tests in `scripts/validate/tests/parity.js` and the catalog test
    - P1/P2 compare `qas_sim --list-scenes` with `experimentCatalog.js` ids in both directions
    - P3 loads the Wasm_Build in node and compares frame-0 positions, velocities, and elements with `--dump-init` bitwise for every scene; fails with "run `npm run build:wasm` first" if the package is missing
    - `src/data/experimentCatalog.test.js` fails when a `trigger: true` entry has no `expected_products`
    - **Property 27: Same scene and seed give identical states across targets and runs (wasm half)**
    - _Requirements: 8.1, 8.2, 8.3, 8.5_

  - [x] 7.9 Write unit tests for the harness in `scripts/validate/harness.test.js`
    - Non-zero exit with stderr in detail, single build per run, named-test selection
    - _Requirements: 7.2, 7.6, 7.7_

  - [x] 7.10 Add Matrix_Sweep-backed tests to the registry
    - New `scripts/validate/matrixTests.js` with `block(id, axes, {output, detail, obs_window})` and row selection by block id
    - `registry.js` accepts `test({id, kind, matrix, check(rows)})`, collects the blocks of all selected tests, runs them through `runMatrix` once per invocation (passing `--config` as the default preset), and gives each test its own rows; an `error` row fails the test with the message in `detail`
    - Extend `registry.test.js` with a stubbed `runSim` that counts spawns: one Matrix_Sweep for any number of matrix-backed tests
    - _Requirements: 7.6, 22.29_

- [x] 8. Checkpoint - Validation_Suite restructured
  - Run `npm run check`; T1–T11, P1–P3, the golden test, and the `sweep` stage pass. Ensure all tests pass, ask the user if questions arise.

- [x] 9. Split oversized JS files before editing them
  - [x] 9.1 Split `src/sim/wasmBridge.js`
    - Extract `wasmBridgeScene.js`, `wasmBridgeAtoms.js`, `wasmBridgeControls.js`, `wasmBridgeViews.js`; `wasmBridge.js` re-exports them so importers are unchanged; no behaviour change; each file ≤ 150 lines
    - _Requirements: 18.1_

  - [x] 9.2 Split `src/sim/renderer.js` below 150 lines
    - Extract draw helpers into `renderer*.js` modules; no behaviour change
    - _Requirements: 18.1_

  - [x] 9.3 Split `src/pages/sandbox/sandboxEventsField.js` below 150 lines
    - Extract event handler groups into sibling modules; no behaviour change
    - _Requirements: 18.1_

- [x] 10. Bond_Reporter
  - [x] 10.1 Implement the Bond_Reporter in `physics/report.rs`
    - Move `compute_bond_list` out of `bonds.rs`; read `cfg.report_on/off`; reported-flag bitset; pure `report_step(prev, bo, on, off)`; Transition_Pair buffer (`MAX_TRANSITIONS = 512`, stride 3)
    - Route `apply_plasma_break` in `integrator.rs` through `report::force_break` so BROKEN is emitted only for a reported pair
    - Export `transitions_ptr`, `transitions_len`; add CLI `--trans` and `--events` stderr lines in `output.rs`; Matrix_Row `formed`/`broken` counts come from the same events
    - Reporter writes only bonds, events, transitions; force code never reads them
    - _Requirements: 9.1, 9.2, 9.3, 9.5, 9.6, 9.7_

  - [x] 10.2 Write property test for hysteresis in `wasm-kernel/tests/reporter_hysteresis.rs`
    - **Property 18: Bond_Reporter matches the hysteresis model and events alternate**
    - **Validates: Requirements 9.1, 9.2, 9.3, 9.7**

  - [x] 10.3 Write property test for the transition list in `wasm-kernel/tests/reporter_transitions.rs`
    - **Property 19: Transition list is exact**
    - **Validates: Requirements 9.5**

  - [x] 10.4 Write property test for force independence in `wasm-kernel/tests/reporter_forces.rs`
    - **Property 20: Reporter thresholds do not change forces**
    - **Validates: Requirements 9.6**

  - [x] 10.5 Trial the 0.55/0.25 reporter thresholds
    - Add preset `report-055-025`; run the Baseline_Tests with `--config report-055-025`, and gather per-seed bond counts for both presets with `npm run sweep -- --matrix preset=baseline,report-055-025 --matrix seed=+0..+5 ...`
    - If all Baseline_Tests pass, set `baseline.report_on/off` to 0.55/0.25; otherwise keep 0.40/0.10 and record the failing tests under the G2 entry in `UPGRADE_TODO.md`
    - _Requirements: 9.4, 9.8_

- [x] 11. Pure pair functions, scratch buffers, and Observables
  - [x] 11.1 Implement `physics/pair.rs` and refactor `forces.rs` to call it
    - `morse_split`, `morse_energy`, `lj_mix` (LegacyLB only for now), `lj_force`, `lj_energy`, `coulomb_force`, `coulomb_energy`, `angle_forces`; `F_MAX` clamp stays at the call site
    - Coulomb keeps `excl_test`; the golden test must still pass
    - _Requirements: 10.1, 10.2, 10.8_

  - [x] 11.2 Write property test for σ bond order in `wasm-kernel/tests/bond_order.rs`
    - **Property 10: σ bond order is bounded and non-increasing**
    - **Validates: Requirements 5.3**

  - [x] 11.3 Write property test for angle forces in `wasm-kernel/tests/pair_angle.rs`
    - **Property 11: Angle forces sum to zero**
    - **Validates: Requirements 5.4**

  - [x] 11.4 Add preallocated `Scratch` buffers to `State`
    - `pair_list` (capacity N_max·(N_max−1)/2), `bo_sum`, exclusion words, union-find and cluster buffers allocated in `State::new`; `cell_pair_list` fills `scratch.pair_list` instead of returning a `Vec`
    - _Requirements: 17.3_

  - [x] 11.5 Implement `physics/observables.rs` and fill the Matrix_Row thermodynamic fields
    - Virial accumulation in the pair loop and three-body terms; PE accumulated on the last substep only; T with 3N − 3 DOF (0 when N ≤ 1); P = (2·KE + W)/(3V) × 1.66054e10 bar, NaN when `depth_pm == 0`
    - `st.obs` layout per the design plus an overflow counter set when `MAX_EVENTS`, `MAX_TRANSITIONS`, or `pair_list` capacity is hit; export `obs_ptr`
    - CLI `--obs` appends `T_K P_bar ke_kj pe_kj etot_kj n_trans` columns without changing existing columns; add `--gamma <f>`
    - `CellProbe` reads `st.obs` each frame, so Matrix_Rows fill `t_final_k`, `t_mean_k` (over `obs_window`), `p_mean_bar`, `etot0_kj`, `etot_final_kj`, `etot_drift_max`, and `overflow`; the CSV header is unchanged
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 22.17_

  - [x] 11.6 Write property test for temperature in `wasm-kernel/tests/obs_temperature.rs`
    - **Property 21: Temperature from kinetic energy**
    - **Validates: Requirements 11.2**

  - [x] 11.7 Write property test for pressure in `wasm-kernel/tests/obs_pressure.rs`
    - **Property 22: Virial pressure matches an independent reference**
    - **Validates: Requirements 11.3**

  - [x] 11.8 Write property test for momentum conservation in `wasm-kernel/tests/momentum.rs`
    - **Property 12: Total internal force is zero**
    - **Validates: Requirements 5.5**

  - [x] 11.9 Write property test for rigid-motion invariance in `wasm-kernel/tests/rigid_motion.rs`
    - **Property 13: Potential energy is invariant under rigid motion**
    - **Validates: Requirements 5.6**

  - [x] 11.10 Write property test for Coulomb exclusion in `wasm-kernel/tests/coulomb_exclusion.rs`
    - **Property 17: Coulomb with the exclusion bitset equals the bond-scan reference**
    - **Validates: Requirements 10.9**

  - [x] 11.11 Write the allocation test in `wasm-kernel/tests/alloc.rs`
    - Counting `#[global_allocator]`; load each scene, then assert zero allocations across 50 `step_frame` calls
    - _Requirements: 17.3_

- [x] 12. Checkpoint - Kernel refactors exact
  - Run `npm run check`; Baseline_Tests, the golden test, and the `sweep` stage pass. Ensure all tests pass, ask the user if questions arise.

- [x] 13. Physics gap fixes as presets
  - [x] 13.1 G4: smooth LJ weighting
    - `pair::lj_weight(bo, excluded) = clamp(1 − bo, 0, 1)`; `forces.rs` uses it when `cfg.lj_smooth`; add preset `lj-smooth`
    - _Requirements: 10.4, 10.5_

  - [x] 13.2 Write property test for LJ smoothness in `wasm-kernel/tests/pair_lj.rs`
    - **Property 15: LJ weighting is smooth in BO and the LJ force is continuous in r**
    - **Validates: Requirements 10.4, 10.5**

  - [x] 13.3 G7: overcoordination restoring force inside r0
    - Remove the `r <= r0` guard; add `f_over = k_over_in·Δ_i·(r0 − r)/r0` for r < r0 while Δ_i > 0 (D4), gated by `cfg.overcoord_inner`; add preset `overcoord-inner`
    - _Requirements: 10.6_

  - [x] 13.4 Write property test for overcoordination in `wasm-kernel/tests/pair_overcoord.rs`
    - **Property 16: Overcoordination pushes compressed bonded pairs apart**
    - **Validates: Requirements 10.6**

  - [x] 13.5 G8: backstop at 0.5·r0
    - `integrator.rs` uses `r_min = 0.5·r0_ij` for pairs with a pair-table entry under `Backstop::R0Half`, the old `0.325·(σ_i + σ_j)` rule under `SigmaFrac0325`; add preset `backstop-r0half`
    - _Requirements: 10.7, 20.5_

  - [x] 13.6 D3: Conservative_Pair_Force
    - `pair::morse_force_conservative` as −dV/dr including dBO_σ/dr; `forces.rs` selects it when `cfg.conservative_bo`; add preset `conservative-bo`
    - _Requirements: 5.2, 5.7_

  - [x] 13.7 Write property test for the conservative force in `wasm-kernel/tests/pair_gradient.rs`
    - **Property 9: Conservative pair force is the negative gradient of the pair energy**
    - **Validates: Requirements 5.2**

  - [x] 13.8 D3a: Noble_Wall
    - For pairs with a max-valency-0 atom, apply the `morse_split` Pauli term with covalent 0 when `cfg.noble_wall`, zero Morse force otherwise; add preset `noble-wall`
    - _Requirements: 10.3, 10.11_

  - [x] 13.9 Write property test for the Morse split in `wasm-kernel/tests/pair_morse_split.rs`
    - **Property 14: Morse split equals the combined force, and the Noble_Wall is preset-gated**
    - **Validates: Requirements 10.1, 10.2, 10.3, 10.11**

  - [x] 13.10 Fold passing non-protected fixes into `baseline` and update gap docs
    - Run the Baseline_Tests for `lj-smooth`, `overcoord-inner`, and `backstop-r0half` as one Matrix_Sweep with `preset=lj-smooth,overcoord-inner,backstop-r0half` and `detail: ["output"]`, applying each test's `check` to its rows; set the matching `baseline` fields only for presets whose Baseline_Tests all pass; `legacy-40a8639` stays unchanged
    - Mark G3, G11, and each folded gap closed in `docs/physics-gaps.md` and add Completed Steps rows in `UPGRADE_TODO.md`
    - _Requirements: 6.2, 18.2, 22.30_

- [x] 14. Checkpoint - Gap fixes
  - Run `npm run check`; Baseline_Tests, the golden test (against `legacy-40a8639`), and the `sweep` stage pass. Ensure all tests pass, ask the user if questions arise.

- [x] 15. Plane_Alignment, volume rescale, and bench
  - [x] 15.1 Implement `physics/align.rs`
    - Union-find clusters of the reported-bond graph; mass-weighted covariance; 8-sweep 3×3 Jacobi; η and θ = min(k_align·η·|n × ẑ|·DT, θ_max); Rodrigues rotation of positions and velocities about the centre of mass; no allocation
    - Call it after the substeps when `cfg.align`; add `wasm_set_align` export and CLI `--align` (off by default in the CLI and in Matrix_Cells)
    - _Requirements: 15.1, 15.2, 15.6_

  - [x] 15.2 Write property test for geometry preservation in `wasm-kernel/tests/align_geometry.rs`
    - **Property 28: Plane_Alignment preserves molecular geometry**
    - **Validates: Requirements 15.3**

  - [x] 15.3 Write property test for normal rotation in `wasm-kernel/tests/align_normal.rs`
    - **Property 29: Plane_Alignment turns the normal toward z in proportion to planarity**
    - **Validates: Requirements 15.1, 15.2**

  - [x] 15.4 Write property test for tetrahedral torque in `wasm-kernel/tests/align_tetra.rs`
    - **Property 30: Tetrahedral clusters receive negligible torque**
    - **Validates: Requirements 15.4**

  - [x] 15.5 Implement `wasm_set_volume_scale(sx, sy, sz)`
    - Scale `width_pm`, `height_pm`, `depth_pm` and every coordinate per axis (z centred on 0); rebuild the cell list on the next frame
    - _Requirements: 14.3_

  - [x] 15.6 Write property test for volume rescale in `wasm-kernel/tests/volume_scale.rs`
    - **Property 23: Volume rescale preserves fractional coordinates**
    - **Validates: Requirements 14.3, 14.4**

  - [x] 15.7 Implement `--bench` in `src/bin/qas_sim/bench.rs`
    - Time each `step_frame` with `Instant`; print `bench mean_ms=… p95_ms=…`
    - _Requirements: 17.1_

- [x] 16. New scenes and experiment tests
  - [x] 16.1 Add `argon_water`, `argon_cluster`, `water_liquid` scenes
    - `SceneDef`s in `scenes.rs` per the design table, existing `grid_fill` seeds unchanged
    - Matching `experimentCatalog.js` entries with id, name, equation, description, tags (`water_liquid` tagged `reference`), and `expected_products` where a test checks the outcome
    - _Requirements: 6.3, 12.1, 13.1, 13.2_

  - [x] 16.2 Implement CLI `--molecules` in `output.rs`
    - Print connected components of the reported-bond graph as formulas using `molecules.rs` from task 5.6, the same function that fills Matrix_Row `products`
    - _Requirements: 12.7_

  - [x] 16.3 Implement `scripts/validate/tests/experiments.js` as Matrix_Sweep-backed tests
    - T6 Gate_Test on `argon_water` (no reported bond involving Ar), removed from `baseline.js`; Target_Tests T12, T13, T14, T17, T18, T19, T20, T21 per the design tables
    - Each test declares Matrix_Blocks through `matrixTests.js` and reads the Matrix_Row fields listed in the design (`broken`, `formed`, `bonds`, `products`, `atoms`, `bond_list`) instead of spawning `qas_sim`
    - Any test whose rows report buffer overflow fails
    - _Requirements: 12.2, 12.3, 12.4, 12.5, 12.6, 12.7, 12.8, 12.9, 12.10, 20.8, 22.29_

  - [x] 16.4 Implement `scripts/validate/tests/thermo.js` as Matrix_Sweep-backed tests
    - T15: block `water_cluster`, frames 1000, gamma 0; pass when `etot_drift_max` ≤ 0.02. T16: block `water_cluster`, frames 600, bath 298, `obs_window: [200, 600]`; pass when `t_mean_k` is within 15% of T_bath
    - _Requirements: 11.6, 11.7, 22.29_

  - [x] 16.5 Implement `scripts/validate/tests/perf.js`
    - T22: single-process `water_cluster 500 --bench` run (not a Matrix_Sweep, per D8), mean ms per frame against 4 ms
    - _Requirements: 17.2_

  - [x] 16.6 Write scene smoke tests in `wasm-kernel/tests/scenes_smoke.rs`
    - New scenes load with expected atom counts and Ar present; `grid_fill` seeds for `knallgas` (11), `h2_f2` (11), `methane_burn` (5) unchanged
    - _Requirements: 6.3, 12.1_

- [x] 17. Checkpoint - Experiments
  - Run `npm run check`; all Gate_Tests (T1–T11 with the new T6, P1–P3) pass, Target_Tests report metrics from one Matrix_Sweep, and the `sweep` stage passes. Ensure all tests pass, ask the user if questions arise.

- [x] 18. Reference_Dataset and Fidelity_Report tooling
  - [x] 18.1 Create `reference/realism.v1.json` and its schema
    - Entries per the design table (H₂O r_e and θ_e, D_e/r_e/ω_e for every `BOND_TABLE` pair, water O–O RDF peak, self-diffusion, Ar₂ r_e and well depth, Maxwell–Boltzmann), each with quantity, value, unit, uncertainty, kind (D_e vs D₀), source, `affects`
    - `reference/realism.schema.json` and `scripts/validate/reference.test.js` that validates the file and the minimum entry list
    - _Requirements: 19.1, 19.2_

  - [x] 18.2 Implement `scripts/validate/metrics.js`
    - Angle statistics, nearest-neighbour mean, RDF, MSD diffusion, `ksTwoSample`, relative error, Fidelity_Score, `realismGain`, accept/keep decision, harmonic frequency ω = α·√(2·De/μ) and cm⁻¹ conversion, correction-candidate predicate
    - _Requirements: 19.4, 19.5, 19.10, 21.1, 21.4_

  - [x] 18.3 Write property test for the acceptance rule in `scripts/validate/metrics.accept.test.js`
    - **Property 34: Fidelity acceptance rule**
    - **Validates: Requirements 5.8, 5.9, 10.10, 10.11, 19.4, 19.5, 20.6**

  - [x] 18.4 Write property test for the KS statistic in `scripts/validate/metrics.ks.test.js`
    - **Property 35: Kolmogorov–Smirnov statistic is well formed**
    - **Validates: Requirements 19.10**

  - [x] 18.5 Write property test for the harmonic frequency in `scripts/validate/metrics.harmonic.test.js`
    - **Property 38: Harmonic frequency formula**
    - **Validates: Requirements 21.1**

  - [x] 18.6 Write property test for correction candidates in `scripts/validate/metrics.candidate.test.js`
    - **Property 39: Correction candidate predicate**
    - **Validates: Requirements 21.4**

  - [x] 18.7 G1: UFF geometric non-bonded set
    - `EL_STRIDE` 6 → 8 (`uffX1_pm`, `uffD1_kj` with ×4.184) in `wasm_set_element_table` and the CLI element table; `pair::lj_mix(UffGeometric)` with x_ij = √(x_i·x_j), σ_ij = x_ij/2^{1/6}, ε_ij = √(D_i·D_j)
    - Add preset `uff-geometric` (with `Backstop::R0Half`); `wasmBridgeScene.js` sends `uffX1`/`uffD1` from `elements.js` at scene load
    - _Requirements: 20.1, 20.2, 20.5_

  - [x] 18.8 Write property test for UFF mixing in `wasm-kernel/tests/pair_uff_mix.rs`
    - **Property 37: UFF geometric mixing**
    - **Validates: Requirements 20.3**

  - [x] 18.9 Implement `scripts/validate/tests/realism.js`
    - T23 as a Matrix_Block on `water_cluster`, frames 500, bath 298, `detail: ["atoms", "bond_list"]` (mean O–H length and H–O–H angle vs reference)
    - `BOND_TABLE` audit: r0, De, ω errors per pair and the correction-candidate list (table computation, no simulation)
    - Seed sweep: one Matrix_Sweep with a block per Baseline_Test and Target_Test on `knallgas`, `h2_f2`, `methane_burn`, each with `seed: ["+0..+5"]` and `detail: ["output"]`; apply each test's pure `check` to every row and report per-seed results
    - _Requirements: 19.11, 21.1, 21.2, 21.3, 21.4, 22.28, 22.29_

  - [x] 18.10 Implement `scripts/validate/fidelity.js` and the `fidelity` npm script
    - `--item --baseline --candidate`; load reference entries whose `affects` includes the item (stop with the id if one is missing)
    - Build one Matrix_Spec whose blocks all carry `preset: [<baseline>, <candidate>]`: metric scenes (including `water_liquid` RDF/diffusion, Ar₂, H₂O geometry, and for BAOAB per-element temperature, KS, T15 drift) and one block per Baseline_Test with `detail: ["output"]`; run it with `runMatrix` and split rows by the `preset` coordinate
    - Write `docs/fidelity/<item>-<yyyymmdd>.md` and `.json` sidecar (with the Matrix_Sweep JSONL path); verdict uses `metrics.js`; on Realism_Gain with failing Baseline_Tests report test, old threshold, measured value, and contradicting reference entry; respect threshold approval gating
    - _Requirements: 19.3, 19.7, 19.8, 19.10, 20.4, 22.30_

  - [x] 18.11 Write unit tests for `fidelity.js` in `scripts/validate/fidelity.test.js`
    - Missing reference entry stops without a verdict; unapproved Threshold_Update keeps baseline; report includes Req 19.7 details; a stubbed `runSim` sees exactly one Matrix_Sweep spawn per report
    - _Requirements: 19.3, 19.7, 19.8, 22.30_

- [x] 19. Decide defaults with Fidelity_Reports
  - [x] 19.1 Generate Fidelity_Reports
    - Run `npm run fidelity` for `uff-geometric` (G1), `conservative-bo` (D3, T15 drift included), and `noble-wall` (D3a, with T6 and T14 required); keep the outputs in `docs/fidelity/`
    - _Requirements: 19.3, 20.4_

  - [x] 19.2 Apply verdicts to `config.rs` and record them
    - Set the `baseline` field for a candidate only when its verdict is accept; otherwise keep the current default and the preset stays selectable
    - Update the "What NOT to change" list in `UPGRADE_TODO.md` with each disposition and report link; if G1 is accepted, mark it closed in `docs/physics-gaps.md` and remove the "NOT a priority" note; record any approved Threshold_Update with test id, old and new value, reference entry, and approver
    - _Requirements: 5.8, 5.9, 6.4, 10.10, 10.11, 19.4, 19.5, 19.9, 19.12, 20.6, 20.7_

  - [x] 19.3 Evaluate `BOND_TABLE` correction candidates
    - For each audit candidate, add a preset with the corrected entry, run `fidelity.js`, and apply the correction only on accept; record outcomes in `UPGRADE_TODO.md`
    - _Requirements: 21.4, 21.5_

- [x] 20. Checkpoint - Realism decisions
  - Run `npm run check`; Baseline_Tests pass with the new defaults, the golden test passes against `legacy-40a8639`, and the `sweep` stage passes. Ensure all tests pass, ask the user if questions arise.

- [x] 21. Sandbox UI, rendering, and EHT
  - [x] 21.1 Implement cached views in `src/sim/wasmBridgeViews.js`
    - `Float64Array` views over `memory.buffer` for Observables and Transition_Pairs; rebuild only when `memory.buffer` identity changes
    - _Requirements: 9.5, 11.5_

  - [x] 21.2 Implement `src/sim/wasmBridgeControls.js`
    - Bath T, γ, volume scale, config name, align toggle, single step; values reach the kernel before the next `requestAnimationFrame` tick
    - _Requirements: 14.1, 14.2, 14.3, 14.5, 15.5, 19.6_

  - [x] 21.3 Implement `src/sim/ringBuffer.js`
    - `Float64Array(300)` ring buffer with push and ordered read
    - _Requirements: 14.7_

  - [x] 21.4 Write property test for the ring buffer in `src/sim/ringBuffer.test.js`
    - **Property 24: Plot ring buffer keeps the last 300 frames**
    - **Validates: Requirements 14.7**

  - [x] 21.5 Implement `src/components/molecules/physics-controls/`
    - Sliders for bath T (K), γ (shown in fs⁻¹), volume scale; step button enabled while paused; Plane_Alignment toggle; calls `wasmBridgeControls.js`
    - _Requirements: 14.1, 14.2, 14.3, 14.5, 15.5_

  - [x] 21.6 Implement `src/components/molecules/thermo-readout/`
    - T, P, E_tot from the Observables view, refreshed every 250 ms
    - _Requirements: 14.6_

  - [x] 21.7 Implement `src/components/molecules/thermo-plot/`
    - Canvas plot of the last 300 frames of T and E_tot from `ringBuffer.js`
    - _Requirements: 14.7_

  - [x] 21.8 Wire controls into the sandbox page
    - Mount the three components in `sandbox-view.js`; reset calls `wasm_load_scene(id)` with the catalog seed; lab drawer loads by Scene_Catalog id
    - Audit the split `sandboxEventsField*.js` so drag changes positions only through `wasm_set_drag`
    - _Requirements: 13.3, 14.8, 14.9_

  - [x] 21.9 Write property test for reset in `wasm-kernel/tests/reset.rs`
    - **Property 25: Reset is a round trip to the loaded scene**
    - **Validates: Requirements 14.9**

  - [x] 21.10 Write web-test-runner component tests
    - `physics-controls.test.js`, `thermo-readout.test.js`, `thermo-plot.test.js`: values sent before next frame, γ label in fs⁻¹, step advances one frame, readout refresh ≥ 4 Hz with fake timers, align toggle, lab drawer loads by id
    - _Requirements: 13.3, 14.1, 14.2, 14.5, 14.6, 15.5_

  - [x] 21.11 Implement `src/sim/rendererTransition.js`
    - Pure `transitionOpacity(bo, off, on)` = clamp((BO − OFF)/(ON − OFF), 0, 1); dashed line per Transition_Pair; call it from the renderer draw loop; solid reported bonds stay on the existing path
    - _Requirements: 16.1, 16.2_

  - [x] 21.12 Write property test for transition opacity in `src/sim/rendererTransition.test.js`
    - **Property 31: Transition opacity is the clamped linear map**
    - **Validates: Requirements 16.1**

  - [x] 21.13 Add Transition_Pair edges and Löwdin Wiberg indices to the EHT_Solver
    - Cluster BFS in `ehtSolver.js` includes Transition_Pair edges (split the file first if the edit takes it past 150 lines); new `ehtLowdin.js` computes W_AB from S^{1/2}·P·S^{1/2} via Jacobi eigendecomposition of S
    - _Requirements: 16.3, 16.4_

  - [x] 21.14 Write property test for EHT clusters in `src/sim/ehtSolver.clusters.test.js`
    - **Property 32: EHT clusters are components of reported plus transition edges**
    - **Validates: Requirements 16.3**

  - [x] 21.15 Write property test for Löwdin indices in `src/sim/ehtLowdin.test.js`
    - **Property 33: Löwdin Wiberg bond indices are non-negative**
    - **Validates: Requirements 16.4**

  - [x] 21.16 Show product counts and highest verdict in the Experiment_HUD
    - Pure `nextHighestVerdict(prev, current)` in `src/sim/hudVerdict.js`; `experimentHud.js` shows each `expected_products` count and the highest verdict so far
    - _Requirements: 13.4_

  - [x] 21.17 Write property test for the highest verdict in `src/sim/hudVerdict.test.js`
    - **Property 26: Highest verdict is a running maximum**
    - **Validates: Requirements 13.4**

- [x] 22. Replace the CI workflow in `.github/workflows/spec.yml`
  - Steps per the design: checkout, setup-node 24 with npm cache, cache `~/.cargo`, `~/.rustup`, `wasm-kernel/target` keyed on `rust-toolchain.toml` and `Cargo.toml`, `sh scripts/bootstrap.sh --ci`, add `$HOME/.cargo/bin` to `GITHUB_PATH`, `npm ci`, `npm run check` (includes the `sweep` smoke stage), upload `.check/` with `if: always()`
  - Remove the `node --test tests/*.test.js` step
  - _Requirements: 4.1, 4.2, 4.3, 4.4_

- [x] 23. Update documentation
  - [x] 23.1 Document toolchain, check, and sweep usage in `README.md`
    - `sh scripts/bootstrap.sh`, `npm run toolchain:doctor`, `npm run toolchain:install`, `npm run check [stage ...] [--quick]`, `npm run fidelity`, Check_Report location
    - `npm run sweep -- --matrix preset=baseline,conservative-bo,noble-wall --matrix seed=+0..+5 --matrix bath=77,298,1000 --matrix scene=knallgas --matrix frames=300`, the matrix file format, `--max-cells`, `--dry-run`, and the `.check/sweeps/` output paths; note that the Legacy_Sweeps flags still work unchanged
    - _Requirements: 18.4, 22.26_

  - [x] 23.2 Update `UPGRADE_TODO.md` and `docs/physics-gaps.md`
    - Rewrite G2 entries for the Bond_Reporter thresholds instead of the Schmitt trigger; Ground-Truth Test Suite table with every Gate_Test and Target_Test id, classification, and latest metric from `.check/validate.json`; mark G6, G9, G10 closed
    - _Requirements: 18.2, 18.3, 18.5_

- [x] 24. Knallgas forms water (macro-level experiment)
  - [x] 24.1 Add a strict water-formation Target_Test T24
    - Matrix_Block `{scene: [knallgas], frames: [3000], seed: ["+0..+5"], spark: photon 600 kJ/mol O–O at frame 10}`; metric is the `products` count of `H2O` from the Matrix_Row (the `molecules.rs` formula used by `--molecules`), read at the end of a defined window (frames 2500–3000, checked at its end)
    - Define k from stoichiometry: 2H₂ + O₂ → 2H₂O, so the 24-atom scene (8 H₂ + 4 O₂) can form at most 8 H₂O; pass when `H2O` ≥ 4 (k = 50% of the stoichiometric maximum) on every seed. For `knallgas_3d` (24.3) the threshold is the same fraction of the scene's maximum
    - Register T24 in `tests/experiments.js` as a Target_Test (does not gate `npm run check`), with `expected_products: H2O` in the catalog entry; also run the same check in the browser path through `scripts/parity/knallgas.js` (real browser modules in node) and compare to the CLI Matrix_Row
    - Expected to fail today: record the baseline metric (3010 frames: H:12, HO:4, O:2, O2:1, H2O = 0) in `docs/physics-gaps.md` and `UPGRADE_TODO.md`. T5 keeps its loose thresholds (oh ≥ 4, oo ≤ 2) and is not evidence that water forms; note this next to T5
    - _Requirements: 12.2, 12.7, 12.8, 19.11, 22.29_
  - [x] 24.2 Diagnose why H₂O does not form
    - One Matrix_Sweep over `bath`, `gamma`, spark energy and mode, `frames`, `seed=+0..+5`, and `preset` (baseline, legacy-40a8639, conservative-bo, existing gap-fix presets); `--max-cells` respected
    - Per-frame traces from the CLI (`--molecules` and `detail` output): bond-formation and bond-break events, KE by species against the bath target (earlier debug showed ~1.5 after the spark), and the H / O / OH / H₂ / H₂O population over time
    - Decide which mechanism blocks H₂O by testing each separately: H–H not reforming after the spark; H radicals not finding O; OH not taking a second H (valence, overcoordination G7, missing angle term, Delta-LEPS three-body term); recombination energy not removed (γ = 0.005 too weak, so bonds re-dissociate); spark energy too high; box too small or 2D-like (z depth 800 pm); kernel defects G15 (LJ sign), G16 (Coulomb 1/r³), G17 (exclusion beyond 1-2/1-3), G18 (cell list in boxes ≥ 4 cells per axis not a multiple of 800 pm), G19 (reported bonds feed dynamics through `apply_boundary` and `apply_plasma_break`); bond-energy realism (H–H De kept)
    - Write each confirmed or ruled-out cause into `docs/physics-gaps.md` as new entries G21+ (symptom, evidence with sweep path under `.check/sweeps/`, proposed fix, priority) and add them to the gap table and `UPGRADE_TODO.md`; no kernel changes in this task
    - _Requirements: 5.8, 10.10, 12.8, 18.2, 22.29_
  - [x] 24.3 Add a bigger, 3D `knallgas_3d` scene
    - `SceneDef` in `scenes.rs` with ≥ 64 H₂ + 32 O₂ (192 atoms) in a cubic box whose side is a multiple of 800 pm (avoids G18), at a number density chosen from the 24.2 findings and stated in the design table (realistic stoichiometric gas density is far below liquid; if too sparse to react in feasible frames, document the density used and why); γ and bath chosen so the heat of reaction is removed as in macro behaviour (a thermostat that tracks the bath rather than the 298 K of an isolated cluster)
    - The existing `knallgas` scene and its `grid_fill` seed (11) stay unchanged for the golden test, T4, T5 and `scenes_smoke.rs`; add a seed assertion for `knallgas_3d`
    - Matching `experimentCatalog.js` entry (id, name `2H₂ + O₂ → 2H₂O`, equation, description, tags) with `expected_products: H2O`, loadable from the lab drawer; point T24 at both scenes
    - P1–P4 must pass on the new scene (energy/momentum invariants, determinism, CLI/wasm parity bitwise)
    - _Requirements: 6.3, 12.1, 12.2, 13.1, 13.2_
  - [x] 24.4 Implement kernel fixes for the root causes as selectable presets
    - One preset per cause confirmed in 24.2, in `wasm-kernel/src/physics/config.rs`, off by default: G15 LJ sign fix, G16 Coulomb falloff, G17 exclusion fix, G19 decoupling of reported bonds from the dynamics, H–H and O–H parameter corrections, and a reaction-friendly thermostat (only those 24.2 confirms)
    - Each fix has a unit test of the changed pure function; `legacy-40a8639` and the golden test stay unchanged (re-record goldens only with an explicit written reason, as done for libm); P4 CLI/wasm parity still holds for each preset
    - _Requirements: 5.8, 5.9, 6.4, 10.10, 14.3_
  - [x] 24.5 Second fix round: water at room temperature without gate regressions
    - Starting point (24.4 results): `water-fix` (taper + overcoord-linear + valence-pi) gives knallgas 298 K γ 0.005 H₂O per seed 3,5,3,0,4,6 (mean 3.5; T24 needs ≥ 4 on every seed), 1000 K mean 5.67 (min 4), `knallgas_3d` mean 12.2 of 64 (needs 32). It fails T3 (no O–H break up to 3500 K, caused by overcoord-linear) and T11 (valence-pi breaks H₂O₂ O–O: BO_π O–O 0.12–0.29 at 135–145 pm). `morse-taper` alone fails T7 (water angle 89°: without the Pauli tail the intramolecular H–H attract out to 2.4·r0) and T9
    - Fix the angle problem from the taper without overcoord-linear's T3 break suppression: a short-range BO-independent Pauli core kept under the taper, or a dynamic angle term for runtime-formed bonds (generate H–O–H angle terms when bonds form; G28 follow-up). Fix valence-pi's peroxide break: π contribution only above a BO_π threshold, or element-pair specific
    - Handle the H₂O₂ and leftover H₂ traps (2–3 of 8 per run): check energetics against real ΔH (H₂O₂ + H → H₂O + OH must be downhill), the O–O single vs O=O parameters, and the H–O–O geometry. Consider the H–H De correction (432 vs real ~458 kJ/mol; the `bt-h-h` preset exists and was rejected earlier) in combination with the new fixes
    - Verify the unit test `physics::pair::tests::overcoord_linear_is_c1_and_derivative_matches` passes when run alone and in the full suite (reported failing in one parallel run; fix it if it is real, not a race). `rigid_motion::pe_invariant_under_periodic_translation` fails on baseline (peroxide_decomp seed 867): note it as pre-existing, do not fold it into this task
    - Iterate with a T24 sweep (`knallgas` 298 K seeds +0..+5; `knallgas_3d` one or two seeds with fewer frames for speed) and `validate.js --config <preset>` (T1–T11, T15) until one candidate preset passes T24 on `knallgas` at 298 K with every gate passing. Report per-seed H₂O counts and gate results per candidate; no threshold changes; `legacy-40a8639` and the golden test unchanged; P4 CLI/wasm parity holds per preset
    - _Requirements: 5.8, 5.9, 10.10, 12.8, 14.3, 19.3, 22.29_
  - [x] 24.6 Kernel performance for large scenes
    - Profile `accumulate_forces`, the pair loop, the Bond_Reporter and align for `knallgas_3d` (~35 ms/frame in the CLI today) and `water_liquid` using `--bench`, plus a sampling profiler if available (`cargo flamegraph`, `samply` or `perf`) or manual timers behind a cargo feature flag
    - Speed up without changing results bitwise for `baseline` and `legacy-40a8639` (golden test and P4 must pass): half-shell neighbour pairs, hoisting repeated `pair_params` lookups, precomputed per-pair constants, an early r² cutoff test that avoids sqrt/exp outside the cutoff, a Verlet list with skin only if it stays bit-identical, or restructuring without SIMD. Keep zero allocations in the step loop
    - Target: `knallgas_3d` ≤ 8 ms/frame native (about 4× faster). Add a perf Target_Test for `knallgas_3d` next to T22 (`--bench`). Measure before and after (CLI ms/frame and, with Playwright on http://localhost:6342, browser steps/s) and record both numbers
    - _Requirements: 14.3, 16.1, 17.1, 17.2, 22.29_
  - [x] 24.7 Decouple simulation from rendering (Sim_Worker + snapshot renderer)
    - Run the Wasm kernel in a dedicated Web Worker (`src/sim/simWorker.js`) with its own stepping loop, independent of `requestAnimationFrame`: it steps continuously (or at a target sim rate / speed multiplier, paused state, single-step) and is never blocked by rendering. The step sequence for a given scene, seed, preset and set of timestamped user events is deterministic and identical to the CLI. P4 parity must still hold: add a parity check that drives the worker path (e.g. via node `worker_threads` or Playwright)
    - The worker publishes snapshots (positions, elements, reported bonds, Transition_Pairs, Observables, frame number, event/product counts) at a bounded rate into a SharedArrayBuffer double/triple buffer with a sequence counter. This requires COOP/COEP headers (`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`) on the dev server: check `src/server.js` (today only `express.static` for `src` and `/scenes`, no such headers) and add them. Fall back to a transferable-ArrayBuffer `postMessage` when cross-origin isolation is unavailable. The renderer's rAF only reads the latest complete snapshot and never calls the kernel; a slow render drops frames without slowing the sim
    - All user interactions (drag via `wasm_set_drag`, spark/ignition, impulse, add/remove atom, bath, γ, volume scale, preset, align, reset/load scene, pause/step/speed) become messages to the worker through a thin `simClient.js` API that replaces direct kernel calls in `wasmBridge.js`, `wasmBridgeControls.js`, `sandboxEventsField.js`, `experiments.js` and `physics.js`. The physics-controls, thermo-readout/plot, HUD, species histogram and EHT read from snapshots. The EHT solver runs off the main thread (in the worker or a second worker) on a throttle, so it never blocks rendering or stepping
    - Renderer: views over the snapshot with a 3D perspective and a 2D orthographic projection (selectable), a "sphere of locality"/view culling with minimum-image wrapping, and LOD (near full detail; mid without labels and dashes; far as points; outside skipped), so render cost is bounded by what is visible. Culling is a pure function in `src/sim/renderCull.js` with a node unit test (inside/outside the sphere, periodic wrap, LOD bands). The HUD and species histogram still count all atoms from the snapshot
    - Add a preset selector (dropdown of kernel `PRESETS`, via a small `wasm_list_configs()` export if none exists; none exists today) to `physics-controls`, a sim-speed control, and a display of sim fps vs render fps. Show the active preset in the HUD
    - Tests: worker/client unit tests (message protocol, snapshot sequence handling, determinism of event application at frame boundaries); web-test-runner tests for the selector, speed control and HUD label; a Playwright measurement on http://localhost:6342 of sim steps/s and render fps for `knallgas_3d` and `water_liquid` before and after (render fps must not reduce sim steps/s)
    - _Requirements: 10.10, 13.3, 14.1, 14.5, 14.8, 14.9, 16.1, 16.2, 17.1, 22.29_
  - [x] 24.8 Evaluate the fix presets and fold the accepted ones
    - Run `npm run fidelity` for each 24.4 preset, the 24.5 candidate preset(s), and the combinations, with Baseline_Tests, realism metrics (`reference/realism.v1.json`), T24, and a seed sweep (`seed=+0..+5`) on both `knallgas` and `knallgas_3d`
    - Fold into `baseline` only on an accept verdict under the existing acceptance rule, respecting threshold approval gating; a loosened or tightened threshold needs an approved Threshold_Update with test id, old and new value, reference entry, and approver. Do not change a threshold only to pass T24
    - Record each disposition and report link in `UPGRADE_TODO.md` ("What NOT to change") and close the matching gaps in `docs/physics-gaps.md`
    - _Requirements: 19.3, 19.4, 19.5, 19.7, 19.9, 19.12, 20.4, 20.6, 20.7_
  - [x] 24.9 Browser verification
    - Run `scripts/parity/knallgas.js` for `knallgas` and `knallgas_3d` and compare products to the CLI Matrix_Row (bitwise parity per P4)
    - Playwright check against the dev server at http://localhost:6342/sandbox: load each knallgas scene from the lab drawer, with the worker-backed page (24.7), pick the 24.5 candidate preset in the `physics-controls` preset selector, raise the sim-speed control, press spark, run to the T24 window, read `H2O` from the HUD products; confirm H₂O forms and equals the CLI count for the same seed (worker path, same seed and event timestamps), and confirm visually (screenshots) that water forms and dominates the species histogram. Confirm the render stays interactive (render fps reported separately from sim fps) and that sim steps/s is unaffected by rendering load
    - Report the observed counts, then hand off to the user for manual verification in the browser
    - _Requirements: 12.7, 13.1, 13.2, 20.8_
  - [x] 24.10 Checkpoint - Knallgas forms water
    - T24 passes on `knallgas` with the folded or selected preset over the seed sweep (+0..+5) in the CLI and in the browser path; all Gate_Tests, the golden test against `legacy-40a8639`, and P1–P4 pass. Ensure all tests pass, ask the user if questions arise.
    - Scope (user decision, 2026-11-23): this checkpoint requires T24 only on `knallgas`, every seed +0..+5. `knallgas_3d` stays a reported Target_Test row with no threshold change (currently 15/32 H₂O at seed +0) and is deferred to a future experiment-set spec (see `UPGRADE_TODO.md`, "Deferred: knallgas_3d water yield")
- [ ] 25. Final checkpoint - Ensure all tests pass
  - Run `npm run check`; every stage passes. Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP. Task 4.4 (golden reproduction, Properties 36 and 43) and task 5.9 (Matrix_Sweep determinism, Property 41) are intentionally required because later force changes and every Matrix_Sweep consumer rely on them.
- Property tests use `proptest` (≥ 100 cases) in Rust and `fast-check` (`numRuns: 200`) in JS, each tagged `// Feature: physics-platform-buildout, Property N: <title>`. Properties 41 and 42 spawn the release binary and use 32 cases of up to 8 cells each, per the design.
- Rust property tests for pure pair functions live in `wasm-kernel/tests/*.rs` files rather than `#[cfg(test)]` blocks so they can be written in parallel with edits to `pair.rs`; `physics` modules must be `pub` for this.
- Protected_Item defaults change only in task 19 through the Fidelity_Report acceptance rule; replaced values remain selectable presets.
- The Matrix_Sweep is built in task 5, before the Validation_Suite restructure, so T6, T12–T21, T23, the seed sweep, and Fidelity_Reports use it from the start. T1–T11 Gate_Tests keep their single-process runs; their pure `check` functions are reused on Matrix_Row output for the seed sweep and Fidelity_Reports. T22 stays single-process because parallel cells distort frame times.
- Requirements 18.2–18.5, 19.12, 20.7, and 21.5 are documentation or process rules and are covered by tasks 13.10, 19.2, 19.3, and 23.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["1.3", "1.4", "1.5"] },
    { "id": 2, "tasks": ["1.6"] },
    { "id": 3, "tasks": ["1.7", "1.8"] },
    { "id": 4, "tasks": ["2.1", "2.2", "2.5"] },
    { "id": 5, "tasks": ["2.3", "2.4", "2.6", "2.7"] },
    { "id": 6, "tasks": ["2.8"] },
    { "id": 7, "tasks": ["3"] },
    { "id": 8, "tasks": ["4.1", "4.2"] },
    { "id": 9, "tasks": ["4.3"] },
    { "id": 10, "tasks": ["4.4", "4.5"] },
    { "id": 11, "tasks": ["5.1"] },
    { "id": 12, "tasks": ["5.2", "5.3"] },
    { "id": 13, "tasks": ["5.4", "5.5", "5.6"] },
    { "id": 14, "tasks": ["5.7", "5.8"] },
    { "id": 15, "tasks": ["5.9", "5.10", "5.11", "5.12"] },
    { "id": 16, "tasks": ["5.13", "5.14"] },
    { "id": 17, "tasks": ["6"] },
    { "id": 18, "tasks": ["7.1", "7.2"] },
    { "id": 19, "tasks": ["7.3", "7.4", "7.5"] },
    { "id": 20, "tasks": ["7.6", "7.8"] },
    { "id": 21, "tasks": ["7.7", "7.9", "7.10"] },
    { "id": 22, "tasks": ["8"] },
    { "id": 23, "tasks": ["9.1", "9.2", "9.3"] },
    { "id": 24, "tasks": ["10.1"] },
    { "id": 25, "tasks": ["10.2", "10.3", "10.4", "10.5"] },
    { "id": 26, "tasks": ["11.1", "11.2"] },
    { "id": 27, "tasks": ["11.3", "11.4"] },
    { "id": 28, "tasks": ["11.5"] },
    { "id": 29, "tasks": ["11.6", "11.7", "11.8", "11.9", "11.10", "11.11"] },
    { "id": 30, "tasks": ["12"] },
    { "id": 31, "tasks": ["13.1"] },
    { "id": 32, "tasks": ["13.2", "13.3"] },
    { "id": 33, "tasks": ["13.4", "13.5"] },
    { "id": 34, "tasks": ["13.6"] },
    { "id": 35, "tasks": ["13.7", "13.8"] },
    { "id": 36, "tasks": ["13.9", "13.10"] },
    { "id": 37, "tasks": ["14"] },
    { "id": 38, "tasks": ["15.1"] },
    { "id": 39, "tasks": ["15.2", "15.3", "15.4", "15.5", "15.7"] },
    { "id": 40, "tasks": ["15.6"] },
    { "id": 41, "tasks": ["16.1", "16.2"] },
    { "id": 42, "tasks": ["16.3", "16.4", "16.5"] },
    { "id": 43, "tasks": ["16.6"] },
    { "id": 44, "tasks": ["17"] },
    { "id": 45, "tasks": ["18.1", "18.2", "18.7"] },
    { "id": 46, "tasks": ["18.3", "18.4", "18.5", "18.6", "18.8", "18.9"] },
    { "id": 47, "tasks": ["18.10"] },
    { "id": 48, "tasks": ["18.11"] },
    { "id": 49, "tasks": ["19.1"] },
    { "id": 50, "tasks": ["19.2"] },
    { "id": 51, "tasks": ["19.3"] },
    { "id": 52, "tasks": ["20"] },
    { "id": 53, "tasks": ["21.1", "21.2", "21.3", "21.11", "21.13", "21.16"] },
    { "id": 54, "tasks": ["21.4", "21.5", "21.6", "21.7", "21.9", "21.12", "21.14", "21.15", "21.17"] },
    { "id": 55, "tasks": ["21.8"] },
    { "id": 56, "tasks": ["21.10"] },
    { "id": 57, "tasks": ["22", "23.1", "23.2"] },
    { "id": 58, "tasks": ["24.1"] },
    { "id": 59, "tasks": ["24.2"] },
    { "id": 60, "tasks": ["24.3", "24.4"] },
    { "id": 61, "tasks": ["24.6"] },
    { "id": 62, "tasks": ["24.5", "24.7"] },
    { "id": 63, "tasks": ["24.8"] },
    { "id": 64, "tasks": ["24.9"] },
    { "id": 65, "tasks": ["24.10"] },
    { "id": 66, "tasks": ["25"] }
  ]
}
```
