# Phase B fold decisions (task 5.27, 2026-11-27)

Part of [physics-electrostatics.md](physics-electrostatics.md) (moved here
unchanged by task 5.28 for the 500-line docs rule; EEQBC details in
[physics-electrostatics-eeqbc.md](physics-electrostatics-eeqbc.md)). The
task 5.28 re-run of the deferred Phase A tests is at the end.

Every preset was compared with the then-current `baseline` (now
`baseline-pre-b`, Fidelity_Score 0.2043) in a `--phase B` Fidelity_Report of
item `polarity` (Realism_Metrics: H₂O r_OH and θ, g_OO first peak,
self-diffusion, Ar₂ r_e and well depth, T15 drift; plus the Phase B
Target_Tests, the Seed_Sweep, and the T22/T25/T48 timings). Full table in
`UPGRADE_TODO.md` ("Phase B presets (task 5.27): dispositions").

## Charge_Model: SQE accepted, EEQBC rejected

| | `sqe-dsf` | `eeqbc-dsf` | head to head (`sqe-dsf` → `eeqbc-dsf`) |
|---|---|---|---|
| Fidelity_Score (baseline 0.2043) | 0.2006, accept | 0.2113, keep-baseline | 0.2006 → 0.2113 |
| Baseline_Tests | 11/11 | 11/11 | 11/11 both |
| T48 (× `baseline`, budget 2.0) | 1.74 | 2.96, budget exceeded | 2.92 |
| T22 / T25 ms | 0.66 / 3.74 | 1.22 / 6.98 | – |
| T42 H₂O dipole (ref 1.855 D) | 1.851 D | 0.755 D | – |
| T44 dimer D_e (ref 20.88 kJ/mol) | 14.15 | 0.06 | – |
| g_OO first peak (ref 280 pm) | 302.5 pm | 332.5 pm | +10.7 pp |
| Scenes on the QEq fallback | 18 of 38 (13 of the 29 pre-Phase-B scenes) | 0 | – |

Reports: [polarity-sqe-dsf](fidelity/polarity-sqe-dsf-20261127.md),
[polarity-eeqbc-dsf](fidelity/polarity-eeqbc-dsf-20261127.md),
[polarity-sqe-vs-eeqbc](fidelity/polarity-sqe-vs-eeqbc-20261127.md) (the head
to head, `--baseline sqe-dsf --candidate eeqbc-dsf`); the T48 cost table is
read from `.check/t534/bench.json` in each report. The Ewald variants exceed
budgets: `sqe-ewald` T25 42.4 ms and T48 2.40×, `eeqbc-ewald` T25 22.6 ms and
T48 3.33× (`eeqbc-ewald` has a Realism_Gain, 0.1894, but is blocked by the
budgets). The reference presets, for contrast only: `qeq-dsf` 5.25 and
`qeq-ewald` 2.39, both failing T1, T7, T8, T11.

Fallback coverage per scene under `sqe-dsf` (the `[charge_model]` run
header, `.check/t527/charge-model-coverage.tsv`): the QEq fallback runs in
`hf_water`, `h2_f2`, `nacl_water`, `knallgas`, `neutralization`,
`sodium_water`, `knallgas_3d`, `knallgas_3d_ign`, `h2_cl2`,
`nacl_dissolve_3d`, `caf2_precipitate`, `caf2_control`, `n2_h2` and the Phase B
scenes `mol_hf`, `mol_hcl`, `mol_nacl`, `nacl_crystal`, `nh3_hcl` (missing
rows: Na, Ca, and the pairs H–H, H–F, H–Cl, F–F, Cl–Cl, O–F and the Na/Ca
pairs). EEQBC covers every scene but its charges are about 40 % of the SQE
and reference values (H₂O 0.76 D), which removes the hydrogen-bond
attraction (dimer 0.06 kJ/mol).

Decision: the Charge_Model is **SQE** (`sqe-dsf`), and `polar-1` is built on
it. EEQBC stays selectable as the full-element reference for Phase C.

## DSF α sweep

`wasm-kernel/tests/dsf_alpha_sweep.rs` (ignored diagnostic; output
`.check/t527/dsf-alpha-sweep.out`): `water_liquid` and `nacl_crystal`, five
snapshots 25 frames apart under `coul-ewald`, the force pass under `coul-ewald`
and under `coul-dsf` with α replaced, R_c = 800 pm.

| α (pm⁻¹) | water spread ΔE (kJ/mol/atom) | water rms ΔF/F | NaCl spread ΔE | NaCl rms ΔF/F |
|---|---|---|---|---|
| 0 | 0.0847 | 0.090 | 0.0850 | 0.474 |
| 0.0005 | 0.0810 | 0.089 | 0.0821 | 0.471 |
| 0.0010 | 0.0628 | 0.083 | 0.0854 | 0.468 |
| 0.0015 | 0.0429 | 0.078 | 0.1397 | 0.511 |
| 0.0020 | 0.0483 | 0.089 | 0.2257 | 0.627 |
| 0.0025 (`coul-dsf`, now `baseline`) | 0.0966 | 0.128 | 0.2578 | 0.743 |
| 0.0030 | 0.1907 | 0.188 | 0.2038 | 0.806 |
| 0.0035 | 0.3276 | 0.260 | 0.1095 | 0.853 |
| 0.0040 | 0.5011 | 0.341 | 0.0377 | 0.905 |

The "spread" is the standard deviation of E_DSF − E_Ewald over the snapshots,
the configuration-dependent energy error. The mean offset (−18 to −67 kJ/mol
per atom in water, +1420 to +1500 in `nacl_crystal`) is nearly constant over
the snapshots, so it changes no force and no energy difference. It grows
with the excluded pairs (intramolecular water pairs; in `nacl_crystal` the
Na–Cl neighbours with BO_σ > BO_ON), which the Ewald sum removes with its
−erf(αr)/r correction while DSF only omits them, and with the DSF self term;
the sweep does not split the offset into these parts. The rule (α
minimising the larger of the two spreads) selects **α = 0.0005 pm⁻¹**; 0 to
0.0010 lie within 4 %, and the default 0.0025 has three times the spread.
The NaCl force error is 47–90 % at every α. The likely cause is the same
exclusion of the Na–Cl nearest neighbours, which leaves a non-neutral cutoff
sphere; the sweep does not separate it.

`polar-1` = `sqe-dsf` with α = 0.0005 pm⁻¹. It is accepted (0.2006 → 0.1968
against `baseline-pre-b`, T48 1.57×), but the smaller α lowers the SQE
charges: H₂O dipole 1.40 D (1.85 under `sqe-dsf`), T44 dimer 7.3 kJ/mol
(14.2). The sweep used fixed charges; under SQE α also enters the
hardness matrix through the DSF self term. Report:
[polarity-polar-1](fidelity/polarity-polar-1-20261127.md).

## What was folded

`coul-dsf` (fixed charges, DSF α = 0.0025 pm⁻¹, strict exclusion) had the
lowest Fidelity_Score of the foldable accepted presets (0.1931; `polar-1`
0.1968, `sqe-dsf` 0.2006; `coul-ewald` 0.1907 cannot be `baseline` because
it rejects `water_vapor`) and was folded into `baseline` (maintainer choice:
fold the better of `coul-dsf` and `polar-1`). The Charge_Model presets
(`sqe-*`, `eeqbc-*`, `polar-1`) stay opt-in and are built on `baseline-pre-b`.


## Task 5.28: deferred Phase A tests under the folded `baseline` and `polar-1`

`node scripts/validate.js T24 T27 T28 T30 T31 T32 T33 T34 T37 T38 T39 T41
T66 T12 T18 --config <preset>`, 2026-11-27, outputs in `.check/t528/`.
Per-seed values are in `UPGRADE_TODO.md` ("Phase A checkpoint: approved
deferrals" and the Ground-Truth table). `baseline-pre-b` is the checkpoint-4
`baseline`. Every test still fails under both presets.

| Test | `baseline-pre-b` (checkpoint 4) | `baseline` (DSF, fixed charges) | `polar-1` (SQE, α 0.0005) |
|---|---|---|---|
| T24 `knallgas_3d_ign` | H₂O 28–33, 2/6 | 28–33, 1/6 | 17–31, 0/6 |
| T24 `knallgas` (not deferred) | 4–6, 6/6 | 3–7, 5/6 | 4–6, 6/6 |
| T27 `oh_h2` barrier | 27.998 kJ/mol | 28.005 | 27.998 |
| T28 CO₂ / H₂O | 0 / 0 on 6/6 | 0 / 0 | 0 / 0 |
| T30 OH⁻ converted of 4 | 0–2 | 0–2 | 0 (marker charge overwritten) |
| T31 r_NaO / n_hyd | 302–380 pm / 0.7–4.0 | 277–284 / 4.6–6.3 | 347–382 / 2.3–4.2 |
| T32 f_CaF − f_NaCl | −0.39…−0.06, 0/6 | +0.13…+0.50, 4/6 | −0.28…+0.08, 0/6 |
| T33 rate / O₂ ≥ 1 | 6/6 / 3/6 | 6/6 / 1/6 | 0/6 / 0/6 (no H₂O₂ reacts) |
| T34 O₃ geometry | 60° rings, 153–155 pm | identical | identical |
| T37 Ar g(r) peak | 279–305 pm | identical | identical |
| T38 cluster fraction 60 K | 0.000 | identical | identical |
| T39 g_OO peak / P | 291–305 pm / ≈ 7800 bar | 264–299 / 2318–2702 | 295–301 / 5068–5519 |
| T41 largest H-bond cluster | 0.11–0.17 | 0.74–0.83 | 0.32–0.40 |
| T66 SO barriers | 0/3 | identical (`so-quench`) | identical |
| T12 / T18 | 0 / 0 | 0 / 0 | 0 / 0 |

Findings:

- The DSF term on fixed charges moves the water and ion tests toward their
  targets: T41 goes from 0.11–0.17 to 0.74–0.83 (1.8–1.9
  H-bonds per molecule against ≈ 3.6), the `water_liquid` pressure from
  ≈ 7800 to 2300–2700 bar (G40), the T31 Na⁺ hydration number into its band
  on every seed, and T32 from all negative to 4 of 6 seeds. G39 (the H···O
  contact in the overcoordination sum) and G46 (charge-blind Morse pairs)
  still keep them from passing; T31's Na–O shell sits about 35 pm too far
  out (277–284 against 243 ± 14 pm).
- The fold changes scenes without charges as well (T24, T27), because the
  strict exclusion also gates LJ. In T24 `knallgas` seed +0 now gives 3 H₂O
  (need 4), so T24 `knallgas` no longer passes on every seed; T5 still
  passes (`oh=11 oo=1 hh=3`).
- `polar-1` is worse than `baseline` on every changed test. Its smaller α
  lowers the SQE charges (H₂O 1.40 D), so T39 and T41 lose most of the
  cohesion gain; the ion scenes run the QEq fallback (Na, Ca), which is
  worse than `baseline-pre-b` on T31; and no H₂O₂ decomposes in T33. T30
  identifies OH⁻ by the fixed charge −1.33 on its O, which a Charge_Model
  overwrites, so T30 cannot be measured under `polar-1` as defined.
- T34, T37, T38 and T66 are identical under all three presets: their scenes
  carry no charges, Ar never bonds, and T66 always runs `so-quench`. T37 and
  T38 wait for G15, which was not folded.
