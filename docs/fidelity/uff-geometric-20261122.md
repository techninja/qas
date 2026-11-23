# Fidelity_Report: uff-geometric (g1)

Generated 2026-11-22T05:51:55.732Z by `npm run fidelity -- --item uff-geometric --baseline baseline --candidate uff-geometric`.

- Baseline_Variant: `baseline`
- Candidate_Variant: `uff-geometric`
- Matrix_Sweep: 294 cells in one run; rows in `.check/sweeps/fidelity-g1-20261122T055155Z.jsonl`
- Reference_Dataset: `realism.v1`; entries used: `h2o.r_oh`, `h2o.theta_hoh`, `water.rdf_oo_peak`, `water.self_diffusion`, `ar2.r_e`, `ar2.well_depth`

## Verdict: **keep-baseline**

- Realism_Gain: no (Fidelity_Score 0.2299 → 0.8634)
- Baseline_Tests passing: baseline 10/11, candidate 6/11
- Failing: T1, T3, T4, T5, T10
- Unapproved Threshold_Updates: T1, T3, T4, T5, T10
- Missing required tests: none

## Realism_Metrics

| Metric | Reference | Baseline | err | Candidate | err |
|---|---|---|---|---|---|
| `h2o.r_oh` | 95.78 ± 0.05 pm | 97.6506 | 1.95% | 125.177 | 30.69% |
| `h2o.theta_hoh` | 104.48 ± 0.1 deg | 112.2515 | 7.44% | 90.6669 | 13.22% |
| `water.rdf_oo_peak` | 280 ± 2 pm | 272.5 | 2.68% | 122.5 | 56.25% |
| `water.self_diffusion` | 2.299e-9 ± 2.000e-11 m^2/s | 1.785e-9 | 22.36% | 9.769e-9 | 324.94% |
| `ar2.r_e` | 375.7 ± 0.5 pm | 435 | 15.78% | 535 | 42.40% |
| `ar2.well_depth` | 1.191 ± 0.01 kJ/mol | 0.1461 | 87.73% | 0.5894 | 50.51% |

## Baseline_Tests

| Test | baseline | uff-geometric |
|---|---|---|
| T1 | PASS bonds=30 ke=1.67 break=false | FAIL bonds=30 ke=3.99 break=false |
| T2 | PASS bonds=30 ke=1.41 | PASS bonds=29 ke=1.77 |
| T3 | PASS first_break=1500K | FAIL first_break=500K |
| T4 | PASS bonds=12 break=false | FAIL bonds=12 break=true |
| T5 | FAIL oh=3 oo=3 hh=0 | FAIL oh=2 oo=4 hh=2 |
| T7 | PASS mean=106.0° σ=22.8° | PASS mean=104.8° σ=18.6° |
| T8 | PASS H=0.89× O=1.10× | PASS H=1.18× O=0.99× |
| T9 | PASS HF=2 FF=0 | PASS HF=2 FF=0 |
| T10 | PASS mean=108.6° σ=17.6° | FAIL mean=86.4° σ=20.0° |
| T11 | PASS OO=6 HO=12 | PASS OO=6 HO=12 |
| T6 | PASS ar_bonds=0 | PASS ar_bonds=0 |

## Failing Baseline_Tests (Req 19.7) — no Realism_Gain, for information

- **T1**: measured `bonds=30 ke=3.99 break=false`; old threshold `bonds=30 ke<2 break=false` (ke_ratio max 2); contradicted reference `bond.H-O.D` = 487.09 kJ/mol (D_e_mean; Ruscic & Bross, Active Thermochemical Tables (ATcT) v1.220, 0 K enthalpies of formation; harmonic ZPE from NIST CCCBDB (H2O)).
  Suggested Threshold_Update (needs a row in "Approved Threshold Updates" of UPGRADE_TODO.md): T1.ke_ratio 2 → 3.99; not approved, previous threshold kept.
- **T3**: measured `first_break=500K`; old threshold `1500–3500K` (first_break_k.min min 1500); contradicted reference `bond.H-O.D` = 487.09 kJ/mol (D_e_mean; Ruscic & Bross, Active Thermochemical Tables (ATcT) v1.220, 0 K enthalpies of formation; harmonic ZPE from NIST CCCBDB (H2O)).
  Suggested Threshold_Update (needs a row in "Approved Threshold Updates" of UPGRADE_TODO.md): T3.first_break_k.min 1500 → 500; not approved, previous threshold kept.
- **T4**: measured `bonds=12 break=true`; old threshold `bonds=12 break=false` (breaks eq 0); contradicted reference `bond.H-H.D` = 458.39 kJ/mol (D_e; Ruscic & Bross, Active Thermochemical Tables (ATcT) v1.220, 0 K enthalpies of formation; ω_e from Huber & Herzberg).
  Suggested Threshold_Update (needs a row in "Approved Threshold Updates" of UPGRADE_TODO.md): T4.breaks 0 → 1; not approved, previous threshold kept.
- **T5**: measured `oh=2 oo=4 hh=2`; old threshold `oh>=4 oo<=2` (oh min 4, oo max 2); contradicted reference `bond.H-O.D` = 487.09 kJ/mol (D_e_mean; Ruscic & Bross, Active Thermochemical Tables (ATcT) v1.220, 0 K enthalpies of formation; harmonic ZPE from NIST CCCBDB (H2O)).
  Suggested Threshold_Update (needs a row in "Approved Threshold Updates" of UPGRADE_TODO.md): T5.oh 4 → 2, T5.oo 2 → 4; not approved, previous threshold kept.
- **T10**: measured `mean=86.4° σ=20.0°`; old threshold `105–114° σ<25°` (mean_deg.min min 105); contradicted reference no Reference_Dataset entry.
  Suggested Threshold_Update (needs a row in "Approved Threshold Updates" of UPGRADE_TODO.md): T10.mean_deg.min 105 → 86.4; not approved, previous threshold kept.

## Method

- water: water_liquid bath 298 K, frames 300 and 900; O–H, H–O–H, g_OO pooled over both finals; D from MSD(O) between the finals over 600 frames (1.5 fs each).
- Ar₂: argon_cluster at 150 K bath, 1000 frames, 128 seeds; r_e and well depth from w(r) = −RT ln g_ArAr(r) at the measured T (dilute gas, dr 10 pm, 3-bin pooling, first well with g − 1 > 3σ_Poisson).
- Error = |sim − ref|/|ref| (absolute when ref = 0); a metric that cannot be measured counts as 100%.
- Realism_Gain: score(cand) < score(base) and no metric error grows by more than 0.05. Accept: gain and every Baseline_Test (and required test) passes, counting approved Threshold_Updates.
