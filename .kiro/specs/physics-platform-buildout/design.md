# Design Document: Physics Platform Buildout

## Overview

This design covers Requirements 1–22 in three tracks that share one test and measurement backbone:

1. **Tooling (Req 1–4, 7).** A pinned Rust toolchain file, a toolchain doctor and bootstrap, one `npm run check` command that runs every stage and writes a JSON report, and a CI workflow that calls the same command.
2. **Validation and realism (Req 5, 6, 8, 12, 17, 19–21).** The Validation_Suite in `scripts/validate.js` is split into modules with Gate_Test/Target_Test classification, JSON output, a once-built CLI binary, a Reference_Dataset, and a Fidelity_Report generator. The Fidelity_Report decides whether a Protected_Item changes. A Matrix_Sweep (Req 22) runs every multi-run measurement (Target_Tests, seed sweep, Fidelity_Report variants) as one parallel CLI_Harness process.
3. **Kernel and sandbox (Req 9–11, 13–16).** Bond_Reporter thresholds become runtime configuration, the force loop is split into pure, testable pair functions, the kernel gains Observables, Transition_Pairs, Plane_Alignment, volume rescaling, and named configurations, and the sandbox gains controls and plots.

### Findings from the code that shape the design

| Finding | Location | Design consequence |
|---|---|---|
| No Rust toolchain on the machine; no `rust-toolchain.toml` | `wasm-kernel/` | Add `wasm-kernel/rust-toolchain.toml`; bootstrap installs from it. |
| rustup 1.28 no longer auto-installs the toolchain named in a toolchain file ([rustup 1.28 notes](https://internals.rust-lang.org/t/seeking-beta-testers-for-rustup-v1-28-0/22060)) | — | Bootstrap runs `rustup toolchain install` explicitly inside `wasm-kernel/`. |
| `wasm-pack` moved to the `wasm-bindgen` GitHub org ([repo](https://github.com/wasm-bindgen/wasm-pack)) | — | Install with `cargo install wasm-pack --locked`; no dependency on the retired rustwasm installer URL. |
| CI runs `node --test tests/*.test.js ...`; `tests/` does not exist | `.github/workflows/spec.yml` | Replace with the Check_Command, which reuses `findTests` from `scripts/test.js`. |
| `validate.js` runs `cargo run` per test (one cargo invocation per spawn) and ignores the child exit code | `scripts/validate.js` `run()` | Build once, spawn `wasm-kernel/target/release/qas_sim` directly, capture exit code and stderr (Req 7.6, 7.7). |
| T6 never adds Ar; it checks only `ke_ratio < 8` | `validate.js` T6 | New `argon_water` scene; T6 checks bonds involving Ar (Req 12.2). |
| Reporter thresholds are compile-time `BO_REPORT_ON = 0.40`, `BO_REPORT_OFF = 0.10` | `physics/bonds.rs:7–9` | Move to `KernelConfig.report_on/off` so 0.55/0.25 can be trialled and reverted without a rebuild (Req 9.4, 9.8). |
| Morse force is `2αDe·e^{-u}(e^{-u} − BO_σ)`, which is already Pauli + BO·covalent algebraically | `physics/forces.rs` pair loop | G3 is a refactor into `morse_split()`; Req 10.2 holds by algebra. |
| The Morse force omits the `dBO/dr` term, so it is not the gradient of any pair potential for r0 < r < 2.4·r0 | `forces.rs`, `types.rs::bond_order_sigma` | Req 5.2 targets the Conservative_Pair_Force, shipped as the `conservative-bo` preset; the current force stays as the `baseline` fallback. See Design Decision D3. |
| `lj_w = 0` when `bo >= BO_ON` (step change) | `forces.rs` | G4: `lj_w = clamp(1 − bo, 0, 1)` for non-excluded pairs. |
| `dbo_dr = 0` for `r <= r0` in overcoordination | `forces.rs` | G7: remove the guard; see Decision D4 for the BO_σ ≡ 1 issue. |
| Backstop is `r_min = 0.325·(σ_i + σ_j)` and moves positions | `integrator.rs:114` | G8: `r_min = 0.5·r0_ij` for pairs with a pair-table entry; `KernelConfig.backstop` keeps the old rule as a fallback. |
| Coulomb already checks `excl_test(&excl, i, j)` | `forces.rs` Coulomb block | G11 is already closed in code. The work is the model-based test (Req 10.9) and the doc update (Req 18.2). |
| `cell_pair_list` returns a fresh `Vec` every force evaluation | `forces.rs:4` | Req 17.3: preallocated `Scratch` buffers in `State`. |
| All `get_*` wasm exports return new `Vec`s | `lib.rs` | Req 11.5: Observables and Transition_Pairs are exposed as pointers into kernel memory and read through cached `Float64Array` views. |
| `wasmBridge.js` (484 lines) and `renderer.js` (360 lines) exceed the 150-line limit | `src/sim/` | Any edit to them must first extract modules until each file is ≤ 150 lines (Req 18.1). |
| Layout uses `ln`, `cos`, `sqrt` from std; on wasm32 these come from compiler-builtins, natively from the system libm | `types.rs::normal`, `layout.rs` | Req 8.3 needs bit-identical initial states: use the `libm` crate in layout and RNG code on both targets. |
| The Legacy_Sweeps (`--sweep`, `--sweep-spark`, `--sweep-morse`, `--sweep-photon`) compile in their axis values (`GAMMA_VALUES`, `SPARK_FRAMES`, `MORSE_VALUES`, `PHOTON_ENERGY_VALUES`), accept only a legacy JSON scene file, and sort rows with `partial_cmp(...).unwrap()` on f64 values. The repository contains no legacy scene JSON file today. | `qas_sim.rs` `par_sweep`, `run_sweep*` | Leave the Legacy_Sweeps code paths as they are and protect them with golden outputs from fixture scene files (Req 22.25). The Matrix_Sweep is a new code path over Scene_Catalog ids that sorts by integer Cell_Coordinates (Req 22.15). |
| The single run in `main` prints directly with `println!`/`eprintln!` and is the only place that maps flags to simulation parameters | `qas_sim.rs` `main` | Extract it into `run_single(params, out, err)` writing to `impl Write`, so a Matrix_Cell calls the same function with in-memory buffers and Req 22.16 compares like with like. |
| The CLI already owns its `State` (`State::new()` in `main`); only the wasm build uses the `thread_local!` `STATE` | `lib.rs`, `qas_sim.rs` | Each Matrix_Cell constructs its own `State`, so cells share no mutable state and per-cell determinism (Req 22.14) does not depend on scheduling. |
| `water_cluster` holds 15 H₂O in 2000×1200×600 pm (≈ 96,000 Å³ per molecule, gas density) | `scenes.rs` | The liquid-water RDF and diffusion metrics (Req 19.2, 20.4) need a new `water_liquid` scene at 1 g/cm³. |

### Design decisions

- **D1. Realism decides Protected_Items.** Every Protected_Item change goes through `KernelConfig` as a named variant. The default stays `baseline` until the Fidelity_Report shows a Realism_Gain and all Baseline_Tests pass (Req 19.4, 19.5). Replaced values remain selectable as named fallbacks (Req 19.6).
- **D2. Configuration over constants.** Thresholds, non-bonded parameter sets, backstop rule, conservative-force option, and Plane_Alignment become fields of one `KernelConfig` struct with named presets. The CLI takes `--config <name>`; the Wasm_Bridge calls `wasm_set_config(name)`. This makes baseline-versus-candidate comparison a flag rather than a branch.
- **D3. Conservative Morse as a candidate.** The Current_Pair_Force drops the `−2·De·e^{-u}·dBO_σ/dr` term, so energy is not conserved when bonds stretch past r0. That affects T15 (energy conservation). The design adds `KernelConfig.conservative_bo`. With it on, the force is the Conservative_Pair_Force, the exact negative gradient of `V(r) = De·[e^{-2u} − 2·BO_σ(r)·e^{-u}]`. Req 5.2 is tested on the conservative pair function over 0 < r < Pair_Cutoff (2.4·r0). The `conservative-bo` preset is a Candidate_Variant evaluated under Req 19, with the T15 drift as a Realism_Metric. It becomes the default only if its Fidelity_Report shows a Realism_Gain and all Baseline_Tests pass (Req 5.8). Otherwise `baseline` keeps the Current_Pair_Force (Req 5.9), and the Current_Pair_Force stays selectable as the fallback in either case (Req 5.7).
- **D3a. Noble wall as a candidate.** Today pairs with a max-valency-0 atom get zero Morse force. Req 10.3 gives them the Morse Pauli wall (the Noble_Wall) only under the `noble-wall` preset (`KernelConfig.noble_wall`). The preset becomes the default only if T6, T14, and all Baseline_Tests pass with it and its Fidelity_Report (Ar₂ r_e and well depth among the metrics) shows a Realism_Gain (Req 10.10). Otherwise the default keeps zero Morse force for those pairs (Req 10.11).
- **D4. Overcoordination gradient inside r0.** `bond_order_sigma` returns exactly 1 for r ≤ r0, so its true derivative there is 0, and removing the guard alone gives no push (G7's suggested formula `−2·ABO·s/r0·bo` is not the derivative of the implemented BO). The design applies the G7 restoring force as an explicit term `f_over = k_over_in·Δ_i·(r0 − r)/r0` for r < r0 while atom i is overcoordinated (Δ_i > 0). It vanishes at r = r0 and when Δ_i = 0, so it is continuous at both edges.
- **D5. Plane_Alignment as a rigid rotation.** Instead of per-atom forces, each eligible cluster is rotated about its centre of mass by a small angle after the B half-step, with positions and velocities rotated together. A rigid rotation leaves every bond length and angle unchanged up to rounding, which satisfies Req 15.3 with margin. The torque magnitude used for Req 15.4 is `τ = k_align·η·|n × ẑ|`.
- **D6. One CLI binary build per suite run.** `cargo build --release --features cli --bin qas_sim` runs once, and tests then spawn the binary in parallel. This removes the cargo lock contention between the 17 parallel `cargo run` calls in today's `validate.js`.
- **D7. Node is a precondition, not an installed tool.** The bootstrap is written in Node, so it cannot install Node. `scripts/bootstrap.sh` (POSIX sh) checks `node --version` first and, if the version is missing or below 24, exits non-zero with the install command (Req 1.5). Every other Required_Tool is installed by the bootstrap.
- **D8. One process per measurement batch.** Multi-run measurements go through one Matrix_Sweep: a Matrix_Spec expands into Matrix_Cells, Rayon runs them inside one `qas_sim` process, and each cell owns its `State` and derives every random number from its own inputs. This replaces N process spawns (and N binary loads) with one, and lets validation, the seed sweep, and Fidelity_Reports share one output format. Timing-sensitive measurements (T22) stay single-process runs because parallel cells compete for cores; Matrix_Row frame times are informational only.

## Architecture

```mermaid
flowchart TD
  subgraph Tooling
    BS[scripts/bootstrap.sh] --> TB[scripts/toolchain/bootstrap.js]
    TB --> TT[scripts/toolchain/tools.js<br/>Required_Tools table]
    TD[scripts/toolchain/doctor.js] --> TT
    CK[scripts/check.js] --> PL[scripts/check/plan.js<br/>stage DAG, selection, skips]
    CK --> RP[scripts/check/report.js<br/>.check/report.json]
  end
  CK -->|stage 1| TD
  CK -->|stage 2| BW[scripts/build-wasm.js]
  CK -->|stage 3| CB[cargo build qas_sim]
  CK -->|stage 4| CT[cargo test]
  CK -->|stage 5| SC[scripts/spec.js all]
  CK -->|stage 6| NT[node --test via findTests]
  CK -->|stage 7| WT[web-test-runner]
  CK -->|stage 8| SM[scripts/sweep/smoke.js]
  CK -->|stage 9| VS[scripts/validate.js]
  VS --> VR[scripts/validate/registry.js]
  VR --> VT[tests: baseline, experiments,<br/>thermo, parity, perf, realism]
  VT --> H[harness.js → target/release/qas_sim]
  VR -->|Target_Test blocks| SR[scripts/sweep/run.js runMatrix]
  SW[scripts/sweep.js npm run sweep] --> SR
  SM --> SR
  SR -->|--matrix-file| MX[qas_sim matrix/: spec, run, row]
  VT --> REF[reference/realism.v1.json]
  VS --> FR[scripts/validate/fidelity.js → docs/fidelity/*.md]
  FR -->|preset axis| SR
  subgraph Kernel[wasm-kernel]
    CFG[physics/config.rs KernelConfig] --> F[physics/forces.rs]
    PAIR[physics/pair.rs pure pair terms] --> F
    F --> I[physics/integrator.rs BAOAB]
    I --> AL[physics/align.rs]
    I --> REPT[physics/report.rs Bond_Reporter]
    I --> OBS[physics/observables.rs]
    SCN[scenes.rs + layout.rs] --> I
  end
  H --> Kernel
  BW --> PKG[src/vendor/wasm-kernel]
  PKG --> WB[src/sim/wasmBridge*.js]
  WB --> UI[Sandbox_UI controls, plots, HUD]
  WB --> RND[Renderer + EHT_Solver]
```

### Check stage dependency graph

```mermaid
flowchart LR
  doctor --> wasm --> browser
  doctor --> cli --> validate
  cli --> sweep
  doctor --> rust-test
  doctor --> spec
  doctor --> node
```

Stages run in the Req 3.1 order (`sweep` runs after `browser` and before `validate`). A failed `doctor` skips every other stage (Req 3.3). Any other failed stage marks only its dependents as skipped (Req 3.5, 3.6), and the remaining stages still run (Req 3.4).

### Frame pipeline (kernel)

`step_frame_inner` keeps its order and gains three steps (marked new):

1. `N_SUB = 6` BAOAB substeps; `accumulate_forces` accumulates the virial on every call and the potential energy only on the last substep (new).
2. Plane_Alignment rotation, if `cfg.align` (new).
3. `apply_boundary`, `apply_plasma_break`, `decrement_cooldowns` (unchanged).
4. Bond_Reporter update: reported bonds, events, Transition_Pairs (extended).
5. Observables write into `st.obs` (new); `update_positions_cache`.

## Components and Interfaces

### 1. Toolchain (Req 1, 2)

**`wasm-kernel/rust-toolchain.toml`**

```toml
[toolchain]
channel = "1.100.0"         # exact stable version, chosen at implementation time
targets = ["wasm32-unknown-unknown"]
profile = "minimal"
components = ["rustfmt", "clippy"]
```

**`scripts/toolchain/tools.js`** exports the Required_Tools table. Each entry has a name, a probe command, a version regex, a minimum version, an install command, and the names of tools it depends on.

| Tool | Probe | Minimum | Install command (non-interactive) |
|---|---|---|---|
| node | `node --version` | 24.0.0 | none (precondition, D7) |
| rustup | `rustup --version` | 1.28.0 | `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs \| sh -s -- -y --no-modify-path --default-toolchain none` |
| rust toolchain | `rustc --version` in `wasm-kernel/` | channel from toolchain file | `rustup toolchain install` (cwd `wasm-kernel/`) |
| wasm32 target | `rustup target list --installed` | present | `rustup target add wasm32-unknown-unknown` (cwd `wasm-kernel/`) |
| wasm-pack | `wasm-pack --version` | 0.13.1 | `cargo install wasm-pack --locked` |
| Playwright Chromium | `npx playwright --version` and browser path check | matches `playwright` devDependency | `npx playwright install chromium` (CI adds `--with-deps`) |

Tool probes look in `PATH` and in `$CARGO_HOME/bin` (default `~/.cargo/bin`). The scripts call binaries by absolute path, so a fresh install works in the same process without a new shell.

Pure functions, unit- and property-tested:

- `parseVersion(text, regex) → {major, minor, patch} | null`
- `compareVersions(a, b) → -1 | 0 | 1`
- `evaluateTool(spec, probeResult) → {name, present, version, satisfies}`
- `planInstall(statuses, specs) → InstallStep[]`: missing or unsatisfied tools in dependency order. Satisfied tools produce no steps.

**`scripts/toolchain/doctor.js`** (`npm run toolchain:doctor`) only runs probes. It prints one line per tool and exits 1 with the install command of each failing tool, or exits 0 (Req 2).

**`scripts/toolchain/bootstrap.js`** (`npm run toolchain:install`, also called by `scripts/bootstrap.sh`) runs the doctor probes, executes `planInstall` steps one at a time with `stdio: 'inherit'` and no TTY, re-probes, and prints the final table. If a step fails it prints the tool name and the failed command and exits 1 (Req 1.5). After installing rustup it prints `export PATH="$HOME/.cargo/bin:$PATH"` (Req 1.6). Idempotence (Req 1.7) follows from `planInstall` returning no steps for satisfied tools.

`scripts/setup.js` (the `postinstall` hook) stays unchanged. Installing Rust from `npm install` would surprise users and break offline installs.

### 2. Check_Command (Req 3, 4.3)

**`scripts/check.js`** (`npm run check [stage ...] [--quick]`)

```js
/** @typedef {{ name: string, deps: string[], cmd: (opts: CheckOpts) => string[] }} StageDef */
export const STAGES = [
  { name: 'doctor',    deps: [],         cmd: () => ['node', 'scripts/toolchain/doctor.js'] },
  { name: 'wasm',      deps: ['doctor'], cmd: () => ['node', 'scripts/build-wasm.js'] },
  { name: 'cli',       deps: ['doctor'], cmd: () => ['cargo', 'build', '--release', '--features', 'cli', '--bin', 'qas_sim', '--manifest-path', 'wasm-kernel/Cargo.toml'] },
  { name: 'rust-test', deps: ['doctor'], cmd: () => ['cargo', 'test', '--release', '--features', 'cli', '--manifest-path', 'wasm-kernel/Cargo.toml'] },
  { name: 'spec',      deps: ['doctor'], cmd: () => ['node', 'scripts/spec.js', 'all'] },
  { name: 'node',      deps: ['doctor'], cmd: () => ['node', 'scripts/test.js', 'node'] },
  { name: 'browser',   deps: ['wasm'],   cmd: () => ['node', 'scripts/test.js', 'browser'] },
  { name: 'sweep',     deps: ['cli'],    cmd: () => ['node', 'scripts/sweep/smoke.js'] },
  { name: 'validate',  deps: ['cli'],    cmd: (o) => ['node', 'scripts/validate.js', '--json-out', '.check/validate.json', ...(o.quick ? ['--gates-only'] : [])] },
];
```

**`scripts/check/plan.js`** (pure):

- `selectStages(requested, STAGES) → string[]`: the dependency closure of the requested names, in STAGES order. An empty request selects all stages (Req 3.9).
- `nextStatus(stage, results) → 'run' | 'skipped'`: `skipped` if any dependency is `failed` or `skipped`.

**`scripts/check/run.js`** spawns each stage with `shell: false`, `stdin: 'ignore'`, `CI=1`, and `FORCE_COLOR=0`. It tees output to the console and keeps a 50-line ring buffer per stage. Every command above is single-execution: no `--watch`, no server (Req 3.2).

**`scripts/check/report.js`** writes `.check/report.json` (the Check_Report, Req 3.7) and prints the summary table (Req 3.8). It also appends `{runId, targetResults}` to `.check/history.json`, which the Validation_Suite reads for promotion candidates (Req 12.11). `.check/` is added to `.gitignore` (Req 3.11).

**`scripts/lib/findTests.js`** holds the `findTests` function moved out of `scripts/test.js`. `scripts/test.js` imports it, so CI and local runs discover the same node test files (Req 4.3).

### 3. CI workflow (Req 4)

`.github/workflows/spec.yml` becomes:

```yaml
steps:
  - uses: actions/checkout@v6
  - uses: actions/setup-node@v6
    with: { node-version: 24, cache: npm }
  - uses: actions/cache@v4
    with:
      path: |
        ~/.cargo/bin
        ~/.cargo/registry
        ~/.rustup
        wasm-kernel/target
      key: rust-${{ runner.os }}-${{ hashFiles('wasm-kernel/rust-toolchain.toml', 'wasm-kernel/Cargo.toml') }}
  - run: sh scripts/bootstrap.sh --ci          # adds --with-deps for Playwright
  - run: echo "$HOME/.cargo/bin" >> "$GITHUB_PATH"
  - run: npm ci
  - run: npm run check
  - uses: actions/upload-artifact@v4
    if: always()
    with: { name: check-report, path: .check/ }
```

### 4. Validation_Suite (Req 6, 7, 12, 17, 19, 21)

`scripts/validate.js` becomes a short entry point. The logic moves to `scripts/validate/`, with each file ≤ 150 lines:

| Module | Responsibility |
|---|---|
| `harness.js` | Re-exports `buildCli()` and `runSim(args) → {code, stdout, stderr}` from `scripts/lib/cli.js`, which builds once (Req 7.7) and spawns `wasm-kernel/target/release/qas_sim`. A non-zero code yields a failed result whose detail contains stderr (Req 7.6). |
| `parse.js` | `parseTSV`, `parseAtoms`, `parseBondSummary`, `parseTransitions`, moved from today's file and extended. |
| `registry.js` | `test({id, kind: 'gate' \| 'target', run})` or `test({id, kind, matrix: MatrixBlock[], check(rows)})`; CLI parsing for ids, `--json`, `--json-out`, `--gates-only`, `--config`, `--seeds`; exit-code rule (Req 7.1–7.5). Before running, it collects the `matrix` blocks of every selected test, runs them as one Matrix_Sweep through `runMatrix`, and passes each test the Matrix_Rows of its own blocks (Req 22.29). |
| `matrixTests.js` | Helpers that build Matrix_Blocks for a test (`block(id, axes, {output, detail})`) and select rows by block id. |
| `thresholds.js` | One object per threshold `{test, key, value, baseline40a8639, direction}`. The `baseline40a8639` value is frozen. |
| `tests/baseline.js` | T1–T5, T7–T11, unchanged logic, run through the harness. Each test is split into `args` and a pure `check(stdout, stderr)`, so the same check runs on a single-run output or on the `output` detail of a Matrix_Row (seed sweep, Fidelity_Report). |
| `tests/experiments.js` | T6 (gate, `argon_water`), T12–T14, T17–T21. |
| `tests/thermo.js` | T15 energy drift with γ = 0, T16 thermostat mean temperature. |
| `tests/parity.js` | P1 catalog parity, P2 CLI determinism, P3 wasm/CLI initial-state parity (all gate). |
| `tests/perf.js` | T22 `water_cluster --bench`. |
| `tests/realism.js` | T23 water geometry, `BOND_TABLE` audit (Req 21), seed sweep (Req 19.11). |
| `metrics.js` | Pure metric functions: angle statistics, nearest-neighbour mean, RDF, MSD diffusion, KS statistic, relative error, Fidelity_Score, Realism_Gain. |
| `fidelity.js` | `npm run fidelity -- --item <key> --baseline <cfg> --candidate <cfg>` writes `docs/fidelity/<item>-<yyyymmdd>.md` and a `.json` sidecar (Req 19.3, 19.10, 20.4). |
| `promotion.js` | Reads `.check/history.json`; a Target_Test that passed in the last 3 runs is listed as a promotion candidate (Req 12.11). |

New tests (all Target_Tests unless marked):

| Id | Scene / args | Metric and pass rule |
|---|---|---|
| T6 (gate) | `argon_water 300 --bath 298 --bonds` | reported bonds involving an Ar slot = 0 |
| T12 | `peroxide_decomp 1500 --bath 450 --events` | ≥ 1 O–O `BROKEN` event |
| T13 | `nacl_water 500 --bath 298 --atoms` | d(Na,Cl) at the final frame > d at frame 0 |
| T14 | `argon_cluster 1500 --bath 77 --atoms` | mean Ar–Ar nearest-neighbour distance, final < frame 0 |
| T15 | `water_cluster 1000 --gamma 0 --obs` | max \|E(t) − E(0)\| / \|E(0)\| ≤ 0.02 |
| T16 | `water_cluster 600 --bath 298 --obs` | mean T over frames 200–600 within 15% of T_bath |
| T17 | `methane_burn 3000 --spark --bonds` | report C–O, O–H counts; C–O ≥ 1 |
| T18 | `neutralization 1500 --bonds --molecules` | H₂O count ≥ 1 |
| T19 | `sodium_water 1500 --spark --bonds` | Na–O ≥ 1 |
| T20 | `hf_water 500 --bath 298 --bonds` | report H–F and H–O; every F bonded to ≤ 1 H |
| T21 | `knallgas 3000 --spark --reaction` | report O–H count against target 8; pass if O–H = 8 |
| T22 | `water_cluster 500 --bench` | mean ms per frame ≤ 4 |
| T23 | `water_cluster 500 --bath 298 --atoms` | mean O–H length and H–O–H angle, error versus Reference_Dataset |
| T24 | `knallgas` and `knallgas_3d`, 3000 frames, `--spark`, `seed=+0..+5` (task 24) | `products` H2O ≥ 50% of the stoichiometric maximum (≥ 4 of 8 for `knallgas`) at frames 2500–3000; Target_Test, expected to fail until the 24.4 presets are folded; also checked in the browser path via `scripts/parity/knallgas.js` |

The `--molecules` flag prints the connected components of the reported-bond graph as formulas. It reuses the graph rule of `moleculeDetector.js` and does not change that file. The same formula function (`src/bin/qas_sim/molecules.rs`) fills the `products` field of every Matrix_Row.

T6 and the Target_Tests T12–T21 and T23 declare their runs as Matrix_Blocks instead of spawning `qas_sim` themselves (Req 22.29). Each row of the table above becomes one Matrix_Block with single-value axes (for example T12 is `{scene: [peroxide_decomp], frames: [1500], bath: [450]}`), and the test reads its metric from the Matrix_Row:

| Test | Matrix_Row field used | Detail requested |
|---|---|---|
| T6 | `bonds` entries with an `Ar` element | none |
| T12 | `broken["O-O"]` | none |
| T13, T14 | frame-0 and final positions | `atoms` |
| T15 | `etot_drift_max` | none |
| T16 | `t_mean_k` over the block's `obs_window: [200, 600]` | none |
| T17, T19 | `formed["C-O"]`, `formed["O-H"]`, `bonds["Na-O"]` | none |
| T18 | `products["H2O"]` | none |
| T20 | `bonds["F-H"]`, `bonds["H-O"]`, per-F H count from the bond list | `bond_list` |
| T21 | `bonds["H-O"]` | none |
| T23 | mean O–H length and H–O–H angle from final positions and bond list | `atoms`, `bond_list` |

T22 stays a single-process `--bench` run (D8). T15 and T16 read Observables, so their blocks are added after the Observables task fills the `t_*`, `p_*`, and `etot_*` fields.

### 5. CLI_Harness additions (`wasm-kernel/src/bin/qas_sim.rs`)

`qas_sim.rs` is 722 lines. New flag handling goes into `src/bin/qas_sim/` submodules (`args.rs`, `output.rs`, `bench.rs`, `single.rs`, `molecules.rs`, `matrix/`) so that `main` stays readable. The Legacy_Sweeps functions (`par_sweep`, `run_sweep*`, `sweep_*_row`) stay in `qas_sim.rs` unchanged.

| Flag | Effect |
|---|---|
| `--config <name>` | Selects a `KernelConfig` preset (Req 19.6, 20.2). |
| `--seed <u64>` | Overrides the scene layout seed (Req 19.11). |
| `--gamma <f>` | Sets γ (T15 uses 0). |
| `--align` | Enables Plane_Alignment; it is off by default in the CLI (Req 15.6). |
| `--obs` | Appends the columns `T_K P_bar ke_kj pe_kj etot_kj n_trans` to every frame row (Req 11.4). Existing columns keep their names and order, so existing parsers still work. |
| `--trans` | Writes one stderr line `TR\tframe\ti\tj\tbo` per Transition_Pair (Req 9.5). |
| `--events` | Writes one stderr line `EV\tframe\ti\tj\tFORMED\|BROKEN` per bond event. |
| `--bench` | Times each `step_frame` with `std::time::Instant`; prints `bench mean_ms=… p95_ms=…` (Req 17.1). |
| `--dump-init` | Prints the frame-0 state as JSON with full f64 precision (used by P3, Req 8.3). |
| `--list-scenes` | Prints Scene_Catalog ids as JSON (used by P1, Req 8.1–8.2). |
| `--morse <f>`, `--spark-at <frame>`, `--photon <kJ/mol>` | Single-run equivalents of the `morse`, `spark`, and `photon` Matrix_Axes, so every Matrix_Cell has an equivalent single run (Req 22.16). `--spark-at` implies `--spark`; `--photon` selects the photolysis ignition mode with that energy. |
| `--state-hash` | Writes `HASH\t<16 hex digits>` to stderr: FNV-1a 64 over the little-endian bytes of the final positions, velocities, and element ids of active slots. |
| `--matrix <axis>=<values>`, `--matrix-file <path>`, `--matrix-out <prefix>`, `--max-cells <n>`, `--dry-run`, `--no-timing`, `--threads <n>`, `--detail <list>` | Matrix_Sweep options (Req 22); see Component 10. |

### 6. Physics_Kernel modules

**`physics/config.rs`**

```rust
pub enum NbSet { LegacyLB, UffGeometric }
pub enum Backstop { SigmaFrac0325, R0Half }
pub struct KernelConfig {
    pub name: &'static str,
    pub report_on: f64, pub report_off: f64,   // Bond_Reporter thresholds
    pub nb_set: NbSet,                          // G1
    pub backstop: Backstop,                     // G8
    pub conservative_bo: bool,                  // D3, Req 5.7
    pub noble_wall: bool,                       // D3a, Req 10.3
    pub align: bool, pub k_align: f64,          // G6
}
pub const PRESETS: &[KernelConfig] = &[ /* baseline, report-055-025, uff-geometric, conservative-bo, noble-wall, ... */ ];
pub fn find_config(name: &str) -> Option<&'static KernelConfig>;
```

`baseline` reproduces commit `40a8639` behaviour except for the refactors that are exact by algebra (G3 split) or by construction (G11 bitset). The G4 smooth weighting and the G7 inner restoring force change forces, so they ship as presets first. They become part of `baseline` only after the Baseline_Tests pass with them (Req 6.2). Neither is a Protected_Item, so a Fidelity_Report is not required for them.

**`physics/pair.rs`** (pure functions with no `State` access; Req 5, 10):

```rust
pub fn morse_split(r: f64, de: f64, r0: f64, al_pm: f64, bo_s: f64, scale: f64) -> (f64, f64); // (pauli, covalent)
pub fn morse_energy(r: f64, de: f64, r0: f64, al_pm: f64, bo_s: f64) -> f64;
pub fn morse_force_conservative(r: f64, de: f64, r0: f64, al_pm: f64) -> f64;           // D3
pub fn lj_mix(set: NbSet, a: &ElParams, b: &ElParams) -> (f64 /*sig or x*/, f64 /*eps*/);
pub fn lj_weight(bo: f64, excluded: bool) -> f64;                                         // G4
pub fn lj_force(r: f64, sig: f64, eps: f64) -> f64;  pub fn lj_energy(r: f64, sig: f64, eps: f64) -> f64;
pub fn coulomb_force(r2: f64, qi: f64, qj: f64) -> f64; pub fn coulomb_energy(r2: f64, qi: f64, qj: f64) -> f64;
pub fn angle_forces(a: [f64;3], b: [f64;3], c: [f64;3], p: &AngleParams) -> [[f64;3];3];
```

`forces.rs` calls these functions. The `F_MAX` clamp stays at the call site so that the pure functions can be tested against finite differences without the clamp. `forces.rs` selects `morse_force_conservative` when `cfg.conservative_bo` is set and the `morse_split` sum otherwise (D3). For pairs in which either atom has max valency 0, `forces.rs` applies the `morse_split` Pauli term with covalent attraction 0 when `cfg.noble_wall` is set (Req 10.3), and zero Morse force otherwise, which is today's behaviour and the `baseline` default (Req 10.11). Both `conservative_bo` and `noble_wall` are `false` in `baseline` until their Fidelity_Reports accept them (D3, D3a).

**Non-bonded sets (G1, Req 20).** `wasm_set_element_table` and the CLI element table gain two fields per element, `uffX1` (pm) and `uffD1` (kcal/mol, converted to kJ/mol ×4.184 when loaded). `EL_STRIDE` grows from 6 to 8. `UffGeometric` uses `x_ij = √(x_i·x_j)` as the LJ minimum distance (σ_ij = x_ij / 2^{1/6}) and `ε_ij = √(D_i·D_j)`. `uffX1` and `uffD1` already exist in `src/data/elements.js`, so the bridge only has to send them (Req 20.2).

**`physics/report.rs`** (Bond_Reporter, Req 9). It moves `compute_bond_list` out of `bonds.rs` and reads `cfg.report_on/off`. Each candidate pair has a reported flag in a bitset. If the flag is off and BO > ON, the reporter sets it and emits FORMED. If the flag is on and BO < OFF, it clears it and emits BROKEN. Pairs that are not reported and have OFF ≤ BO ≤ ON go into `st.transitions` (capacity `MAX_TRANSITIONS = 512`, stride 3: i, j, BO). The reporter writes only `bonds`, `events`, and `transitions`; force code never reads them (Req 9.6). The pure core is `fn report_step(prev: bool, bo: f64, on: f64, off: f64) -> (bool, Option<Event>)`. Today `apply_plasma_break` (`integrator.rs:153`) pushes its own `-1` event, which can produce two BROKEN events in a row for one pair. The design routes it through `report::force_break(st, i, j)`, which emits BROKEN only if the pair is currently reported and then clears the flag (Req 9.7).

**`physics/observables.rs`** (Req 11).

- KE = Σ ½·m·v². With m in amu and v in pm/fs, the result is in kJ/mol directly.
- T = 2·KE / ((3N − 3)·R_GAS), with N the number of active atoms. T = 0 when N ≤ 1.
- PE is the sum of Morse, LJ, Coulomb, angle, LEPS, and overcoordination energies, accumulated on the last substep only.
- Virial W = Σ_pairs r_ij·f_ij, accumulated in the pair loop and in the three-body terms (as Σ_k (r_k − r_B)·F_k with minimum-image vectors).
- P = (2·KE + W) / (3V). V = width·height·depth. The conversion is 1 kJ/mol/pm³ = 1.66054 × 10¹⁰ bar. When `depth_pm == 0` (no z periodicity), P is NaN.
- `st.obs: [f64; 8]` = `[frame, T, P_bar, KE, PE, E_tot, n_trans, n_bonds]`.

Exports: `obs_ptr() -> *const f64`, `transitions_ptr() -> *const f64`, `transitions_len() -> u32`.

**`physics/align.rs`** (Req 15, G6). Clusters are the connected components of the reported-bond graph, found with a preallocated union-find. For each cluster with ≥ 3 atoms:

1. Compute the mass-weighted covariance C about the centre of mass.
2. Find the eigenvalues λ₁ ≥ λ₂ ≥ λ_min and normal n (the λ_min eigenvector) with a fixed 3×3 cyclic Jacobi solve (8 sweeps, no allocation).
3. η = 1 − 2λ_min/(λ₁ + λ₂); θ = min(k_align·η·|n × ẑ|·DT, θ_max) about the axis n × ẑ.
4. Rotate positions (relative to the centre of mass) and velocities by θ (Rodrigues).

For an ideal tetrahedron C is isotropic, so η = 0 (Req 15.4).

**Volume rescale (Req 14.3).** `wasm_set_volume_scale(sx, sy, sz)` multiplies `width_pm`, `height_pm`, `depth_pm` and every coordinate by the same per-axis factors. z is stored centred on 0, so z·s_z preserves the fractional coordinate (z + d/2)/d. The cell list is rebuilt on the next frame.

**Allocation-free frame (Req 17.3).** `State.scratch` holds `pair_list` (capacity N_max·(N_max−1)/2 pairs, allocated at `State::new`), `bo_sum`, the exclusion bitset words, union-find arrays, and cluster index buffers. Hot paths call `clear()` and `push()` within capacity only.

**Cross-target determinism (Req 8.3).** `layout.rs` and `types.rs::normal` call `libm::{log, cos, sqrt, exp}` instead of the std methods, so native and wasm32 builds use the same implementation and produce bit-identical initial states.

### 7. Scenes (Req 12.1, 13.1, 19.2)

New `SceneDef`s in `scenes.rs`, each with a matching `experimentCatalog.js` entry:

| id | Content | Use |
|---|---|---|
| `argon_water` | `water_cluster` layout plus 8 Ar placed by `grid_fill` in free cells | T6 gate |
| `argon_cluster` | 64 Ar, random fill at gas density, 298 K default | T14 (bath 77 K) |
| `water_liquid` | 128 H₂O in a 1564 pm cube (0.997 g/cm³), γ = 0.05 | RDF, diffusion, T23 under the Fidelity_Report; tag `reference` |
| `knallgas_3d` | ≥ 64 H₂ + 32 O₂ in a cubic box, side a multiple of 800 pm (avoids G18), stoichiometric gas density and heat removal set in task 24.3; `expected_products: H2O` | T24, P1–P4; the 24-atom `knallgas` scene and its seed stay unchanged |

Existing `grid_fill` seeds stay as they are (Req 6.3).

### 8. Browser (Req 13, 14, 16)

| Module | Change |
|---|---|
| `src/sim/wasmBridge.js` | Split before editing: `wasmBridgeScene.js` (load, rehydrate), `wasmBridgeAtoms.js` (add/remove/drag/impulse), `wasmBridgeControls.js` (bath, γ, volume, config, align, step), `wasmBridgeViews.js` (cached `Float64Array` views over `memory.buffer` for Observables and Transition_Pairs, recreated only when `memory.buffer` changes after growth, Req 11.5). `wasmBridge.js` re-exports them for existing importers. |
| `src/components/molecules/physics-controls/` | Sliders for bath T (K), γ (fs⁻¹, shown with unit, Req 14.2), and volume scale; a step button (enabled while paused; one `step_frame` call, Req 14.5); a Plane_Alignment toggle (Req 15.5). Changes go to the kernel before the next `requestAnimationFrame` tick (Req 14.1). |
| `src/components/molecules/thermo-readout/` | T, P, E_tot text, throttled to a 250 ms refresh (4 per second, Req 14.6). |
| `src/components/molecules/thermo-plot/` | Canvas plot of the last 300 frames of T and E_tot from a `Float64Array(300)` ring buffer (Req 14.7). |
| `src/sim/rendererTransition.js` | Dashed line with opacity `clamp((BO − OFF)/(ON − OFF), 0, 1)` per Transition_Pair (Req 16.1). Solid reported bonds stay in the existing path (Req 16.2). `renderer.js` is split below 150 lines when its draw loop gains the call. |
| `src/sim/ehtSolver.js` + new `ehtLowdin.js` | Cluster BFS adds Transition_Pair edges (Req 16.3). The bond index is W_AB = Σ_{μ∈A,ν∈B} (S^{1/2} P S^{1/2})²_{μν} through a Jacobi eigendecomposition of S (Req 16.4). |
| `src/sim/experimentHud.js` | Shows the count of each `expected_products` entry and the highest verdict reached so far (Req 13.4). |
| `src/pages/sandbox/sandboxEventsField.js` | Audit drag handling: positions change only through `wasm_set_drag` (Req 14.8). The file is 395 lines and is split if edited. |

Reset (Req 14.9) calls `wasm_load_scene(id)`, which reloads the scene with its catalog seed.

### Sim/render decoupling (task 24.7)
The simulation and its rendering are independent except through user events. `src/sim/simWorker.js` runs the Wasm kernel in a Web Worker with its own stepping loop (continuous, target rate or speed multiplier, pause, single-step); it never waits on rendering. The step sequence depends only on scene, seed, preset and timestamped user events, so it equals the CLI sequence (P4 parity is checked on the worker path).
- **Snapshots:** the worker publishes positions, elements, reported bonds, Transition_Pairs, Observables, frame number and event/product counts at a bounded rate into a SharedArrayBuffer double/triple buffer with a sequence counter. This needs COOP/COEP headers from `src/server.js`. Without cross-origin isolation it posts transferable ArrayBuffers instead. The renderer's rAF reads only the latest complete snapshot, so a slow render drops frames and the sim keeps its rate.
- **Events:** `simClient.js` is the only main-thread API. Drag, spark, impulse, add/remove atom, bath, γ, volume, preset, align, reset/load, pause/step/speed are messages applied by the worker at frame boundaries. It replaces direct kernel calls in `wasmBridge*.js`, `sandboxEventsField.js`, `experiments.js` and `physics.js`. Controls, thermo readout/plot, HUD, histogram and EHT read snapshots; the EHT solver runs off the main thread on a throttle.
- **Renderer:** a 3D perspective or 2D orthographic view over the snapshot, with locality culling (minimum-image wrapping) and LOD (full, no labels/dashes, points, skipped) from the pure function `src/sim/renderCull.js`, so cost is bounded by what is visible.
- **UI:** `physics-controls` gains a preset dropdown (from `wasm_list_configs()` over `PRESETS`), a sim-speed control and sim fps vs render fps; the HUD shows the active preset.

### 9. Reference_Dataset and Fidelity_Report (Req 19–21)

**`reference/realism.v1.json`** (versioned; a new version is a new file). Initial entries and sources:

| Quantity | Value | Source |
|---|---|---|
| H₂O r_e(O–H) | 95.78 pm ± 0.05 | Hoy & Bunker, J. Mol. Spectrosc. 74, 1 (1979); [NIST CCCBDB](https://cccbdb.nist.gov/) |
| H₂O θ_e(H–O–H) | 104.48° ± 0.1 | same |
| Diatomic D_e, r_e, ω_e for each `BOND_TABLE` pair | per pair | Huber & Herzberg via the [NIST Chemistry WebBook](https://webbook.nist.gov/chemistry/); polyatomic bond values from [NIST CCCBDB](https://cccbdb.nist.gov/) and Luo, *Comprehensive Handbook of Chemical Bond Energies* (2007) |
| Water O–O RDF first peak, 298 K | 280 pm ± 2 | Skinner et al., J. Chem. Phys. 138, 074506 (2013) |
| Water self-diffusion, 298 K | 2.30 × 10⁻⁹ m²/s ± 0.02 | Mills, J. Phys. Chem. 77, 685 (1973) |
| Ar₂ r_e, well depth | 375.7 pm; 1.191 kJ/mol (99.55 cm⁻¹) | Aziz, J. Chem. Phys. 99, 4518 (1993) |
| Maxwell–Boltzmann speed distribution | analytic, f(v) = 4π(m/2πRT)^{3/2} v² e^{−mv²/2RT} | exact (uncertainty 0) |

Morse `De` is compared with the spectroscopic D_e (the well depth), not the thermochemical D₀. Each entry records which of the two it is.

Fidelity flow:

```mermaid
sequenceDiagram
  participant Dev
  participant F as fidelity.js
  participant S as qas_sim
  participant R as realism.v1.json
  Dev->>F: --item g1 --baseline baseline --candidate uff-geometric
  F->>R: load entries whose affects includes g1
  F->>S: one Matrix_Sweep: preset = [baseline, candidate] × metric scenes and Baseline_Test blocks
  S-->>F: Matrix_Rows (JSONL), split by preset coordinate
  F->>F: errors, Fidelity_Score, Realism_Gain
  F-->>Dev: docs/fidelity/g1-yyyymmdd.md + .json, verdict accept/keep
```

Realism_Gain rule (pure function `realismGain(base, cand)`): `score(cand) < score(base)` and for every metric `err_cand − err_base ≤ 0.05`. Accept means Realism_Gain holds and every Baseline_Test passes for the candidate. Otherwise the baseline stays the default, and failing Baseline_Tests are reported with the old threshold, the measured value, and the contradicting reference entry (Req 19.7). A threshold change is applied only if `UPGRADE_TODO.md` has a matching row in a new "Approved Threshold Updates" table (Req 19.8, 19.9).

Bond-table audit (Req 21.1, 21.2, 21.4): for each pair it computes ω = α·√(2·De/μ) in fs⁻¹ and ν̃ = ω / (2π·2.99792458 × 10⁻⁵ cm/fs) in cm⁻¹. For H–H (α = 1.942 Å⁻¹, De = 432 kJ/mol) this gives ν̃ ≈ 4270 cm⁻¹, against the reference ω_e = 4401 cm⁻¹. An entry is a correction candidate when its error is larger than the reference uncertainty plus 5%.

Seed sweep (Req 19.11, 22.28): for `knallgas`, `h2_f2`, and `methane_burn`, the suite runs one Matrix_Sweep. Each Baseline_Test and Target_Test that uses one of these scenes contributes a Matrix_Block with `seed: ["+0..+5"]`, its own frames and axes, the output flags its `check` parses, and `detail: ["output"]`. The test's pure `check` runs on each row's captured output, and the suite reports per-seed results. That is 3 scenes × 6 seeds × the tests per scene in one process instead of one process per run.

The Fidelity_Report (Req 22.30) builds one Matrix_Spec whose blocks all carry `preset: [<baseline>, <candidate>]`: one block per metric scene and one block per Baseline_Test with `detail: ["output"]`. It splits the rows by the `preset` coordinate to get the two variants.

### 10. Matrix_Sweep (Req 22)

**Module layout** (`wasm-kernel/src/bin/qas_sim/`):

| File | Responsibility |
|---|---|
| `single.rs` | `pub struct RunParams { scene, preset, seed, bath, gamma, morse, spark: Option<u64>, photon: Option<f64>, frames, output: OutputFlags }` and `pub fn run_single(p: &RunParams, out: &mut dyn Write, err: &mut dyn Write, probe: &mut CellProbe) -> Result<(), String>`. `main`'s single-run path parses flags into `RunParams` and calls it with `stdout`/`stderr`. `CellProbe` collects the per-frame values the Matrix_Row needs (KE ratio, T, P, E_tot, frame times, events by pair) without changing what is printed. |
| `molecules.rs` | `formulas(st) -> BTreeMap<String, u32>` from connected components of the reported-bond graph, Hill order (C, H, then alphabetical), using the `moleculeDetector.js` graph rule. |
| `matrix/spec.rs` | `Axis` enum (canonical order: Scene, Preset, Seed, Bath, Gamma, Morse, Spark, Photon, Frames), `AxisValues`, `MatrixBlock { id, axes, output, detail, obs_window }`, `MatrixSpec { name, blocks }`. `parse_axis_arg("seed=+0..+5")`, `MatrixSpec::from_json`, `MatrixSpec::to_json`, `validate(&spec)`, `expand(&spec) -> Vec<Cell>`. Pure; no `State`. |
| `matrix/run.rs` | `run_matrix(spec, opts) -> (Vec<Row>, exit_code)`. Builds a Rayon pool (`--threads` or `RAYON_NUM_THREADS`), maps cells through `catch_unwind(|| run_cell(cell))`, then sorts by `Cell_Coordinates`. |
| `matrix/row.rs` | `Row` struct, `Row::from_probe`, `write_csv_header(cols)`, `row_to_csv`, `row_to_jsonl`, and the column union for pair-type maps. |

**Axis grammar** (Req 22.2, 22.3):

```text
matrix-arg := axis "=" values
values     := item ("," item)*
item       := range | offset-range | value
range      := int ".." int                 # inclusive, a ≤ b
offset-range := "+" int ".." "+" int       # seed only, offsets from catalog seed
value      := int | float | "+" int | "off" | ident
```

Value types per axis: `scene`, `preset` → ident checked against `SCENES` and `PRESETS`; `seed` → u64 or `+k`; `bath`, `gamma`, `morse`, `photon` → finite f64 (`bath` ≥ 0, `gamma` ≥ 0, `morse` > 0, `photon` > 0); `spark` → u64 or `off`; `frames` → u64 ≥ 1. Floats are printed with Rust's shortest round-trip `{}` format, so `to_json(from_json(x))` is stable (Req 22.22).

**Matrix file** (`--matrix-file`, Req 22.4):

```json
{ "name": "targets",
  "blocks": [
    { "id": "T12", "axes": { "scene": ["peroxide_decomp"], "frames": [1500], "bath": [450] },
      "output": ["events"] },
    { "id": "seed-knallgas-T2", "axes": { "scene": ["knallgas"], "frames": [3000],
      "seed": ["+0..+5"], "spark": [10] }, "output": ["reaction"], "detail": ["output"] },
    { "id": "T16", "axes": { "scene": ["water_cluster"], "frames": [600], "bath": [298] },
      "obs_window": [200, 600] } ] }
```

`--matrix` options build one block with id `cli`. Output flags given on the command line (`--bonds`, `--events`, `--reaction`, `--obs`, ...) and `--detail` apply to that block. Missing axes take the defaults of Req 22.5. Axis values may be JSON numbers or strings; ranges are strings.

**Execution** (Req 22.8–22.12, 22.14):

1. Parse and `validate`; on error print `matrix: axis '<name>': <reason>; valid: <list>` and exit 1 (Req 22.6). Reject Legacy_Sweeps flags together with matrix flags (Req 22.7).
2. `expand` computes the cells; print `matrix cells=<n> cap=<cap> blocks=<k> threads=<t>` to stderr (Req 22.8). Exit 1 if n > cap (Req 22.9, 22.10). `--dry-run` prints one line per cell and exits 0 (Req 22.11).
3. `cells.par_iter().map(run_cell)`. `run_cell` creates a fresh `State`, applies the cell's preset, seed, and parameters, and calls `run_single` with `Vec<u8>` sinks and a `CellProbe`. The thermostat RNG is seeded from the cell's layout seed, so no value depends on another cell or on the thread.
4. Rows are sorted by `(block_index, axis_indices…)` as integers before writing (Req 22.15). Float values are never compared for ordering.

Determinism argument: a cell's computation reads only its own `State` and its `Cell` value; Rayon changes which thread runs a cell, not the instructions it executes, and each cell is single-threaded inside. The only nondeterministic values are wall-clock frame times, which are excluded from the Deterministic_Columns and blanked by `--no-timing` (Req 22.14, 22.24).

**Per-cell metrics** (Req 22.17). With KE ratio = KE/KE_target per frame (the existing `ke_ratio` column):

| Field | Definition |
|---|---|
| `ke_ratio_final`, `ke_ratio_mean` | last frame; mean over all frames |
| `t_final_k`, `t_mean_k` | Observables T at the last frame; mean over `obs_window` (default all frames) |
| `p_mean_bar` | mean Observables P over `obs_window` |
| `etot0_kj`, `etot_final_kj`, `etot_drift_max` | E_tot at frame 0 and last frame; max over frames of \|E(t) − E(0)\| / \|E(0)\| |
| `bonds` | map `"A-B"` (elements in alphabetical order) → final reported-bond count |
| `formed`, `broken` | map `"A-B"` → bond event counts over the run |
| `products` | map formula → count at the last frame (`molecules.rs`) |
| `frame_ms_mean`, `frame_ms_p95` | wall-clock per frame; empty under `--no-timing` |
| `spark_fired` | whether the spark frame was < frames |
| `state_hash` | same FNV-1a 64 as `--state-hash` |
| `overflow` | Observables overflow counter at the end |
| `status`, `error` | `ok` or `error` with the panic or `Err` message (Req 22.23) |

Until the Observables task lands, `t_*`, `p_*`, and `etot_*` are written as empty values; the CSV header does not change when they are filled.

**Output** (Req 22.18–22.20). CSV columns: `block, cell, i_scene … i_frames` (Cell_Coordinates), `scene, preset, seed, bath, gamma, morse, spark, photon, frames` (effective values), the scalar metrics in the table order, then one column per pair type for `bonds.*`, `formed.*`, `broken.*` (union over all rows, sorted), and `products` as `H2O:4;H2:1` sorted by formula. JSONL: one object per row with the same scalar fields, nested maps, and the requested `detail` items (`output: {stdout, stderr}`, `atoms: {init, final}`, `bond_list`). Without `--matrix-out` the CSV goes to stdout.

**Node side** (`scripts/`):

| File | Responsibility |
|---|---|
| `scripts/lib/cli.js` | `buildCli()` (once per process, memoised) and `runSim(args, {env})`. Shared by the Sweep_Runner and the Validation_Suite harness. |
| `scripts/sweep/run.js` | `runMatrix(spec, {name, maxCells, threads, noTiming}) → {rows, csvPath, jsonlPath, code}`: writes the spec to `.check/sweeps/<name>-<ts>.matrix.json`, runs `qas_sim --matrix-file … --matrix-out .check/sweeps/<name>-<ts>`, parses the JSONL. |
| `scripts/sweep/parse.js` | `parseJsonl(text)`, `parseCsv(text)`, `outputPaths(name, date)` (UTC `YYYYMMDDTHHMMSSZ`). |
| `scripts/sweep.js` | `npm run sweep -- [--name n] [--matrix-file f] [--matrix a=v ...] [qas_sim flags]`: builds once, forwards arguments, prints the cell count and both paths, exits with the CLI exit code (Req 22.26, 22.27). |
| `scripts/sweep/smoke.js` | The `sweep` Check_Stage: `scene=knallgas preset=baseline,legacy-40a8639 seed=+0,+1 frames=40 --no-timing` run with `RAYON_NUM_THREADS=1` and with the default; asserts 4 rows, unique Cell_Coordinates, identical files; also asserts `--max-cells 3` exits 1 with no output file (Req 22.31–22.33). |

```mermaid
sequenceDiagram
  participant N as runMatrix / npm run sweep
  participant Q as qas_sim (one process)
  participant P as Rayon pool
  N->>N: buildCli() once
  N->>Q: --matrix-file spec.json --matrix-out prefix
  Q->>Q: parse, validate, expand, cap check
  Q-->>N: stderr: matrix cells=n cap=512
  Q->>P: par_iter(cells).map(run_cell)
  P-->>Q: rows (any order)
  Q->>Q: sort by Cell_Coordinates, write CSV + JSONL
  Q-->>N: exit 0 or 1
  N->>N: parse JSONL, return rows
```

**Legacy_Sweeps protection** (Req 22.25). The golden capture adds fixture scenes `wasm-kernel/tests/fixtures/legacy_knallgas.json` and `legacy_water.json` (in the `LegacyScene` schema, since the repository has none) and records `--sweep` (200 frames, water) and `--sweep-spark`, `--sweep-morse`, `--sweep-photon` (200 frames, knallgas) outputs in `wasm-kernel/tests/golden/`. Once `--config` exists, these entries run with `--config legacy-40a8639` so later default changes do not move them.

## Data Models

### Check_Report (`.check/report.json`)

```json
{
  "version": 1, "startedAt": "ISO-8601", "durationS": 312.4, "ok": false,
  "options": { "stages": ["all"], "quick": false },
  "stages": [
    { "name": "doctor", "status": "passed", "durationS": 0.8 },
    { "name": "cli", "status": "failed", "durationS": 41.2, "tail": ["...last 50 lines..."] },
    { "name": "validate", "status": "skipped", "durationS": 0, "skippedBecause": "cli" }
  ]
}
```

### Validation output (`--json`)

```json
{ "config": "baseline", "results": [
  { "id": "T6", "kind": "gate", "pass": true,
    "metrics": { "ar_bonds": 0 }, "expected": { "ar_bonds": "== 0" }, "detail": "" } ],
  "gates": { "passed": 12, "failed": 0 }, "targets": { "passed": 5, "failed": 7 },
  "promotionCandidates": ["T16"] }
```

### Threshold record (`scripts/validate/thresholds.js`)

```js
/** @typedef {{ test: string, key: string, value: number, baseline40a8639: number,
 *              direction: 'min' | 'max' | 'eq', approval?: string }} Threshold */
```

`direction: 'min'` means the metric must be ≥ value, so "stricter" means a larger value. `'max'` is the reverse; `'eq'` allows no change.

### Reference entry (`reference/realism.v1.json`)

```json
{ "id": "h2o.r_oh", "quantity": "bond_length", "species": "H2O", "pair": "O-H",
  "value": 95.78, "unit": "pm", "uncertainty": 0.05, "kind": "r_e",
  "source": { "citation": "Hoy & Bunker 1979", "url": "https://cccbdb.nist.gov/" },
  "affects": ["bond_table", "nb_set"] }
```

### Fidelity_Report sidecar

```json
{ "item": "g1", "baseline": "baseline", "candidate": "uff-geometric",
  "metrics": [ { "ref": "ar2.r_e", "base": 0.12, "cand": 0.01 } ],
  "score": { "base": 0.21, "cand": 0.09 }, "realismGain": true,
  "baselineTests": { "base": "11/11", "cand": "10/11", "failing": ["T2"] },
  "verdict": "keep-baseline", "seedSweep": {} }
```

### Matrix_Row (`.check/sweeps/<name>-<ts>.jsonl`, one object per line)

```json
{ "block": "cli", "cell": 3, "coords": [0, 0, 1, 1, 0, 0, 0, 0, 0, 0],
  "scene": "knallgas", "preset": "legacy-40a8639", "seed": 12, "bath": 298, "gamma": 0.05,
  "morse": 1, "spark": null, "photon": null, "frames": 40,
  "ke_ratio_final": 1.02, "ke_ratio_mean": 0.98, "t_final_k": 301.4, "t_mean_k": 297.9,
  "p_mean_bar": 41.2, "etot0_kj": -812.4, "etot_final_kj": -809.9, "etot_drift_max": 0.004,
  "bonds": { "H-H": 4, "O-O": 2 }, "formed": {}, "broken": {}, "products": { "H2": 4, "O2": 2 },
  "frame_ms_mean": null, "frame_ms_p95": null, "spark_fired": false,
  "state_hash": "9f1c0a2b44e8d613", "overflow": 0, "status": "ok", "error": null }
```

`coords` is the Cell_Coordinates: the block index, then one index per axis in canonical order. A missing optional value is `null` in JSONL and empty in CSV.

### Kernel buffers

| Buffer | Layout | Capacity |
|---|---|---|
| `events` (unchanged) | `[i, j, kind]`, kind 1 = formed, −1 = broken | `MAX_EVENTS = 256` |
| `transitions` (new) | `[i, j, bo]` as f64 | `MAX_TRANSITIONS = 512` |
| `obs` (new) | `[frame, T_K, P_bar, KE, PE, E_tot, n_trans, n_bonds]` | 8 |
| `el_table` | `EL_STRIDE` 6 → 8: adds `uffX1_pm`, `uffD1_kj` | 16 elements |
| `scratch.pair_list` | `(u16, u16)` pairs | N_max·(N_max−1)/2 |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

After property reflection, related criteria were merged: 1.2, 1.3, and 1.7 form one planner property; 3.3–3.6 form one skip-propagation property; 7.4 and 7.5 form one exit-code rule; 9.1–9.3 and 9.7 form one hysteresis-model property; 10.1–10.3 form one Morse-split property; 19.4, 19.5, and 20.6 form one acceptance rule; 6.1 and 19.8 form one threshold rule. Simulation scenarios (Req 6.2, 11.6, 11.7, 12.1–12.10, 17.2, 19.3, 19.11, 20.4, 20.8, 21.3) are integration tests and are not listed here. For the Matrix_Sweep, 22.1, 22.9, 22.10, 22.13, and 22.15 form one expansion property; 22.17, 22.19, and 22.21 form one row round trip; 22.2–22.4, 22.6, and 22.22 form one spec round trip and validation property. Runner wiring and stage behaviour (22.7, 22.8, 22.11, 22.18, 22.20, 22.23, 22.24, 22.26–22.33) are example and integration tests.

### Tooling

### Property 1: Install plan covers exactly the unsatisfied tools and is idempotent

*For any* set of Required_Tool statuses, `planInstall` SHALL return one step for each missing or unsatisfied tool, no step for a satisfied tool, and every step after the steps of the tools it depends on. Applying the plan to a simulated machine and planning again SHALL return an empty plan.

**Validates: Requirements 1.2, 1.3, 1.7**

### Property 2: Version parsing round trip and ordering

*For any* version triple (major, minor, patch) embedded in a tool's version-string format, `parseVersion` SHALL return the same triple, and `compareVersions` SHALL agree with lexicographic comparison of the triples.

**Validates: Requirements 2.1**

### Property 3: Stage selection is the minimal dependency closure

*For any* subset of Check_Stage names, `selectStages` SHALL return a list that contains every requested stage, is closed under dependencies, contains no other stage, and follows the STAGES order. The empty subset SHALL select all stages.

**Validates: Requirements 3.9**

### Property 4: Skip propagation and exit code

*For any* assignment of pass/fail outcomes to the stages that run, a stage SHALL be marked skipped if and only if one of its transitive dependencies failed or was skipped, every other stage SHALL run, and the Check_Command exit code SHALL be non-zero if and only if at least one stage failed or was skipped.

**Validates: Requirements 3.3, 3.4, 3.5, 3.6**

### Property 5: Check_Report round trip with bounded tail

*For any* list of stage results and stage outputs, serializing the Check_Report and parsing it back SHALL produce the same names, statuses, and durations, and each failed stage's `tail` SHALL equal the last min(50, n) lines of its n-line output.

**Validates: Requirements 3.7**

### Property 6: Validation exit code depends on Gate_Tests only

*For any* set of test results with random kinds and pass flags, the Validation_Suite exit code SHALL be 1 if any Gate_Test failed and 0 otherwise. The `--json` output SHALL parse back to the same ids, kinds, pass flags, metrics, and expected values.

**Validates: Requirements 7.3, 7.4, 7.5**

### Property 7: Threshold strictness rule

*For any* threshold record and proposed value, the threshold check SHALL accept the value if and only if it is equal to or stricter than `baseline40a8639` in the record's direction, or an approval row for that test and value exists.

**Validates: Requirements 6.1, 19.8**

### Property 8: Target_Test promotion rule

*For any* run history of a Target_Test, the test SHALL be listed as a promotion candidate if and only if it passed in each of the 3 most recent Check_Command runs.

**Validates: Requirements 12.11**

### Kernel force field

### Property 9: Conservative pair force is the negative gradient of the pair energy

*For any* element pair in the pair table and any distance r with 0 < r < Pair_Cutoff, `morse_force_conservative + lj_force + coulomb_force` SHALL equal −(E(r+h) − E(r−h))/(2h) of the matching energy functions, with the Morse energy including the BO_σ(r) dependence, within a relative tolerance of 1e-4.

**Validates: Requirements 5.2**

### Property 10: σ bond order is bounded and non-increasing

*For any* r0 > 0 and distances 0 ≤ r_a ≤ r_b, `bond_order_sigma` SHALL return values in [0, 1] with BO(r_a) ≥ BO(r_b).

**Validates: Requirements 5.3**

### Property 11: Angle forces sum to zero

*For any* angle triplet A–B–C and parameter set with cos θ in [−0.9999, 0.9999], the three force vectors returned by `angle_forces` SHALL sum to zero within 1e-9 kJ/mol/pm.

**Validates: Requirements 5.4**

### Property 12: Total internal force is zero

*For any* configuration of 2–40 atoms from the element table, with γ = 0, k_iso = 0, no drag, and no boundary step, the sum of all forces after `accumulate_forces` SHALL be zero within 1e-6 kJ/mol/pm per atom.

**Validates: Requirements 5.5**

### Property 13: Potential energy is invariant under rigid motion

*For any* configuration of 2–40 atoms placed far from periodic images, and any rotation and translation, the total potential energy SHALL be unchanged within a relative tolerance of 1e-9.

**Validates: Requirements 5.6**

### Property 14: Morse split equals the combined force, and the Noble_Wall is preset-gated

*For any* pair parameters, distance, and BO_σ, `pauli + covalent` from `morse_split` SHALL equal `2αDe·e^{-u}(e^{-u} − BO_σ)` within a relative tolerance of 1e-12. When either element has max valency 0, the Morse force SHALL be pauli = 2αDe·e^{-2u} with covalent = 0 under the `noble-wall` preset, and SHALL be 0 under the `baseline` preset.

**Validates: Requirements 10.1, 10.2, 10.3, 10.11**

### Property 15: LJ weighting is smooth in BO and the LJ force is continuous in r

*For any* BO value, `lj_weight(bo, false)` SHALL equal clamp(1 − bo, 0, 1). *For any* σ, ε, and distance r inside the cutoff, the weighted LJ force at r and r + δ SHALL differ by at most L·δ for δ → 0, where L is the analytic bound of |dF/dr| on that interval; there SHALL be no jump at any BO threshold.

**Validates: Requirements 10.4, 10.5**

### Property 16: Overcoordination pushes compressed bonded pairs apart

*For any* overcoordinated atom (Δ_i > 0) and bonded neighbour at r < r0, the overcoordination force on the pair SHALL be repulsive (it increases r), and it SHALL be 0 at r = r0 and when Δ_i = 0.

**Validates: Requirements 10.6**

### Property 17: Coulomb with the exclusion bitset equals the bond-scan reference

*For any* configuration of charged atoms, the Coulomb forces computed with `excl_test` SHALL equal the forces computed by a reference implementation that scans the reported bond list for 1-2 pairs, within 1e-12 relative.

**Validates: Requirements 10.9**

### Bond_Reporter

### Property 18: Bond_Reporter matches the hysteresis model and events alternate

*For any* BO time series of a pair and any thresholds 0 < OFF < ON, the reporter's reported flag SHALL equal a reference model that turns on when BO > ON and off when BO < OFF and otherwise keeps its value. The pair's event sequence, including `force_break` calls inserted at random frames, SHALL alternate strictly between FORMED and BROKEN, starting with FORMED.

**Validates: Requirements 9.1, 9.2, 9.3, 9.7**

### Property 19: Transition list is exact

*For any* configuration, the Transition_Pair buffer SHALL contain exactly the unreported pairs with OFF ≤ BO ≤ ON, each with its BO value.

**Validates: Requirements 9.5**

### Property 20: Reporter thresholds do not change forces

*For any* configuration and any two threshold pairs (ON, OFF), the forces after `accumulate_forces` SHALL be bitwise identical.

**Validates: Requirements 9.6**

### Observables and controls

### Property 21: Temperature from kinetic energy

*For any* set of N ≥ 2 active atoms with random masses and velocities, the reported temperature SHALL equal 2·Σ½mv² / ((3N − 3)·R_GAS) within 1e-12 relative.

**Validates: Requirements 11.2**

### Property 22: Virial pressure matches an independent reference

*For any* configuration in a periodic domain, the kernel pressure SHALL equal (2·KE + Σ r_ij·f_ij) / (3V) × 1.66054e10 computed by an independent pairwise reference, within 1e-9 relative. With all interactions disabled, it SHALL equal N·R·T/V in bar.

**Validates: Requirements 11.3**

### Property 23: Volume rescale preserves fractional coordinates

*For any* configuration and positive per-axis scale factors, every atom's fractional coordinates (x/W, y/H, (z + D/2)/D) after `wasm_set_volume_scale` SHALL equal those before within 1e-9.

**Validates: Requirements 14.3, 14.4**

### Property 24: Plot ring buffer keeps the last 300 frames

*For any* sequence of n pushed values, the ring buffer read in order SHALL equal the last min(300, n) values in push order.

**Validates: Requirements 14.7**

### Property 25: Reset is a round trip to the loaded scene

*For any* Scene_Catalog id and any number of frames k in [0, 200], loading the scene, stepping k frames, and resetting SHALL produce a state equal to a fresh load of the same scene.

**Validates: Requirements 14.9**

### Property 26: Highest verdict is a running maximum

*For any* sequence of Experiment_HUD verdicts, the displayed highest verdict SHALL equal the maximum verdict reached so far in the verdict order.

**Validates: Requirements 13.4**

### Property 27: Same scene and seed give identical states across targets and runs

*For any* Scene_Catalog id and seed, the frame-0 positions, velocities, and element assignments from the Wasm_Build SHALL be bitwise equal to those from `qas_sim --dump-init`, and two CLI runs with the same id, seed, and frame count SHALL produce byte-identical output.

**Validates: Requirements 8.3, 8.4**

### Plane_Alignment

### Property 28: Plane_Alignment preserves molecular geometry

*For any* bonded cluster of 3–20 atoms, one Plane_Alignment step SHALL change each bond length and each bond angle by less than 1e-6 relative.

**Validates: Requirements 15.3**

### Property 29: Plane_Alignment turns the normal toward z in proportion to planarity

*For any* cluster, the planarity factor η SHALL lie in [0, 1], the applied angle SHALL equal min(k_align·η·|n × ẑ|·DT, θ_max), and after the step the angle between n and ẑ SHALL be no larger than before.

**Validates: Requirements 15.1, 15.2**

### Property 30: Tetrahedral clusters receive negligible torque

*For any* rotation and uniform scale of an ideal tetrahedral CH₄ geometry, the torque magnitude SHALL be less than 1% of the torque on a planar H₂O cluster with equal total mass and extent at the same tilt.

**Validates: Requirements 15.4**

### Rendering and EHT

### Property 31: Transition opacity is the clamped linear map

*For any* BO and thresholds OFF < ON, the dashed-line opacity SHALL equal clamp((BO − OFF)/(ON − OFF), 0, 1) and SHALL be non-decreasing in BO.

**Validates: Requirements 16.1**

### Property 32: EHT clusters are components of reported plus transition edges

*For any* atom graph with reported and transition edges, the EHT_Solver clusters SHALL equal the connected components of the union of both edge sets.

**Validates: Requirements 16.3**

### Property 33: Löwdin Wiberg bond indices are non-negative

*For any* symmetric positive-definite overlap matrix S and symmetric density matrix P, every bond index computed from S^{1/2}·P·S^{1/2} SHALL be ≥ 0.

**Validates: Requirements 16.4**

### Realism

### Property 34: Fidelity acceptance rule

*For any* pair of Realism_Metric error vectors and Baseline_Test results, the candidate SHALL be accepted if and only if its Fidelity_Score is lower than the baseline's, no single error grows by more than 0.05, and every Baseline_Test passes for the candidate. For the `noble-wall` candidate, T14 SHALL also be required to pass. Otherwise the verdict SHALL be keep-baseline.

**Validates: Requirements 5.8, 5.9, 10.10, 10.11, 19.4, 19.5, 20.6**

### Property 35: Kolmogorov–Smirnov statistic is well formed

*For any* two non-empty samples a and b, `ksTwoSample(a, b)` SHALL lie in [0, 1], equal `ksTwoSample(b, a)`, and equal 0 when a and b contain the same multiset of values.

**Validates: Requirements 19.10**

### Property 36: Fallback configuration reproduces baseline output

*For any* `grid_fill` or explicit scene, seed, and frame count up to 300, running `qas_sim --config baseline` SHALL produce output byte-identical to the golden output recorded from the pre-change kernel for the same scene, seed, and frame count.

**Validates: Requirements 19.13**

### Property 37: UFF geometric mixing

*For any* two elements, the UffGeometric mixed distance and well depth SHALL equal √(x_i·x_j) and √(D_i·D_j) within 1e-12 relative, and the mixing SHALL be symmetric in i and j.

**Validates: Requirements 20.3**

### Property 38: Harmonic frequency formula

*For any* positive α, De, and masses, the audit ω SHALL equal α·√(2·De/μ) with μ = m_i·m_j/(m_i + m_j). Scaling De by k SHALL scale ω by √k.

**Validates: Requirements 21.1**

### Property 39: Correction candidate predicate

*For any* simulated value, reference value, and uncertainty, an entry SHALL be listed as a correction candidate if and only if |sim − ref|/|ref| > uncertainty/|ref| + 0.05.

**Validates: Requirements 21.4**

### Matrix_Sweep

### Property 40: Matrix expansion covers every combination exactly once

*For any* valid Matrix_Spec of 1–4 Matrix_Blocks, each with 1–9 axes of 1–5 values, `expand` SHALL return a number of cells equal to the sum over blocks of the product of the value-list lengths, every combination of value indices in each block SHALL appear exactly once, and the cells sorted for output SHALL be in ascending lexicographic Cell_Coordinates order. *For any* cap below the cell count, the CLI_Harness SHALL run no cell and exit 1.

**Validates: Requirements 22.1, 22.9, 22.10, 22.13, 22.15**

### Property 41: Per-cell results do not depend on thread count or neighbouring cells

*For any* small Matrix_Spec (≤ 8 cells, ≤ 60 frames, scenes and presets drawn from the catalogs, random seeds and parameter values), the Deterministic_Columns of every Matrix_Row SHALL be byte-identical between a run with `RAYON_NUM_THREADS=1` and a run with the default thread count, and between the full matrix and a run of the sub-matrix that contains only that cell.

**Validates: Requirements 22.12, 22.14**

### Property 42: A single-cell matrix equals the equivalent single run

*For any* scene, preset, seed, bath, γ, Morse scale, spark frame, photon energy, and frame count ≤ 100, the `output` detail (stdout and stderr) and `state_hash` of the one-cell Matrix_Sweep SHALL equal the stdout, stderr, and `--state-hash` value of `qas_sim <scene> <frames>` run with the equivalent `--config`, `--seed`, `--bath`, `--gamma`, `--morse`, `--spark-at`, and `--photon` options and `--no-timing`.

**Validates: Requirements 22.5, 22.16**

### Property 43: Legacy_Sweeps output is unchanged

*For any* entry in the Legacy_Sweeps golden manifest, running `qas_sim` with that fixture scene, frame count, and sweep option SHALL produce output byte-identical to the recorded golden output.

**Validates: Requirements 22.25**

### Property 44: Matrix_Row CSV and JSONL round trip

*For any* Matrix_Row with random coordinates, axis values (including absent optional values), finite or empty metrics, pair-type maps, and product maps, parsing the line from `row_to_csv` against its header and parsing the line from `row_to_jsonl` SHALL each give back the same coordinates, axis values, scalar metrics, and maps.

**Validates: Requirements 22.17, 22.19, 22.21**

### Property 45: Matrix_Spec round trip and validation

*For any* valid Matrix_Spec, `from_json(to_json(spec))` SHALL equal `spec`, and *for any* axis argument string produced by printing a value list, `parse_axis_arg` SHALL return the same list. *For any* Matrix_Spec with one injected defect from the Req 22.6 list, `validate` SHALL return an error that names the defective axis.

**Validates: Requirements 22.2, 22.3, 22.4, 22.6, 22.22**

## Error Handling

| Condition | Behaviour |
|---|---|
| Node missing or < 24 | `bootstrap.sh` exits 2 and prints the install command, for example `curl -fsSL https://fnm.vercel.app/install \| bash && fnm install 24` (D7). |
| Network failure during an install | The bootstrap stops at the failed step and prints the tool and the command; already-installed tools are left as they are, so rerunning resumes. |
| `cargo` not on `PATH` after install | Probes fall back to `$CARGO_HOME/bin`; the doctor prints the `PATH` line. |
| A stage process is killed or times out | The stage is marked failed with its tail; dependent stages are skipped. Default per-stage timeout is 20 minutes (`--timeout` overrides). |
| `qas_sim` panics or exits non-zero | The test fails with stderr in `detail` (Req 7.6); other tests continue. |
| Unknown test id, stage name, or config name | Exit 1 with the list of valid names before running anything. |
| Wasm package missing when P3 runs | P3 fails with "run `npm run build:wasm` first"; other tests continue. |
| Buffer capacity reached (`MAX_EVENTS`, `MAX_TRANSITIONS`, `pair_list`) | The kernel drops extra entries and sets an overflow counter in `obs`; the CLI prints a warning and the Validation_Suite fails any test whose run reports overflow. |
| Observables views detached after wasm memory growth | `wasmBridgeViews.js` compares `memory.buffer` identity each frame and rebuilds the views when it changes. |
| Reference entry missing for a metric | `fidelity.js` stops with the missing entry id; no verdict is written. |
| Candidate fails a Baseline_Test with a Realism_Gain | The verdict is keep-baseline with the Req 19.7 details, and the report suggests a Threshold_Update that needs approval. |
| `noble-wall` fails T6 or T14, or shows no Realism_Gain | `baseline` keeps zero Morse force for max-valency-0 pairs; the `noble-wall` preset remains selectable (Req 10.11). |
| `conservative-bo` fails a Baseline_Test or shows no Realism_Gain | `baseline` keeps the Current_Pair_Force; the `conservative-bo` preset remains selectable (Req 5.9). |
| Default thresholds 0.55/0.25 fail a Baseline_Test | `baseline` keeps 0.40/0.10, and preset `report-055-025` remains available (Req 9.8). |
| Invalid Matrix_Spec (unknown axis, bad value, unknown scene or preset, repeated axis, missing `scene`/`frames`, `photon` with `spark=off`) | Exit 1 before any cell runs, with the axis name and valid values (Req 22.6). |
| Matrix flags combined with a Legacy_Sweeps flag | Exit 1 naming both options (Req 22.7). |
| Cell count above the Cell_Cap | Exit 1 after printing `matrix cells=<n> cap=<cap>`; no output files are created (Req 22.9). |
| A Matrix_Cell panics or returns `Err` | `catch_unwind` turns it into a row with `status: error` and the message; the other cells finish; exit 1 after writing all rows (Req 22.23). The Validation_Suite fails a test whose block contains an error row and puts the message in `detail`. |
| Spark frame ≥ frames in a cell | The cell runs without a spark and writes `spark_fired: false`; it is not an error, so the cell count stays the product of axis lengths. |
| `.check/sweeps/` missing | The Sweep_Runner creates it; the directory is under the gitignored `.check/`. |

## Testing Strategy

The feature has a large pure-logic surface (force terms, bond-order functions, the reporter state machine, mixing rules, metric functions, stage planning, and decision rules), so property-based testing fits these parts. Simulation scenarios, CI wiring, installs, and UI behaviour use integration, smoke, and example tests.

### Libraries and configuration

- **Rust:** [`proptest`](https://crates.io/crates/proptest) as a `[dev-dependencies]` entry, with `ProptestConfig { cases: 256, .. }` (at least 100). Tests live in `wasm-kernel/tests/` (integration crate) and `#[cfg(test)]` modules next to the pure functions.
- **JavaScript:** [`fast-check`](https://www.npmjs.com/package/fast-check) as a devDependency, run with `node --test`, with `fc.assert(prop, { numRuns: 200 })` (at least 100).
- Each correctness property is implemented by a single property-based test. Each test carries a comment tag in this format:
  `// Feature: physics-platform-buildout, Property 9: Pair force is the negative gradient of the pair energy`
- Properties 41 and 42 spawn the release `qas_sim` binary, so they use `ProptestConfig { cases: 32, .. }` with ≤ 8 cells and ≤ 100 frames per case; each case covers many cells, so the cell count tested is well above 100.
- Expensive properties (25, 27, 36) run the kernel in-process (Rust) or the CLI binary (JS). They use 100 cases with small frame counts (≤ 300) and generate seeds rather than full configurations.

### Placement

| Layer | Properties | Location |
|---|---|---|
| Rust pure functions | 9, 10, 11, 14, 15, 16, 21, 29, 30, 37 | `wasm-kernel/src/physics/*.rs` `#[cfg(test)]` |
| Rust kernel state | 12, 13, 17, 18, 19, 20, 22, 23, 25, 28 | `wasm-kernel/tests/*.rs` |
| Rust determinism | 27 (CLI half), 36 | `wasm-kernel/tests/determinism.rs`, golden files in `wasm-kernel/tests/golden/` |
| Node tooling | 1–8 | `scripts/toolchain/*.test.js`, `scripts/check/*.test.js`, `scripts/validate/*.test.js` |
| Node metrics | 34, 35, 38, 39 | `scripts/validate/metrics.test.js` |
| Node browser logic (pure) | 24, 26, 31, 32, 33 | `src/sim/*.test.js` (node runner, no DOM) |
| Wasm/CLI parity | 27 (wasm half) | Validation_Suite gate P3 |
| Rust Matrix_Sweep pure logic | 40, 44, 45 | `wasm-kernel/tests/matrix_expand.rs`, `matrix_row.rs`, `matrix_spec.rs` (the `matrix` modules are exposed through a `#[path]` include or a small `qas_sim` lib target) |
| Rust Matrix_Sweep binary | 41, 42, 43 | `wasm-kernel/tests/matrix_determinism.rs`, `matrix_single.rs`, `determinism.rs` (Legacy_Sweeps golden entries) |

Golden files for Property 36 are captured once from the kernel at the start of the work, before any force change, with the `baseline` preset.

### Example and unit tests

- Toolchain: formatter output (1.4), mocked failure path (1.5), rustup `PATH` message (1.6), doctor runs probes only (2.2), exit codes (2.3, 2.4).
- Check_Command: stage order (3.1), no watch flags in stage commands (3.2), summary table (3.8), `--quick` passes `--gates-only` (3.10).
- Validation_Suite: named-test selection (7.2), harness non-zero exit (7.6), single build (7.7), catalog parity P1 (8.1, 8.2), `trigger: true` entries have `expected_products` (8.5, in `src/data/experimentCatalog.test.js`), default threshold values (9.4), backstop rule (10.7, 20.5), CLI columns (11.4), `--bench` output (17.1).
- Browser components (web-test-runner): physics controls send values before the next frame (14.1), γ label in fs⁻¹ (14.2), step button advances one frame (14.5), readout refresh ≥ 4 Hz with fake timers (14.6), align toggle (15.5), solid reported bonds (16.2), lab drawer loads by id (13.3).
- Matrix_Sweep CLI: cell count and cap printed to stderr before any cell (22.8), `--dry-run` lists cells and exits 0 (22.11), Legacy_Sweeps flag conflict (22.7), detail items present only when requested (22.18), CSV to stdout without `--matrix-out` (22.20), a forced cell error yields an `error` row and exit 1 (22.23), `--no-timing` blanks frame times (22.24).
- Sweep_Runner: output paths and timestamp format, `--name` and file-name defaults, single build, exit-code passthrough (22.26, 22.27); Target_Test, seed-sweep, and Fidelity_Report code call `runMatrix` once per invocation, checked with a stubbed `runSim` that counts spawns (22.28–22.30).
- Allocation (17.3): `wasm-kernel/tests/alloc.rs` installs a counting `#[global_allocator]`, loads each scene, then asserts zero allocations across 50 `step_frame` calls.

### Smoke and schema checks

- `rust-toolchain.toml` parses and names the wasm32 target (1.1); `.check/` is in `.gitignore` (3.11); grid_fill seeds unchanged (6.3); every registered test has a kind (7.1).
- `reference/realism.v1.json` is validated against a JSON schema requiring quantity, value, unit, uncertainty, and source for each entry, plus the minimum entry list (19.1, 19.2).
- Spec_Check over all new and changed JS (18.1).

### Integration tests (Validation_Suite)

- Gate_Tests: T1–T11 (T6 replaced), P1–P3. These must pass for every change (6.2).
- Check_Command `sweep` stage: the 4-cell smoke matrix on 1 and default threads, plus the cap refusal (22.31–22.33). Full matrices run only through `npm run sweep`, the Validation_Suite, and `npm run fidelity`.
- Target_Tests: T12–T23, plus the bond-table audit and seed sweep. They report metrics and become promotion candidates after 3 consecutive passing runs.
- Fidelity_Reports for G1 (`uff-geometric`), D3 (`conservative-bo`), D3a (`noble-wall`, together with T6 and T14), each proposed `BOND_TABLE` correction, and any BAOAB change (with the per-element temperature, KS statistic, and T15 drift).
- CI: one workflow run on a pull request confirms the bootstrap, the Check_Command, and the artifact upload (4.1–4.4).

### Why some criteria have no property

Requirements 18.2–18.5, 19.12, 20.7, and 21.5 are documentation or process rules and are checked in review. Requirements 11.6, 11.7, and 12.1–12.10 are physical outcomes of full simulations; 100 random iterations would cost minutes each and add little over the fixed scenarios.

## Open Questions

1. **Pinned Rust version.** The design pins an exact stable release in `rust-toolchain.toml`, chosen when the work starts; `1.89.0` is a placeholder. **Resolved:** pinned to `1.100.0`, the stable release in `static.rust-lang.org/dist/channel-rust-stable.toml` (built 2026-11-09) when task 1.1 was done.
