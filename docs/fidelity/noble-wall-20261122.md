# Fidelity_Report: noble-wall (d3a)

Generated 2026-11-22T05:51:55.732Z by `npm run fidelity -- --item noble-wall --baseline baseline --candidate noble-wall`.

- Baseline_Variant: `baseline`
- Candidate_Variant: `noble-wall`
- Matrix_Sweep: 292 cells in one run; rows in `.check/sweeps/fidelity-d3a-20261122T055155Z.jsonl`
- Reference_Dataset: `realism.v1`; entries used: `ar2.r_e`, `ar2.well_depth`

## Verdict: **keep-baseline**

- Realism_Gain: yes (Fidelity_Score 0.5176 → 0.5127)
- Baseline_Tests + required T6, T14 passing: baseline 11/12, candidate 10/12
- Failing: T14
- Unapproved Threshold_Updates: none
- Missing required tests: none
- Known failures not worse than baseline (`fold.KNOWN_FAILURES`): T5

## Realism_Metrics

| Metric | Reference | Baseline | err | Candidate | err |
|---|---|---|---|---|---|
| `ar2.r_e` | 375.7 ± 0.5 pm | 435 | 15.78% | 435 | 15.78% |
| `ar2.well_depth` | 1.191 ± 0.01 kJ/mol | 0.1461 | 87.73% | 0.1576 | 86.76% |

## Baseline_Tests

| Test | baseline | noble-wall |
|---|---|---|
| T1 | PASS bonds=30 ke=1.67 break=false | PASS bonds=30 ke=1.67 break=false |
| T2 | PASS bonds=30 ke=1.41 | PASS bonds=30 ke=1.41 |
| T3 | PASS first_break=1500K | PASS first_break=1500K |
| T4 | PASS bonds=12 break=false | PASS bonds=12 break=false |
| T5 | FAIL oh=3 oo=3 hh=0 | FAIL oh=3 oo=3 hh=0 |
| T7 | PASS mean=106.0° σ=22.8° | PASS mean=106.0° σ=22.8° |
| T8 | PASS H=0.89× O=1.10× | PASS H=0.89× O=1.10× |
| T9 | PASS HF=2 FF=0 | PASS HF=2 FF=0 |
| T10 | PASS mean=108.6° σ=17.6° | PASS mean=109.3° σ=4.7° |
| T11 | PASS OO=6 HO=12 | PASS OO=6 HO=12 |
| T6 | PASS ar_bonds=0 | PASS ar_bonds=0 |
| T14 | PASS nn0_pm=470.52 nn_final_pm=463.265 | FAIL nn0_pm=470.52 nn_final_pm=470.79 |

## Failing Baseline_Tests (Req 19.7)

- **T14**: measured `nn0_pm=470.52 nn_final_pm=470.79`; old threshold `nn_final_pm=< nn0_pm`; contradicted reference `ar2.well_depth` = 1.191 kJ/mol (D_e; Aziz, J. Chem. Phys. 99, 4518 (1993), ε/k = 143.25 K).

## Method

- Ar₂: argon_cluster at 150 K bath, 1000 frames, 128 seeds; r_e and well depth from w(r) = −RT ln g_ArAr(r) at the measured T (dilute gas, dr 10 pm, 3-bin pooling, first well with g − 1 > 3σ_Poisson).
- Error = |sim − ref|/|ref| (absolute when ref = 0); a metric that cannot be measured counts as 100%.
- Realism_Gain: score(cand) < score(base) and no metric error grows by more than 0.05. Accept: gain and every Baseline_Test (and required test) passes, counting approved Threshold_Updates.
