# QAS — Physics Roadmap: Toward LAMMPS ReaxFF Parity

Goal: every classic chemistry classroom demonstration reproducible with correct
emergent physics. Reactions arise from force fields, not scripts. Temperature,
pressure, and geometry mean something. The renderer makes the math directly
explorable.

LAMMPS ReaxFF is the feature-parity target. Not the codebase — the *behavior*:
stable molecules at correct geometry, correct bond dissociation energies, correct
reaction pathways, correct thermal properties. We get there by fixing the physics
in order of impact, with a CLI validation suite that runs on every kernel change.

---

## Architecture Principles (non-negotiable)

**Physics sovereignty:** Wasm owns all forces, integration, bond events, and
boundary conditions. JS owns rendering, audio, UI, and EHT (orbital display only).
No physics logic in JS. No per-frame buffer allocations.

**Validation before features:** Every kernel change must pass the ground-truth
test suite before merging. A feature that breaks water stability is not a feature.

**3D first:** The simulation is fully 3D. The renderer projects to 2D. No z-traps,
no z-springs, no 2D approximations in the physics kernel. PBC wraps all three axes.

**Rust owns scene setup:** Scene definitions store *intent* (SMILES + ratio +
seed + domain), not *output* (xyz). Layout runs deterministically at load time in
Rust from seed. Same code path for CLI and browser — zero divergence by construction.
No JSON files, no JS geometry generation, no stored coordinates.

**CLI parity:** Every experiment in the browser catalog has a matching scene id in
`wasm-kernel/src/scenes.rs`. The CLI harness loads the same Rust catalog. Browser
is for exploration; CLI is for validation.

---

## Completed Steps

| Step | Description | Commit |
|---|---|---|
| V0 | Validation harness — `npm run validate`, 8 tests | `e3c4a08` |
| V1 | LEPS pre-filter 2.4→1.8×r0 | `a32a64b9` |
| V2 | UFF cosine angle potential, analytic kθ | `c58fe309` |
| V3 | Rayon parallel sweep — 3.5× speedup (2m51s→48s) | `8da33c5` |
| V4 | Tag `v0.1-physics-baseline` — 8/8 tests passing | `8da33c5` |
| V5 | Cell list + neighbor list, O(N) pair search | `c58fe309` |
| V6 | Slow-motion EMA scheduler, ⏱ badge | `807bc07` |
| refactor | Decompose physics.rs → physics/{types,forces,integrator,bonds}.rs | `8da33c5` |
| E1c | BO-gated angle forces (ANGLE_STRIDE 6→8, r0_ba/r0_bc, MIC fix) | `f66bce2` |
| 3D pack | 3D volumetric placement, rotateMol3D, interleaved | `c224491` |
| trap | Remove Trap struct → k_iso isotropic confinement (default 0=PBC) | `c224491` |
| validate | Parallel validate (Promise.all), T9–T11 added | `c224491` |
| gaps | docs/physics-gaps.md — systematic G1–G14 gap analysis | `c224491` |
| π BO | G5: ReaxFF π BO component, PAIR_STRIDE 4→7, pair_table.inc | `1788f8e` |
| scene unification | Rust scene catalog, `layout.rs` SMILES packer, `grid_fill`, delete scenes/*.json | current |
| G3 | Morse split: `pair::morse_split` (Pauli + BO·covalent), exact by algebra; closed | current |
| G11 | Coulomb exclusion uses the O(1) `excl_test` bitset; closed | current |
| G4 | Smooth LJ weight folded into `baseline` (`lj_smooth: true`) after the fold Matrix_Sweep (`scripts/validate/fold.js`); closed | current |
| G2 | Bond_Reporter (`physics/report.rs`, task 10.1) replaces the Schmitt trigger; `baseline` uses ON/OFF 0.55/0.25 since task 10.5 | current |
| G6 | Plane_Alignment (`physics/align.rs`, task 15.1); sandbox toggle in `physics-controls`, CLI `--align`, off by default; closed | current |
| G9 | Transition_Pair dashed bonds (`src/sim/rendererTransition.js`, task 21.11); closed | current |
| 24.8 | `water-fix-3` folded into `baseline` (conservative tapered Morse, linear overcoordination, O–O blend, H–O–H bonus, H–O D_e 487.09): `d3` and `bond_table` Fidelity_Reports accept; gates 15/15 (T3 now passes), T24 on `knallgas` passes; old `baseline` kept as preset `baseline-pre-wf3`; closes G21 (2D), G22, G23, G26, G27, G35 | current |
| G10 | Transition_Pair edges in EHT clusters (`src/sim/ehtSolver.js` `ehtClusters`/`transitionEdges`, task 21.13); closed | current |

---

## Ground-Truth Test Suite — Current Status

Source: `node scripts/validate.js --json-out .check/t248/baseline-folded.json`
(config `baseline` after the task 24.8 fold of `water-fix-3`), 2026-11-23:
**gates 15/15, targets 11/16**. The pre-fold `baseline` (now preset
`baseline-pre-wf3`) had gates 14/15 (T3 ✗ `D_e=78.71`), targets 8/16
(`.check/t245/baseline.json`). SEEDS is opt-in
(`node scripts/validate.js SEEDS`) and is not in the default run; its row
is from a separate pre-fold run.

Gate_Tests must pass on every kernel change. T5 was the accepted known
failure (`oh=3 oo=3 hh=0` earlier); it passes on the folded `baseline`
(`oh=13 oo=1 hh=2`). Target_Tests are reported but do not fail the run.

| Id | Name | Class | Latest | Metric | Expected |
|---|---|---|---|---|---|
| T1 | water-stable-298K | gate | ✓ | bonds=30 ke=1.72 break=false | bonds=30 ke<2 break=false |
| T2 | water-stable-600K | gate | ✓ | bonds=30 ke=1.27 | bonds>=25 ke<4 |
| T3 | oh-bond-energetics (`qas_sim --pair-profile H,O`, no simulation) | gate | ✓ (was ✗) | D_e=486.73kJ/mol r_e=96.0pm pe_well=487.09kJ/mol (pre-fold D_e=78.71) | D_e 461.74–512.44 kJ/mol (`bond.H-O.D` 487.09 D_e_mean), r_e 90.94–100.62 pm (`h2o.r_oh` 95.78) (definition update 2026-11-23, see Approved Threshold Updates) |
| T4 | knallgas-prespark | gate | ✓ | bonds=12 break=false | bonds=12 break=false |
| T5 | knallgas-reaction | gate | ✓ (was ✗ known) | oh=13 oo=1 hh=2 | oh>=4 oo<=2 (loose: counts bonds, not molecules; passing it does not show water forms, see T24) |
| T6 | ar-inertness (`argon_water`, Matrix_Sweep) | gate | ✓ | ar_bonds=0 | ar_bonds == 0 |
| T7 | water-angle | gate | ✓ | mean=101.1° σ=21.2° | 100–109° σ<25° |
| T8 | ke-equipartition | gate | ✓ | H=1.26× O=0.97× | 0.7–1.5× each |
| T9 | h2f2-reaction | gate | ✓ | HF=2 FF=1 | HF>=2 FF<=2 |
| T10 | ch4-geometry | gate | ✓ | mean=109.2° σ=6.9° | 105–114° σ<25° |
| T11 | peroxide-stable | gate | ✓ | OO=6 HO=12 | OO=6 HO>=9 at 220K |
| P1 | experiments-have-scenes | gate | ✓ | missing=0 | 0 ids missing from Scene_Catalog |
| P2 | scenes-have-experiments | gate | ✓ | missing=0 | 0 ids missing from Experiment_Catalog |
| P3 | wasm-cli-init-parity | gate | ✓ | scenes=15 mismatched=0 | bitwise equal for every scene |
| P4 | wasm-cli-run-parity | gate | ✓ | scenes=15 mismatched=0 | state hash equal for every scene |
| T12 | peroxide-oo-break | target | ✗ | oo_broken=0 | oo_broken >= 1 |
| T13 | nacl-dissolve | target | ✓ | d0_pm=101.98 d_final_pm=198.112 | d_final_pm > d0_pm |
| T14 | argon-condense-77K | target | ✓ | nn0_pm=470.52 nn_final_pm=463.265 | nn_final_pm < nn0_pm |
| T15 | energy-conservation | target | ✓ | etot_drift_max=1.5e-5 (pre-fold 0.008) | etot_drift_max <= 0.02 |
| T16 | thermostat-mean-T | target | ✓ | t_mean_k=304.576 rel_err=0.022 | 253.3–342.7 K (±15% of 298) |
| T17 | methane-burn | target | ✓ | co_formed=8 oh_formed=1 | co_formed >= 1 |
| T18 | neutralization-water | target | ✗ | h2o=0 | h2o >= 1 |
| T19 | sodium-water | target | ✓ (was ✗) | nao_bonds=2 | nao_bonds >= 1 |
| T20 | hf-water | target | ✓ | hf_bonds=1 ho_bonds=4 max_h_per_f=1 | max_h_per_f <= 1 |
| T21 | knallgas-complete | target | ✗ | oh_bonds=13 | oh_bonds == 8 |
| T22 | water-bench | target | ✓ | mean_ms=0.406 p95_ms=0.454 | mean_ms <= 4 |
| T23 | water-geometry | target | ✓ (was ✗) | r_oh_pm=97.152 (err 0.014) θ=105.963° (err 0.014) | r_oh 95.78±0.05 pm, θ 104.48±0.1° (err ≤ unc + 5%) |
| T24 | water-formation (`knallgas` seeds +0..+5 and `knallgas_3d` seeds +0..+5, Matrix_Sweep) | target | ✗ (`knallgas` ✓) | H2O `knallgas` 5,5,4,6,5,5 (pre-fold 0 on every seed); `knallgas_3d` 15,15,13,17,14,16 (need 32); seed +0 products H2:2 H2O:5 HO:1 HO2:1 | `products` H2O >= 50% of min(H/2, O) on every seed (`knallgas` 4, `knallgas_3d` 32), 3000 frames after the spark |
| T25 | knallgas3d-bench (`knallgas_3d 200 --spark --bench`) | target | ✓ | mean_ms=2.741 p95_ms=2.977 | mean_ms <= 8 |
| T26 | water-oh-onset (`water_cluster 2000 --bath T --events`, T = 500…3500 K; the former T3) | target | ✓ (was ✗) | first_break=none (pre-fold 1500K) | first `H-O` break 4786–9376 K, or none ≤ 3500 K (Arrhenius, see T3/T26 below) |
| BOND_AUDIT | bond-table-audit | target | ✗ | pairs=36 candidates=1 (H–H De) kind_mismatch=46 | candidates == 0 |
| SEEDS | seed-sweep (opt-in) | target | ✗ (pre-fold run) | T4 6/6, T5 0/6, T9 2/6 (+0, +3), T17 6/6, T21 0/6 | same outcome for every seed |

T15 also reports etot0_kj=-15167.781 and etot_final_kj=-15167.700. T22
and T25 timings depend on the host. SEEDS (pre-fold run) fails on T9: seeds +1, +2, +4, +5 give
HF ≤ 1, so the T9 gate pass depends on the catalog seed (11).

### Deferred: knallgas_3d water yield

Scope decision (project maintainer (user), 2026-11-23, task 24.10): the
24.10 checkpoint requires T24 only on `knallgas`, every seed +0..+5, in the
CLI and the browser path. `knallgas_3d` stays a reported T24 row with no
threshold change (need 32 H₂O; seed +0 gives 15) and moves to a future
experiment-set spec. Known causes of the shortfall:

- Half the O₂ breaks in the spark, so the scene starts with an O-atom
  excess instead of a chain started by a few radicals.
- The OH + H₂ → H₂O + H chain step is slow: its barrier under the current
  `baseline` is about 30 kJ/mol against a real ~22 kJ/mol, too slow for the
  3000-frame (4.5 ps) window at a 298 K bath.
- Options for the future spec: longer windows, a different ignition (fewer
  photolysed O₂, or a thermal ignition), and tuning the chain-step rate
  (barrier height) against reference rate constants.

**Promotion candidates** (target passed in the latest run): T13, T14, T15,
T16, T17, T20, T22. Promoting a target to a gate is a maintainer decision;
none has been promoted.

### Approved Threshold Updates

Read by `scripts/validate/thresholds.js` (`parseApprovals`). A `definition`
row changes how a test measures its metric (`thresholds.js` `DEFINITIONS`).
Its `Old` number is the previous window in frames; its `New` number is the
new window in frames, or for the T3 energy gate the margin added to the
reference uncertainty (`metricsStats.js` `CANDIDATE_MARGIN`).

| Test | Key | Old | New | Reference | Approved by |
|---|---|---|---|---|---|
| T3 | definition | `300` frames per bath temperature; onset = first BROKEN event of any pair (H–H 1-3 contacts counted) | `2000` frames per bath temperature; onset = first BROKEN `--events` line of an `H-O` pair only (H–H, O–O ignored); pass range 1500–3500 K unchanged | `bond.H-O.D` (`reference/realism.v1.json`, 487.09 kJ/mol, ATcT) | project maintainer (user), 2026-11-23 |
| T3 | definition | `2000`-frame `water_cluster` runs at 500…3500 K; pass = first `H-O` BROKEN event at 1500–3500 K | `0.05` margin. T3 becomes "O–H bond energetics" (no simulation): `qas_sim --pair-profile H,O --config <preset>`; D_e = −min U_eff (U_eff = −∫F dr from 790 pm) must lie within `bond.H-O.D` uncertainty + 5 % (461.74–512.44 kJ/mol), r_e within `h2o.r_oh` uncertainty + 5 % (90.94–100.62 pm), the `isCorrectionCandidate` rule. The onset check moves to Target_Test T26 (does not gate). The `first_break_k` records are kept as frozen history | `bond.H-O.D` (487.09 ± 1 kJ/mol, kind `D_e_mean`: well depth incl. ZPE, mean of the two H₂O bonds; the pair well is a D_e, so like with like), `h2o.r_oh` (95.78 ± 0.05 pm, `r_e`) | project maintainer (user), 2026-11-23 |

---

## Scene Catalog Architecture

All 11 scenes live in `wasm-kernel/src/scenes.rs` as one of three geometry types:

**`Geometry::Explicit`** — 5 hand-placed scenes with intentional geometry:
`hf_water`, `nacl_water`, `isotope_ch4`, `neutralization`, `sodium_water`

**`Geometry::Fill`** — random rejection-sampled placement, single species:
`water_sphere` (12× H₂O), `water_cluster` (15× H₂O), `peroxide_decomp` (6× H₂O₂)

**`Geometry::Grid`** — jittered lattice with ratio-striped species assignment,
guarantees local mixing for reactive scenes:
`knallgas` (O₂:H₂ = 1:2, 12 mol, 420 pm spacing),
`h2_f2` (H₂:F₂ = 1:1, 8 mol, 350 pm spacing),
`methane_burn` (CH₄:O₂ = 1:2, 12 mol, 400 pm spacing)

`grid_fill` config: `Species { smiles, ratio, charges, bond_de }` + `n_total` +
`spacing_pm` + `seed`. The ratio-striped cycle `[s0×r0, s1×r1, ...]` is
Fisher-Yates shuffled within each block, then molecules are distributed across
all grid cells via stride. Guarantees every minority-species cell is surrounded
by majority-species neighbors — critical for reaction completion.

**Nothing stored as xyz.** `scenes/` is gitignored. `gen_scene.js`, `smiles.js`,
`smilesLayout.js` are deleted.

---

## Next Physics Priorities

Moved to [docs/roadmap/physics-priorities.md](docs/roadmap/physics-priorities.md)
(kept separate for the docs length rule; content unchanged).

## Remaining Experiment Targets

### E1 — Knallgas (T5 ✗ known failure, T21 ✗)

oh=3 oo=3 hh=0 at 3000 frames under `baseline` (the earlier table at 40a8639
recorded oh=4 oo=2). T21 (knallgas-complete, oh_bonds == 8) is the full-reaction target.
The 0.55/0.25 reporter did not change T5 (task 10.5).

T5's thresholds (oh ≥ 4, oo ≤ 2) are loose: they count H–O bonds, and four
H–O bonds can be four OH radicals with no water at all. T5 is not evidence
that water forms: the current `baseline` run passes T5 with oh=4 oo=1
while H2O = 0 on every seed. T24 (water-formation, task 24.1) is the strict check: the
`products` count of `H2O` (the `molecules.rs` formula used by `--molecules`)
3000 frames after the spark (frames 2500–3000, read at the end) must be
≥ 50% of the stoichiometric maximum, min(H/2, O) = 8 for the 24-atom scene,
on every seed +0..+5. Baseline (3010 frames, spark at 10, `baseline`):

| Seed | H2O | Products |
|---|---|---|
| +0 (11) | 0 | H:12 HO:4 O:2 O2:1 |
| +1 (12) | 0 | H:15 HO2:1 O:1 O2:1 O3:1 |
| +2 (13) | 0 | H:15 HO2:1 O:1 O2:1 O3:1 |
| +3 (14) | 0 | H:16 O2:2 O4:1 |
| +4 (15) | 0 | H:15 HO:1 O:4 O3:1 |
| +5 (16) | 0 | H:14 HO:1 HO2:1 O:1 O2:2 |

The browser path (`node scripts/parity/knallgas.js knallgas 3010 --button
--molecules`, real `src/sim/*.js` modules in node) gives the same products
as the CLI for seed +0 (`scripts/parity/parity.test.js`). T24 is a
Target_Test and does not gate `npm run check`. Cause diagnosis (task 24.2):
G22–G32 under "Next Physics Priorities"; primary cause G22 (non-conservative
fixed-BO Morse force, H–H unbound), then G23 (Pauli tail barrier).

### E2 — H₂ + F₂ → 2HF (T9 ✓)

HF=2 FF=0 at 500 frames with catalog seed 11. SEEDS shows 2/6 seeds pass.

### E3 — H₂O₂ thermal decomposition

Peroxide stable at 220K (T11 ✓). Thermal decomp at 420K not yet a test.
Add T12: run `peroxide_decomp` with `--bath 450`, expect OO bonds to break.

### E4 — NaCl solvation

Scene exists (`nacl_water` in catalog). Test: Na⁺ and Cl⁻ separate within 500
frames at 298K. Add T13.

### E5 — CH₄ tetrahedral geometry (T10 ✓)

mean=108.6° σ=17.6°. Passing.

### E6 — Ar vdW clustering at 77K

T6 confirms inertness. Add T14: `water_sphere` at 77K, check Ar clusters form
(BO < BO_ON but LJ attraction visible in z_mean drift).

---

## Renderer: 3D Projection (G6, closed)

The physics is fully 3D. The renderer projects x,y only — molecules tumble
freely and can appear edge-on. This is a UX issue, not a physics issue.

**Done (task 15):** Plane_Alignment in `physics/align.rs` applies the PCA
plane torque per `docs/physics-engine.md` §3D Projection to each bonded
cluster of 3+ atoms, scaled by η = 1 − 2λ_min/(λ₁ + λ₂) (η≈0 for CH₄, 1 for
H₂O). Toggle: sandbox `physics-controls` checkbox (`setAlign` in
`src/sim/wasmBridgeControls.js`) and CLI `--align`; off by default, so
validation runs without it. Tests: `tests/align_geometry.rs`,
`tests/align_normal.rs`, `tests/align_tetra.rs`.

## Renderer: transition bonds and EHT clusters (G9, G10, closed)

**G9 (task 21.11):** `src/sim/rendererTransition.js` draws each
Transition_Pair as a dashed line with opacity (BO − OFF)/(ON − OFF), clamped
to [0, 1]; `renderer.js` calls `drawTransitions`. Test:
`src/sim/rendererTransition.test.js`.

**G10 (task 21.13):** `ehtClusters(reported, transitions)` in
`src/sim/ehtSolver.js` adds Transition_Pair edges, so reacting molecules
share one Hamiltonian; `physics.js` feeds it `transitionEdges(...)`. Tests:
`src/sim/ehtSolver.clusters.test.js`, `src/sim/ehtLowdin.test.js`.

**Task 24.9:** the dashes were drawn before the atoms. At BO 0.25–0.55 a pair
is about 1–1.5 r0 apart, which at the default zoom (0.23 px/pm in
`knallgas_3d`) is shorter than the two atom discs, so the atoms covered them:
knallgas_3d frames 31 and 39 (spark at 10) had 12 pairs, 4 with ≥ 3 dash
pixels. `drawTransitions` now runs after the atoms and depth fog, 2.5 px wide
with round caps: 10 of 12 visible (the other two are BO 0.286, opacity 0.12,
and a 4 px pair seen end-on). Transition_Pairs are rare under the folded
baseline (0.55/0.25): knallgas 0.04 per frame after the spark (96% of frames
none, max 3), knallgas_3d 0.28 per frame (about 1 per frame in frames
10–300, 0.08 in 2500–3000). Evidence: `.check/t249/trans-{before,after}.out`,
`.check/t249/transitions-per-frame.txt`.

## UI follow-ups

Reported by the user in manual testing after 24.7/24.8; for a later UI spec,
not fixed in 24.9:

- The 2D/3D view toggle and the locality slider feel odd without a zoom
  control: the locality radius and perspective change what is drawn but the
  scale stays fixed, so the effect is hard to read. Add zoom (wheel / pinch)
  and maybe fit-to-locality.
- Plane alignment had no visible effect for the user. Check what it changes
  per scene (it only acts on in-plane molecules) and show feedback, or hide
  it where it does nothing.
- Single atom vs single molecule selection is unclear: which click selects
  an atom, which selects a molecule, and what the selection drives (inspector,
  locality focus, drag).

---

## What NOT to change

- `BOND_TABLE` BDE/r₀/alpha values — correct literature values (11 entries
  corrected under Req 21.5, see "BOND_TABLE corrections")
- `bondHelpers.js` Pauling ionic % formula — correct
- `moleculeDetector.js` connected-component graph — correct
- BAOAB integrator structure — correct, verified against literature
- All Clearstack spec constraints (≤150 lines, `#` aliases, no bundler)
- `R_GAS = 0.0083144626`, `K_COUL = 138935.458` — exact physical constants
- `epsilon`/`sigma` in `elements.js` — empirically tuned for current LJ form
- `grid_fill` seeds (knallgas=11, h2f2=11, methane_burn=5) — deterministic layout,
  changing a seed changes the reaction outcome
- `baseline` non-bonded set (G1, preset `uff-geometric`): **keep-baseline**.
  Fidelity_Score 0.2299 → 0.8634 (no Realism_Gain); fails T1, T3, T4, T5, T10.
  Report: [docs/fidelity/uff-geometric-20261122.md](docs/fidelity/uff-geometric-20261122.md)
- `baseline` Current_Pair_Force (D3, preset `conservative-bo`): **keep-baseline**.
  Realism_Gain (T15 drift 8.39e-3 → 1.79e-4) but fails T3 (`first_break=none`)
  and T9 (`HF=0 FF=4`, Threshold_Update not approved).
  Report: [docs/fidelity/conservative-bo-20261122.md](docs/fidelity/conservative-bo-20261122.md)
- `baseline` zero Morse for noble-gas pairs (D3a, preset `noble-wall`):
  **keep-baseline**. Realism_Gain (score 0.5176 → 0.5127) but required T14
  fails (nn 470.52 → 470.79 pm).
  Report: [docs/fidelity/noble-wall-20261122.md](docs/fidelity/noble-wall-20261122.md)
- All three presets stay selectable in `PRESETS` (`physics/config.rs`). No
  Threshold_Update was approved for any of them. They (and every other trial
  preset) are built on `baseline-pre-wf3`, the `baseline` they were judged
  against, so they did not change with the 24.8 fold.

### T24 fix presets (tasks 24.4, 24.5): dispositions (task 24.8)

`water-fix-3` is **folded into `baseline`** (`wasm-kernel/src/physics/config.rs`:
`BASELINE` sets `conservative_bo`, `morse_taper`, `overcoord_linear`,
`oo_single: OO_SINGLE`, `hoh_bonus: WF3_HOH`, `pair_overrides: WF3_PAIRS`).
The pre-fold `baseline` stays selectable as `baseline-pre-wf3`;
`legacy-40a8639` and the golden tests are unchanged. No threshold was changed
and no Threshold_Update was needed.

Items: `water-fix-3` changes the pair force (D3, item `d3`, alias
`conservative-bo`) and the H–O `BOND_TABLE` row (item `bond_table`). The taper,
linear overcoordination, O–O blend and H–O–H bonus are not Protected_Items;
as in task 13.10 they fold when every Baseline_Test passes. `g1` (water
structure, Ar₂) and `baoab` (MB/thermostat) were run for information.

| Preset | Item | Verdict | Fidelity_Score | Baseline_Tests (baseline 10/11, T3 ✗) | Report |
|---|---|---|---|---|---|
| **`water-fix-3`** | `d3` | **accept** | 0.0140 → 0.0058 (r_oh 1.95 → 1.15 %, T15 drift 8.4e-3 → 1.5e-5) | 11/11 | [d3-water-fix-3](docs/fidelity/d3-water-fix-3-20261123.md) |
| **`water-fix-3`** | `bond_table` | **accept** | 0.0241 → 0.0046 (ω_HO 3639 → 3832 cm⁻¹) | 11/11 | [bond_table-water-fix-3](docs/fidelity/bond_table-water-fix-3-20261123.md) |
| `water-fix-3` | `g1` (info) | keep-baseline | 0.2299 → 0.2384: θ_HOH 7.4 → 1.6 %, but g_OO first peak 272.5 → 317.5 pm (2.7 → 13.4 %, G36) | 11/11 | [g1-water-fix-3](docs/fidelity/g1-water-fix-3-20261123.md) |
| `water-fix-3` | `baoab` (info) | keep-baseline | 0.0475 → 0.0481 (T_H 0.85 → 1.74 %, D 22.4 → 23.3 %) | 11/11 | [baoab-water-fix-3](docs/fidelity/baoab-water-fix-3-20261123.md) |
| `water-fix-2` | `d3` | keep-baseline | 0.0140 → 0.0061 (gain) | 10/11: T3 ✗ (D_e 458.64) | [d3-water-fix-2](docs/fidelity/d3-water-fix-2-20261123.md) |
| `water-fix-2` | `bond_table` | keep-baseline | 0.0195 → 0.0122 (gain) | 10/11: T3 ✗ | [bond_table-water-fix-2](docs/fidelity/bond_table-water-fix-2-20261123.md) |

T24 seed sweep (`node scripts/validate.js T24 T26 --config <p>`,
`.check/t248/t24-<p>.out`; `knallgas` seeds +0..+5 need 4, `knallgas_3d`
seeds +0..+5 need 32):

| Preset | `knallgas` H₂O | `knallgas_3d` H₂O | T26 | Disposition |
|---|---|---|---|---|
| `baseline-pre-wf3` | 0,0,0,0,0,0 | 0,0,0,0,0,0 | ✗ 1500 K | replaced |
| **`water-fix-3`** (= `baseline`) | **5,5,4,6,5,5 ✓** | 15,15,13,17,14,16 ✗ | ✓ none | **folded** |
| `water-fix-2` | 5,6,5,4,4,5 ✓ | 16,16,14,8,14,19 ✗ | ✓ none | kept as preset, keep-baseline (T3) |
| `water-fix-2-t3` | 2,3,6,5,5,3 ✗ | 10,8,10,9,11,7 ✗ | ✗ 3500 K | kept as preset, T24 and T26 lost (24.5) |

The 24.4 intermediates were not given full reports: their gate runs already
fail Baseline_Tests (`.check/t244/<preset>.json`, the T3 of that run is the
former break-temperature check, now T26) and their T24 is below
`water-fix-3` (`.check/t244/sweep-summary.txt`, `knallgas` 298 K γ 0.005 /
`knallgas_3d` γ 0.02). All stay selectable, built on `baseline-pre-wf3`.

| Preset | Failing gates (24.4 run) | T24 `knallgas` mean | `knallgas_3d` mean | Disposition |
|---|---|---|---|---|
| `conservative-bo` | T3, T5, T9 | 1.50 | 9.00 | keep-baseline (report 20261122 above); its force is part of `water-fix-3` |
| `morse-taper` | T5, T7, T9 | 2.17 | 6.00 | keep-baseline; part of `water-fix-3` |
| `valence-pi` | T5, T11 | 0.00 | 0.50 | keep-baseline; superseded by the O–O blend |
| `overcoord-linear` | T5, T9 | 0.33 | 1.17 | keep-baseline; part of `water-fix-3` |
| `taper-overcoord` | T5, T7, T9 | 1.83 | 6.00 | keep-baseline |
| `taper-valence-pi` | T5, T7, T9, T11 | 3.50 | 10.33 | keep-baseline |
| `taper-oc-linear` | T3, T5 | 3.50 | 11.67 | keep-baseline; base of `water-fix-2` |
| `water-fix` | T3, T11 | 3.50 | 12.17 | keep-baseline; superseded by `water-fix-2`/`-3` |

Checks after the fold: `node scripts/validate.js` gates 15/15, targets
11/16 (table above); P3/P4 15/15; `scripts/diag/parity-presets.js baseline
water-fix-3 baseline-pre-wf3 legacy-40a8639` 15/15 each; Sim_Worker parity
(`scripts/parity/knallgas.js <scene> 3010 --molecules`, default preset):
`knallgas` H₂O 5 = CLI 5, `knallgas_3d` H₂O 15 = CLI 15, hashes equal, so
the browser forms water by default. `cargo test --release --features cli`:
all pass except `rigid_motion` (both properties fail on `peroxide_decomp`
seed 526 with the same PE differences, −0.1525 and −0.0415 kJ/mol, under
`baseline-pre-wf3` as under the new `baseline`; pre-existing, not caused by
the fold). `node scripts/test.js node` 287/287.

Open after the fold: `knallgas_3d` reaches about half of the 32 H₂O T24
needs; the liquid-water g_OO first peak moved out to 317.5 pm (G36).

---

## BOND_TABLE corrections

Task 19.3 (Req 21.4, 21.5). The `BOND_AUDIT` target listed 15 correction
candidates (like-kind references only). Each pair got one preset `bt-<pair>`
in `physics/config.rs` whose `pair_overrides` carry every corrected field of
that pair: De and r0 take the reference D_e / r_e; α = ω_e/√(2De/μ) at the
preset's De, so ω hits ω_e (H–H keeps α: ω is within 0.1% after the De fix).
Each pair was judged by `npm run fidelity -- --item bond_table --baseline
baseline --candidate bt-<pair>`, with the pair's r0/De/ω table errors as
Realism_Metrics next to `h2o.r_oh`. No Threshold_Update was approved.

| Pair | Preset | Change | Verdict | Fidelity_Score | Blocking tests | Report |
|---|---|---|---|---|---|---|
| H–H | `bt-h-h` | De 432 → 458.39 | **keep-baseline** | 0.0273 → 0.0058 | T5 (oh 3 → 0), T10 (mean 100.9°) | [report](docs/fidelity/bond_table-bt-h-h-20261122.md) |
| O–P | `bt-o-p` | α 1.95 → 2.9152 | **accept** | 0.1753 → 0.0098 | none | [report](docs/fidelity/bond_table-bt-o-p-20261122.md) |
| O–S | `bt-o-s` | De 265 → 524.6, α 2.1 → 2.1833 | **accept** | 0.2126 → 0.0098 | none | [report](docs/fidelity/bond_table-bt-o-s-20261122.md) |
| F–F | `bt-f-f` | α 2.793 → 3.0224 | **accept** | 0.0331 → 0.0141 | none | [report](docs/fidelity/bond_table-bt-f-f-20261122.md) |
| Cl–Na | `bt-cl-na` | r0 200 → 236.08, α 1.1 → 0.8969 | **accept** | 0.1019 → 0.0070 | none | [report](docs/fidelity/bond_table-bt-cl-na-20261122.md) |
| Cl–K | `bt-cl-k` | α 0.98 → 0.7756 | **accept** | 0.0770 → 0.0112 | none | [report](docs/fidelity/bond_table-bt-cl-k-20261122.md) |
| Cl–Mg | `bt-cl-mg` | α 1.05 → 1.2925 | **accept** | 0.0669 → 0.0200 | none | [report](docs/fidelity/bond_table-bt-cl-mg-20261122.md) |
| Cl–Ca | `bt-cl-ca` | De 335 → 402.18, α 0.99 → 1.0587 | **accept** | 0.0897 → 0.0113 | none | [report](docs/fidelity/bond_table-bt-cl-ca-20261122.md) |
| Br–Br | `bt-br-br` | α 1.82 → 1.9715 | **accept** | 0.0254 → 0.0062 | none | [report](docs/fidelity/bond_table-bt-br-br-20261122.md) |
| I–I | `bt-i-i` | α 1.65 → 1.852 | **accept** | 0.0340 → 0.0067 | none | [report](docs/fidelity/bond_table-bt-i-i-20261122.md) |
| Fe–O | `bt-fe-o` | α 1.8 → 2.094 | **accept** | 0.0558 → 0.0207 | none | [report](docs/fidelity/bond_table-bt-fe-o-20261122.md) |
| Mg–O | `bt-mg-o` | De 358 → 260.39, α 1.75 → 2.0128 | **accept** | 0.1036 → 0.0050 | none | [report](docs/fidelity/bond_table-bt-mg-o-20261122.md) |

- Applied: the 11 accepted entries are in `BOND_TABLE` (`src/data/elements.js`)
  and `wasm-kernel/src/pair_table.inc`. `legacy-40a8639` restores the old
  cells through its own `pair_overrides` (`LEGACY_PAIRS`), so the golden
  output is unchanged. The accepted `bt-*` presets now equal `baseline`.
- Cl–Ca: `pair_table.inc` has no Cl–Ca row (the kernel uses the default
  310/135/1.8 row, as it does for H–Br and C–Br), so only `BOND_TABLE`
  changed; `bt-cl-ca` still writes the corrected De/α into that default row.
- Each accept was judged alone against `baseline`. Of the accepted pairs only
  F–F appears in a Baseline_Test scene (T9 `h2_f2`: HF=2 FF=0 under both
  variants); the others are checked by the table metrics alone, and
  `h2o.r_oh` stayed at 2.0% in every report.
- Review notes: the O–S reference is the SO diatomic (S=O character, marked
  `representative`), so the new De fits S=O better than S–O single bonds;
  the Mg–O D_e is an ab initio value (±16 kJ/mol). Both were accepted under
  the Req 19 rule as written.
- Remaining audit candidate: H–H De (5.8%).

---

## Reference: docs/physics-gaps.md

Full gap analysis with G1–G14, impact ratings, and fix descriptions.
Priority order: G2 > G3 = G4 = G7 = G11 > G6 > G8 > rest.
Closed: G2 (Bond_Reporter, tasks 10.1/10.5), G6 (task 15), G9 and G10
(tasks 21.11/21.13).
Closed in task 13.10: G3, G4 (folded into `baseline`), G11. G7 and G8 stay
presets (`overcoord-inner`, `backstop-r0half`); each regressed a Baseline_Test.
G1 (LJ mixing rule) is documented but NOT a priority — the current epsilon/sigma
values are empirically correct for our hybrid Morse+LJ force field. The task 19
Fidelity_Report kept `baseline` (see
[docs/fidelity/uff-geometric-20261122.md](docs/fidelity/uff-geometric-20261122.md));
revisit G1 only after G15 (LJ sign) is fixed.
