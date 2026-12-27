# QAS Physics Roadmap — Preset Decisions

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
- `baseline` LEPS Sato parameters (item `leps`, preset `leps-oh`, task 3.5):
  **keep-baseline**. Fidelity_Score 0.3725 → 0.3725 (no Realism_Gain):
  Path_Profile barriers are identical under both variants, `oh_h2` 28.00
  (ref 20.50), `h_h2` 17.19 (ref 40.17), `o_h2` 44.16 (ref 53.85) kJ/mol.
  Baseline_Tests 11/11 under both; Phase A: T27 fails under both, Seed_Sweep
  and T22/T25 timings equal, no budget exceeded. `leps-oh` carries today's
  O Sato set because no O Sato value moves any barrier: the LEPS free-atom
  gate is off at every transition state (G38 in `docs/physics-gaps.md`).
  `leps-oh` stays selectable. Follow-up (G38): a future preset that weights
  the LEPS correction by a smooth function of the attacker's free valence
  instead of the binary free-atom test (this also removes the PE step at
  BO_ON), then a new `leps` report.
  Report: [docs/fidelity/leps-20261123.md](docs/fidelity/leps-20261123.md)
- `baseline` spin–orbit term (item `so`, preset `so-quench`, task 3.22):
  **keep-baseline**. Fidelity_Score 1.2556 → 1.2601 (no Realism_Gain): the
  full `cl_h2` barrier moves 81.12 → 83.42 kJ/mol (REF2 36.40, error
  122.86 % → 129.18 %) and `oh_h2` 28.00 → 28.81 (REF2 21.34); `o_h2` 44.16 →
  44.86 (REF2 54.81) improves. Baseline_Tests 11/11 → 10/11: T5 fails
  (`oh=8 oo=3 hh=2`, threshold `oo<=2`, no approved Threshold_Update); T3
  unchanged (`pe_well` 487.09). Phase A: T27 fails and T29 passes under both
  (nr barriers), T66 0/3 under `so-quench`, other Target_Tests same
  pass/fail, no budget exceeded. The term itself behaves as designed (cl_h2
  and oh_h2 full − nr = ε exactly; o_h2 0.72 vs ε_O 0.93 from a branch jump
  on the stepped path, G38); the misses are the non-relativistic surface.
  `so-quench` stays selectable. Follow-up: re-run the `so` report after a
  G38 barrier preset. Notes: [docs/physics-spin-orbit.md](docs/physics-spin-orbit.md).
  Report: [docs/fidelity/so-20261124.md](docs/fidelity/so-20261124.md).
  Re-run by task 5.30 against the post-5.27 `baseline` (`leps-smooth` was
  not folded, and `so-quench` stays on `baseline-pre-b`): **keep-baseline**,
  1.2557 → 1.2601, 11/11 → 10/11 (T5 `oh=8 oo=3`), no budget exceeded,
  T66 0/3 unchanged ([so-20261128](docs/fidelity/so-20261128.md)).
- `baseline` LEPS gate (item `leps`, preset `leps-smooth`, task 5.30):
  **keep-baseline**. Fidelity_Score 0.3726 → 0.3334 without Realism_Gain
  (oh_h2 28.00 → 34.11 kJ/mol, error 36.6 → 66.4 %; h_h2 17.19 → 27.43,
  o_h2 44.16 → 52.82); Baseline_Tests 11/11 → 9/11 (T5 `oh=0`, T9 `HF=0`), no
  budget exceeded. Phase A: T29 6/6 → 0/6, T36 6/6 → 5/6, T24/T12/T27/T28/T33/T66
  still fail. `leps-smooth` stays selectable.
  Report: [docs/fidelity/leps-smooth-20261128.md](docs/fidelity/leps-smooth-20261128.md);
  notes: [docs/physics-leps-smooth.md](docs/physics-leps-smooth.md)
- `baseline` LEPS entrance channel (item `leps`, preset `leps-cons`, task
  5.35): **keep-baseline pending test redefinition (5.40), fold planned in
  5.36** (maintainer decision 2026-11-30: go conservative). `npm run fidelity -- --item leps --baseline
  baseline --candidate leps-cons --phase A`: Fidelity_Score 0.3726 → 0.0625
  with Realism_Gain (oh_h2 28.00 → 20.45, h_h2 17.19 → 39.96 kJ/mol, o_h2
  44.16 unchanged), Baseline_Tests 11/11 → 9/11 (T5 `oh=2 oo=3 hh=8`, T9
  `HF=0 FF=4`; the report's suggested Threshold_Updates are not proposed),
  no budget exceeded (T22 0.775 ms, T25 3.53 ms, T48 1.1235×). Phase A: T27
  passes (28.005 → 20.447), T29 6/6 → 0/6 (HCl 8–21), T32 4/6 → 0/6, others unchanged.
  `leps-cons` stays selectable. Report:
  [docs/fidelity/leps-20261130.md](docs/fidelity/leps-20261130.md); notes:
  [docs/physics-leps-cons.md](docs/physics-leps-cons.md)
- `baseline` Coulomb term (G16, preset `coul-dsf`, task 5.27): **folded**.
  `baseline` is now `coul-dsf` (DSF α 0.0025 pm⁻¹, R_c 800 pm, fixed scene
  charges, strict 1-2/1-3 exclusion); the pre-fold `baseline` stays
  selectable as `baseline-pre-b`, and every realism-expansion trial preset
  (`leps-oh` … `polar-1`) is built on `baseline-pre-b`. Table below.
- `baseline` H-bond cohesion (G39, item `hb`, preset `hb-intermol`, task
  5.31): **folded** (2026-11-28). `npm run fidelity -- --item hb --baseline
  baseline --candidate hb-intermol --phase A`: accept, Realism_Gain,
  Fidelity_Score 0.0821 → 0.0488 (g_OO peak error 6.25 → 0.89 %, dimer D_e
  16.21 → 2.25 %, R_OO 9.65 → 6.01 %, D 22.60 → 22.05 %, θ_HOH 0.94 → 0.63 %,
  r_OH 1.82 → 2.34 %); Baseline_Tests 11/11 under both (T5 `oh=16 oo=0 hh=0`);
  parity 38/38 scenes; T22 0.594 ms, T25 2.909 ms, T48 1.039×, no budget
  exceeded. Phase A: T41 0/6 → 6/6, T39 r_peak 6/6 in band but D fails 6/6,
  P 2318–2702 → 348–659 bar; T29 6/6, T35, T36, T40 pass under both; T24
  `knallgas` 1/6 → 3/6 seeds below 4 H₂O (target, not a gate). `baseline` is
  now `hb-intermol`; the pre-fold `baseline` is `baseline-pre-hb`, the base
  of `leps-smooth`, `hb-intermol` and `hb-intermol-lj`.
  Report: [docs/fidelity/hb-20261128.md](docs/fidelity/hb-20261128.md).
  `hb-intermol-lj` (with the G15 LJ sign fix): accept, 0.0821 → 0.0538,
  11/11, P −495…+211 bar; not folded because `hb-intermol` scores lower and
  the LJ sign is its own item (G15, `g15-lj` keep-baseline in 5.27).
  Report: [docs/fidelity/hb-hb-intermol-lj-20261128.md](docs/fidelity/hb-hb-intermol-lj-20261128.md).
- `baseline` valence and formed-fragment geometry (G41, G42, G43, G45, item
  `val`, preset `val-pi`, task 5.32): **folded** (2026-11-29). `npm run
  fidelity -- --item val --baseline baseline --candidate val-pi --phase A`:
  accept, Realism_Gain, Fidelity_Score 0.2121 → 0.0757 (N₂ r_NN error 32.10 →
  0.11 %, O₃ θ_OOO 48.63 → 16.11 %, r_OO 20.95 → 19.16 %, θ_HNH 4.11 →
  1.92 %, r_NH 0.29 → 0.55 %); Baseline_Tests 11/11 under both (T5 `oh=13
  oo=1 hh=1`, was `oh=16 oo=0 hh=0`); T22 0.668 ms, T25 3.390 ms, T48
  1.134×, no budget exceeded; parity 38/38 scenes. Phase A: T35, T36, T29,
  T40, T41 pass under both; T34 still 0/6 (open O₃ on 3/6 seeds, r_OO ≈ 150
  pm); T28 unchanged; the grid_fill Seed_Sweep T5 drops to 5/6 (seed +2
  `oh=8 oo=3`, informational). T24 `knallgas` 5/6 seeds ≥ 4 H₂O (was 3/6),
  `knallgas_3d_ign` 4/6 ≥ 32 (was 2/6). `baseline` is now `val-pi`; the
  pre-fold `baseline` is `baseline-pre-val`, the base of `val-pi`.
  Report: [docs/fidelity/val-20261129.md](docs/fidelity/val-20261129.md); notes: [docs/physics-val-pi.md](docs/physics-val-pi.md).
  A first run (same day) left the O₃ metrics unmeasured because the metric
  block lacked the `ozone` photolysis spark (`fidelityVal.js` now copies
  the T34/T35 blocks); its verdict was also accept (0.4730 → 0.4052).

### Phase B presets (task 5.27): dispositions

Every report is `npm run fidelity -- --item polarity --baseline baseline
--candidate <p> --phase B --tag <p>` against the pre-fold `baseline` (now
`baseline-pre-b`), Fidelity_Score 0.2043, Baseline_Tests 11/11. Item
`polarity` (new in `reference/realism.v1.json`) uses the G1 nonbonded
Realism_Metrics plus the T15 drift: H₂O r_OH and θ_HOH, g_OO first peak,
self-diffusion, Ar₂ r_e and well depth (`fidelityScenes.js`). Phase B
Target_Tests (T42–T48, T67) are reported and do not affect the verdict.
Runner and logs: `.check/t527/` (`run-reports.mjs`, `<p>.log`,
`summary.md`). Metric deltas are error changes in percentage points
(candidate − baseline); T22 budget 4 ms, T25 8 ms, T48 2.0×.

| Preset | Fidelity_Score | Baseline_Tests | Key metric deltas | T22 / T25 ms | T48 × | Verdict | Report |
|---|---|---|---|---|---|---|---|
| `g15-lj` | 0.2043 → 0.2001 (gain) | 10/11, T5 ✗ (`oh=10 oo=3 hh=3`) | g_OO −1.8, D −2.1, Ar ε +0.9 | 0.41 / 2.80 | 1.00 | **keep-baseline** (T5, no approved Threshold_Update) | [polarity-g15-lj](docs/fidelity/polarity-g15-lj-20261127.md) |
| `g17-excl` | 0.2043 → 0.2043 | 11/11 | none | 0.40 / 2.60 | 1.02 | **keep-baseline** (no Realism_Gain); its `excl_strict` is folded as part of `coul-dsf` | [polarity-g17-excl](docs/fidelity/polarity-g17-excl-20261127.md) |
| `g18-cells` | 0.2043 → 0.2043 | 10/11, T5 ✗ (`oh=6 oo=3 hh=5`) | none | 0.40 / 2.59 | 0.97 | **keep-baseline** (T5, no gain) | [polarity-g18-cells](docs/fidelity/polarity-g18-cells-20261127.md) |
| `g19-bo-dyn` | 0.2043 → 0.2043 | 11/11 | none | 0.40 / 2.60 | 0.99 | **keep-baseline** (no Realism_Gain) | [polarity-g19-bo-dyn](docs/fidelity/polarity-g19-bo-dyn-20261127.md) |
| `g37-*` | — | — | — | — | — | none needed: G37 is closed by the strict exclusion (task 5.9), now in `baseline` | — |
| **`coul-dsf`** | **0.2043 → 0.1931** | 11/11 | g_OO −7.1 (317.5 → 262.5 pm), θ −0.7, D −0.7, r_OH +0.7; T44 D_e −0.12 → 17.5 kJ/mol | 0.53 / 2.61 | 1.40 | **accept → folded** | [polarity-coul-dsf](docs/fidelity/polarity-coul-dsf-20261127.md) |
| `coul-ewald` | 0.2043 → 0.1907 | 11/11 | g_OO −7.1, D −2.2, θ −1.0, r_OH +0.8 | 0.96 / 2.61 | 1.79 | accept, **not folded**: Ewald rejects `water_vapor` at load (kmax 61 > 32), so it cannot be `baseline`; D7 keeps Ewald as the reference solver | [polarity-coul-ewald](docs/fidelity/polarity-coul-ewald-20261127.md) |
| `sqe-dsf` | 0.2043 → 0.2006 | 11/11 | g_OO −5.4, r_OH −0.3, θ +1.2, D +0.8, drift +1.0; T42 H₂O 1.851 D, T44 14.15 kJ/mol | 0.66 / 3.74 | 1.74 | accept, **not folded** (higher score than `coul-dsf`); accepted Charge_Model, base of `polar-1` | [polarity-sqe-dsf](docs/fidelity/polarity-sqe-dsf-20261127.md) |
| `sqe-ewald` | 0.2043 → 0.2066 | 11/11 | θ +0.9, D +0.9 | 1.40 / **42.4** | **2.40** | **keep-baseline** (no gain; T25, T48 budgets exceeded) | [polarity-sqe-ewald](docs/fidelity/polarity-sqe-ewald-20261127.md) |
| `eeqbc-dsf` | 0.2043 → 0.2113 | 11/11 | g_OO +5.4, drift +0.3; T42 H₂O 0.755 D, T44 0.06 kJ/mol | 1.22 / 6.98 | **2.96** | **keep-baseline** (no gain; T48 budget exceeded) | [polarity-eeqbc-dsf](docs/fidelity/polarity-eeqbc-dsf-20261127.md) |
| `eeqbc-ewald` | 0.2043 → 0.1894 (gain) | 11/11 | g_OO −10.7, θ +0.6, r_OH −0.5 | 1.60 / **22.6** | **3.33** | **keep-baseline** (T25, T48 budgets exceeded) | [polarity-eeqbc-ewald](docs/fidelity/polarity-eeqbc-ewald-20261127.md) |
| `eeqbc-dsf` vs `sqe-dsf` (head to head) | 0.2006 → 0.2113 | 11/11 both | g_OO +10.7, D −1.5, drift −0.7 | 1.17 / 6.74 | 2.92 | SQE kept as the Charge_Model | [polarity-sqe-vs-eeqbc](docs/fidelity/polarity-sqe-vs-eeqbc-20261127.md) |
| `polar-1` (= `sqe-dsf`, α 0.0005) | 0.2043 → 0.1968 | 11/11 | g_OO −5.4, D −0.9, θ +0.8, drift +0.4; T42 H₂O 1.40 D, T44 7.30 kJ/mol | 0.67 / 3.74 | 1.57 | accept, **not folded** (0.1968 > 0.1931) | [polarity-polar-1](docs/fidelity/polarity-polar-1-20261127.md) |
| `qeq-dsf` (reference, contrast only) | 0.2043 → 5.2529 | 7/11 (T1, T7, T8, T11 ✗) | g_OO +73, D +31, drift +34 | 0.67 / 3.82 | 2.22 | not a fold candidate | [polarity-qeq-dsf](docs/fidelity/polarity-qeq-dsf-20261127.md) |
| `qeq-ewald` (reference, contrast only) | 0.2043 → 2.3861 | 7/11 (T1, T7, T8, T11 ✗) | g_OO +71, D +18, drift +14 | 2.19 / 42.2 | 4.17 | not a fold candidate | [polarity-qeq-ewald](docs/fidelity/polarity-qeq-ewald-20261127.md) |
| `uff-geometric-g15` (G1 on G15, item `g1`) | 0.2384 → 0.2322 | 8/11 (T3, T5, T9 ✗) | D +32.3, g_OO +8.9; Ar ε −31.6, Ar r_e −13.3 | 0.42 / 2.70 | 1.04 | **keep-baseline** (no gain, three gates) | [g1-uff-geometric-g15](docs/fidelity/g1-uff-geometric-g15-20261127.md) |

Under the pre-fold `baseline` the timings were T22 0.40 ms, T25 2.60 ms,
and T48 `baseline` 22.1–23.9 ms per frame on `water_liquid`. Phase B
Target_Tests fail under every preset, `baseline` included. Per seed, T45
and T47 pass on no seed anywhere; T46 passes on 1 of 6 seeds under
`coul-ewald` and `sqe-ewald`, T67 on 1 of 6 under `sqe-ewald`. T43 fails
everywhere; T42 fails everywhere (`sqe-dsf` matches the H₂O
dipole, 1.851 D against 1.855, but HF, HCl and NaCl run the QEq fallback);
T44 fails everywhere (best `coul-dsf` 17.5 of 20.9 kJ/mol); T48 passes for
every DSF preset except `eeqbc-dsf` and `qeq-dsf`. The Seed_Sweep is
unchanged except T5 (`coul-dsf` 6/6 against 5/6 under `baseline`, `g15-lj`
and `g18-cells` 5/6). No Threshold_Update was proposed or approved.

**Charge_Model decision: SQE.** `sqe-dsf` is accepted and EEQBC is not:
`eeqbc-dsf` has no Realism_Gain, exceeds T48 (2.96× against 1.74×), and
its charges are about 40 % of SQE's (H₂O 0.755 D, water dimer 0.06 kJ/mol).
SQE runs the QEq fallback in 18 of the 38 scenes (13 of the 29 pre-Phase-B
scenes: every scene with Na or Ca, or a H–H, H–F, H–Cl, F–F, Cl–Cl or O–F
edge; per-scene list `.check/t527/charge-model-coverage.tsv`); EEQBC covers
all 38. Details: [docs/physics-electrostatics-fold.md](docs/physics-electrostatics-fold.md)
("Phase B fold decisions"; moved out of `docs/physics-electrostatics.md` by
task 5.28).

**DSF α:** the DSF − Ewald sweep (`wasm-kernel/tests/dsf_alpha_sweep.rs`,
`water_liquid` and `nacl_crystal`) selects α = 0.0005 pm⁻¹ (largest
snapshot spread of E_DSF − E_Ewald 0.082 kJ/mol per atom, against 0.258 at
the default 0.0025). The existing DSF presets are frozen by Property 1, so
the swept α is used only in the new `polar-1`. Under SQE it lowers the
charges (H₂O 1.85 → 1.40 D), so `polar-1` scores worse than `coul-dsf`. The
folded `baseline` keeps α = 0.0025.

**`polar-1`** = `sqe-dsf` with the swept α. None of `g15-lj`, `g17-excl`,
`g18-cells`, `g19-bo-dyn` was accepted, so none is part of it.

**Fold.** Four presets were accepted (`coul-dsf`, `coul-ewald`, `sqe-dsf`,
`polar-1`), and each replaces the same Coulomb term. The maintainer chose
(2026-11-27) to fold the better of `coul-dsf` and `polar-1`, which is
`coul-dsf`. Changes: `config.rs` `BASELINE` = `coul-dsf` except the name,
the old `BASELINE` renamed `PRE_B` (`baseline-pre-b`), every trial preset
rebased on `PRE_B` so its cells stay byte-identical; `legacy-40a8639` and
the golden tests are unchanged. The start-hash manifest records the changed
`baseline` cells under `allowed_changes` (preset `coul-dsf`, this report).
This closes G16, G17 and G37 in `baseline`. G15, G18 and G19 stay open in
`baseline`: their fixes exist only as the presets `g15-lj`, `g18-cells` and
`g19-bo-dyn`, which were not folded (`docs/physics-gaps.md`; task 5.28
corrected the earlier "closed" wording). The Ground-Truth table
above is from before the fold; task 5.28 re-runs the deferred Phase A tests
under the new `baseline` and `polar-1`.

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
Opened in realism-expansion Phase A (all OPEN, none closed): G38 (LEPS gate
off at every TS, PE steps), G39 (H···O in the overcoordination sum), G40
(`water_liquid` pressure), G41 (O₄/O₆/N₄ clusters from σ-only valence), G42
(ring O₃), G43 (no N≡N), G44 (H₂O₂ chain stops at OH), G45 (H–N–H 109.5°),
G46 (ions bond through neutral Morse rows), G47 (CH₄ does not ignite); G36
diagnosed (`overcoord_linear`). Approved deferrals (2026-11-24) and
follow-up tasks 5.30–5.32: "Phase A checkpoint: approved deferrals" above.
