# Fidelity_Report: bond_table (bond_table)

Generated 2026-11-23T04:34:48.163Z by `npm run fidelity -- --item bond_table --baseline baseline --candidate water-fix-3`.

- Baseline_Variant: `baseline`
- Candidate_Variant: `water-fix-3`
- Matrix_Sweep: 24 cells in one run; rows in `.check/sweeps/fidelity-bond_table-20261123T043448Z.jsonl`
- Reference_Dataset: `realism.v1`; entries used: `h2o.r_oh`, `bond.H-O.omega`

## Verdict: **accept**

- Realism_Gain: yes (Fidelity_Score 0.0241 → 0.0046)
- Baseline_Tests passing: baseline 10/11, candidate 11/11
- Failing: none
- Unapproved Threshold_Updates: none
- Missing required tests: none

## Realism_Metrics

| Metric | Reference | Baseline | err | Candidate | err |
|---|---|---|---|---|---|
| `h2o.r_oh` | 95.78 ± 0.05 pm | 97.6506 | 1.95% | 96.886 | 1.15% |
| `table.H-O.r0` (`h2o.r_oh`) | 95.78 ± 0.05 pm | 96 | 0.23% | 96 | 0.23% |
| `table.H-O.omega` (`bond.H-O.omega`) | 3832 ± 3 cm^-1 | 3638.9194 | 5.04% | 3831.992 | 0.00% |

Reference entries that affect the item with no simulated metric in this report (table-only quantities, identical for both variants): 106 (bond.H-H.r, bond.H-H.D, bond.H-H.omega, bond.F-H.r, bond.F-H.D, bond.F-H.omega, bond.Cl-H.r, bond.Cl-H.D, bond.Cl-H.omega, bond.H-Br.r, bond.H-Br.D, bond.H-Br.omega, …).

## Baseline_Tests

| Test | baseline | water-fix-3 |
|---|---|---|
| T1 | PASS bonds=30 ke=1.67 break=false | PASS bonds=30 ke=1.72 break=false |
| T2 | PASS bonds=30 ke=1.41 | PASS bonds=30 ke=1.27 |
| T3 | FAIL D_e=78.71kJ/mol r_e=96.0pm pe_well=459.00kJ/mol | PASS D_e=486.73kJ/mol r_e=96.0pm pe_well=487.09kJ/mol |
| T4 | PASS bonds=12 break=false | PASS bonds=12 break=false |
| T5 | PASS oh=4 oo=1 hh=0 | PASS oh=13 oo=1 hh=2 |
| T7 | PASS mean=106.0° σ=22.8° | PASS mean=101.1° σ=21.2° |
| T8 | PASS H=0.89× O=1.10× | PASS H=1.26× O=0.97× |
| T9 | PASS HF=2 FF=0 | PASS HF=2 FF=1 |
| T10 | PASS mean=108.6° σ=17.6° | PASS mean=109.2° σ=6.9° |
| T11 | PASS OO=6 HO=12 | PASS OO=6 HO=12 |
| T6 | PASS ar_bonds=0 | PASS ar_bonds=0 |

## Method

- water: water_liquid bath 298 K, frames 300 and 900; O–H, H–O–H, g_OO pooled over both finals; D from MSD(O) between the finals over 600 frames (1.5 fs each).
- BOND_TABLE pair metrics: r0, De, and ω = α·√(2De/μ) (IUPAC atomic weights) of each pair whose entry differs between the variants, from `BOND_TABLE` with the preset's `pair_overrides` (config.rs) applied; no simulation. Only like-kind reference entries (r_e, D_e, ω_e) count.
- Error = |sim − ref|/|ref| (absolute when ref = 0); a metric that cannot be measured counts as 100%.
- Realism_Gain: score(cand) < score(base) and no metric error grows by more than 0.05. Accept: gain and every Baseline_Test (and required test) passes, counting approved Threshold_Updates.
