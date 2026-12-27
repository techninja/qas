# Fidelity_Report: bond_table (bond_table)

Generated 2026-11-23T04:42:46.246Z by `npm run fidelity -- --item bond_table --baseline baseline --candidate water-fix-2`.

- Baseline_Variant: `baseline`
- Candidate_Variant: `water-fix-2`
- Matrix_Sweep: 24 cells in one run; rows in `.check/sweeps/fidelity-bond_table-20261123T044246Z.jsonl`
- Reference_Dataset: `realism.v1`; entries used: `h2o.r_oh`

## Verdict: **keep-baseline**

- Realism_Gain: yes (Fidelity_Score 0.0195 → 0.0122)
- Baseline_Tests passing: baseline 10/11, candidate 10/11
- Failing: T3
- Unapproved Threshold_Updates: none
- Missing required tests: none

## Realism_Metrics

| Metric | Reference | Baseline | err | Candidate | err |
|---|---|---|---|---|---|
| `h2o.r_oh` | 95.78 ± 0.05 pm | 97.6506 | 1.95% | 96.9487 | 1.22% |

Reference entries that affect the item with no simulated metric in this report (table-only quantities, identical for both variants): 107 (bond.H-H.r, bond.H-H.D, bond.H-H.omega, bond.F-H.r, bond.F-H.D, bond.F-H.omega, bond.Cl-H.r, bond.Cl-H.D, bond.Cl-H.omega, bond.H-Br.r, bond.H-Br.D, bond.H-Br.omega, …).

## Baseline_Tests

| Test | baseline | water-fix-2 |
|---|---|---|
| T1 | PASS bonds=30 ke=1.67 break=false | PASS bonds=30 ke=1.73 break=false |
| T2 | PASS bonds=30 ke=1.41 | PASS bonds=30 ke=1.24 |
| T3 | FAIL D_e=78.71kJ/mol r_e=96.0pm pe_well=459.00kJ/mol | FAIL D_e=458.64kJ/mol r_e=96.0pm pe_well=459.00kJ/mol |
| T4 | PASS bonds=12 break=false | PASS bonds=12 break=false |
| T5 | PASS oh=4 oo=1 hh=0 | PASS oh=12 oo=1 hh=2 |
| T7 | PASS mean=106.0° σ=22.8° | PASS mean=101.6° σ=21.2° |
| T8 | PASS H=0.89× O=1.10× | PASS H=1.14× O=1.03× |
| T9 | PASS HF=2 FF=0 | PASS HF=2 FF=1 |
| T10 | PASS mean=108.6° σ=17.6° | PASS mean=109.2° σ=6.9° |
| T11 | PASS OO=6 HO=12 | PASS OO=6 HO=12 |
| T6 | PASS ar_bonds=0 | PASS ar_bonds=0 |

## Failing Baseline_Tests (Req 19.7)

- **T3**: measured `D_e=458.64kJ/mol r_e=96.0pm pe_well=459.00kJ/mol`; old threshold `D_e 461.74–512.44 kJ/mol (bond.H-O.D 487.09 D_e_mean), r_e 90.94–100.62 pm (h2o.r_oh 95.78 r_e)`; contradicted reference `bond.H-O.D` = 487.09 kJ/mol (D_e_mean; Ruscic & Bross, Active Thermochemical Tables (ATcT) v1.220, 0 K enthalpies of formation; harmonic ZPE from NIST CCCBDB (H2O)).

## Method

- water: water_liquid bath 298 K, frames 300 and 900; O–H, H–O–H, g_OO pooled over both finals; D from MSD(O) between the finals over 600 frames (1.5 fs each).
- Error = |sim − ref|/|ref| (absolute when ref = 0); a metric that cannot be measured counts as 100%.
- Realism_Gain: score(cand) < score(base) and no metric error grows by more than 0.05. Accept: gain and every Baseline_Test (and required test) passes, counting approved Threshold_Updates.
