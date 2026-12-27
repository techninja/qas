# Fidelity_Report: conservative-bo (d3)

Generated 2026-11-22T05:51:55.737Z by `npm run fidelity -- --item conservative-bo --baseline baseline --candidate conservative-bo`.

- Baseline_Variant: `baseline`
- Candidate_Variant: `conservative-bo`
- Matrix_Sweep: 40 cells in one run; rows in `.check/sweeps/fidelity-d3-20261122T055155Z.jsonl`
- Reference_Dataset: `realism.v1`; entries used: `h2o.r_oh`

## Verdict: **keep-baseline**

- Realism_Gain: yes (Fidelity_Score 0.014 → 0.0011)
- Baseline_Tests passing: baseline 10/11, candidate 8/11
- Failing: T3, T9
- Unapproved Threshold_Updates: T9
- Missing required tests: none
- Known failures not worse than baseline (`fold.KNOWN_FAILURES`): T5

## Realism_Metrics

| Metric | Reference | Baseline | err | Candidate | err |
|---|---|---|---|---|---|
| `h2o.r_oh` | 95.78 ± 0.05 pm | 97.6506 | 1.95% | 95.9667 | 0.19% |
| `t15.drift` | 0 ± 0 relative | 0.0084 | 0.84% | 1.793e-4 | 0.02% |

Reference entries that affect the item with no simulated metric in this report (table-only quantities, identical for both variants): 71 (bond.H-H.r, bond.H-H.omega, bond.F-H.r, bond.F-H.omega, bond.Cl-H.r, bond.Cl-H.omega, bond.H-Br.r, bond.H-Br.omega, bond.H-I.r, bond.H-I.omega, bond.F-F.r, bond.F-F.omega, …).

## Baseline_Tests

| Test | baseline | conservative-bo |
|---|---|---|
| T1 | PASS bonds=30 ke=1.67 break=false | PASS bonds=30 ke=1.59 break=false |
| T2 | PASS bonds=30 ke=1.41 | PASS bonds=30 ke=1.48 |
| T3 | PASS first_break=1500K | FAIL first_break=noneK |
| T4 | PASS bonds=12 break=false | PASS bonds=12 break=false |
| T5 | FAIL oh=3 oo=3 hh=0 | FAIL oh=10 oo=3 hh=0 |
| T7 | PASS mean=106.0° σ=22.8° | PASS mean=104.1° σ=22.3° |
| T8 | PASS H=0.89× O=1.10× | PASS H=1.07× O=1.07× |
| T9 | PASS HF=2 FF=0 | FAIL HF=0 FF=4 |
| T10 | PASS mean=108.6° σ=17.6° | PASS mean=109.3° σ=4.9° |
| T11 | PASS OO=6 HO=12 | PASS OO=6 HO=12 |
| T6 | PASS ar_bonds=0 | PASS ar_bonds=0 |

## Failing Baseline_Tests (Req 19.7)

- **T3**: measured `first_break=noneK`; old threshold `1500–3500K` (first_break_k.min min 1500, first_break_k.max max 3500); contradicted reference `bond.H-O.D` = 487.09 kJ/mol (D_e_mean; Ruscic & Bross, Active Thermochemical Tables (ATcT) v1.220, 0 K enthalpies of formation; harmonic ZPE from NIST CCCBDB (H2O)).
- **T9**: measured `HF=0 FF=4`; old threshold `HF>=2 FF<=2` (hf min 2, ff max 2); contradicted reference `bond.F-H.D` = 590.72 kJ/mol (D_e; Ruscic & Bross, Active Thermochemical Tables (ATcT) v1.220, 0 K enthalpies of formation; ω_e from Huber & Herzberg).
  Suggested Threshold_Update (needs a row in "Approved Threshold Updates" of UPGRADE_TODO.md): T9.hf 2 → 0, T9.ff 2 → 4; not approved, previous threshold kept.

## Method

- water: water_liquid bath 298 K, frames 300 and 900; O–H, H–O–H, g_OO pooled over both finals; D from MSD(O) between the finals over 600 frames (1.5 fs each).
- T15 drift: water_cluster 1000 frames, γ = 0, etot_drift_max against 0.
- Error = |sim − ref|/|ref| (absolute when ref = 0); a metric that cannot be measured counts as 100%.
- Realism_Gain: score(cand) < score(base) and no metric error grows by more than 0.05. Accept: gain and every Baseline_Test (and required test) passes, counting approved Threshold_Updates.
