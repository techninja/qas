# Fidelity_Report: bond_table (bond_table)

Generated 2026-11-22T06:08:59.382Z by `npm run fidelity -- --item bond_table --baseline baseline --candidate bt-h-h`.

- Baseline_Variant: `baseline`
- Candidate_Variant: `bt-h-h`
- Matrix_Sweep: 38 cells in one run; rows in `.check/sweeps/fidelity-bond_table-20261122T060859Z.jsonl`
- Reference_Dataset: `realism.v1`; entries used: `h2o.r_oh`, `bond.H-H.r`, `bond.H-H.D`, `bond.H-H.omega`

## Verdict: **keep-baseline**

- Realism_Gain: yes (Fidelity_Score 0.0273 → 0.0058)
- Baseline_Tests passing: baseline 10/11, candidate 9/11
- Failing: T5, T10
- Unapproved Threshold_Updates: T5, T10
- Missing required tests: none

## Realism_Metrics

| Metric | Reference | Baseline | err | Candidate | err |
|---|---|---|---|---|---|
| `h2o.r_oh` | 95.78 ± 0.05 pm | 97.6506 | 1.95% | 97.738 | 2.04% |
| `table.H-H.r0` (`bond.H-H.r`) | 74.144 ± 0.001 pm | 74 | 0.19% | 74 | 0.19% |
| `table.H-H.De` (`bond.H-H.D`) | 458.39 ± 0.4 kJ/mol | 432 | 5.76% | 458.39 | 0.00% |
| `table.H-H.omega` (`bond.H-H.omega`) | 4401.21 ± 0.1 cm^-1 | 4268.6472 | 3.01% | 4397.096 | 0.09% |

Reference entries that affect the item with no simulated metric in this report (table-only quantities, identical for both variants): 104 (bond.F-H.r, bond.F-H.D, bond.F-H.omega, bond.Cl-H.r, bond.Cl-H.D, bond.Cl-H.omega, bond.H-Br.r, bond.H-Br.D, bond.H-Br.omega, bond.H-I.r, bond.H-I.D, bond.H-I.omega, …).

## Baseline_Tests

| Test | baseline | bt-h-h |
|---|---|---|
| T1 | PASS bonds=30 ke=1.67 break=false | PASS bonds=30 ke=1.67 break=false |
| T2 | PASS bonds=30 ke=1.41 | PASS bonds=30 ke=1.41 |
| T3 | PASS first_break=1500K | PASS first_break=1500K |
| T4 | PASS bonds=12 break=false | PASS bonds=12 break=false |
| T5 | FAIL oh=3 oo=3 hh=0 | FAIL oh=0 oo=3 hh=0 |
| T7 | PASS mean=106.0° σ=22.8° | PASS mean=106.3° σ=22.9° |
| T8 | PASS H=0.89× O=1.10× | PASS H=0.89× O=1.10× |
| T9 | PASS HF=2 FF=0 | PASS HF=2 FF=0 |
| T10 | PASS mean=108.6° σ=17.6° | FAIL mean=100.9° σ=25.0° |
| T11 | PASS OO=6 HO=12 | PASS OO=6 HO=12 |
| T6 | PASS ar_bonds=0 | PASS ar_bonds=0 |

## Failing Baseline_Tests (Req 19.7)

- **T5**: measured `oh=0 oo=3 hh=0`; old threshold `oh>=4 oo<=2` (oh min 4, oo max 2); contradicted reference `bond.H-O.D` = 487.09 kJ/mol (D_e_mean; Ruscic & Bross, Active Thermochemical Tables (ATcT) v1.220, 0 K enthalpies of formation; harmonic ZPE from NIST CCCBDB (H2O)).
  Suggested Threshold_Update (needs a row in "Approved Threshold Updates" of UPGRADE_TODO.md): T5.oh 4 → 0, T5.oo 2 → 3; not approved, previous threshold kept.
- **T10**: measured `mean=100.9° σ=25.0°`; old threshold `105–114° σ<25°` (mean_deg.min min 105); contradicted reference no Reference_Dataset entry.
  Suggested Threshold_Update (needs a row in "Approved Threshold Updates" of UPGRADE_TODO.md): T10.mean_deg.min 105 → 100.9; not approved, previous threshold kept.

## Method

- water: water_liquid bath 298 K, frames 300 and 900; O–H, H–O–H, g_OO pooled over both finals; D from MSD(O) between the finals over 600 frames (1.5 fs each).
- BOND_TABLE pair metrics: r0, De, and ω = α·√(2De/μ) (IUPAC atomic weights) of each pair whose entry differs between the variants, from `BOND_TABLE` with the preset's `pair_overrides` (config.rs) applied; no simulation. Only like-kind reference entries (r_e, D_e, ω_e) count.
- Error = |sim − ref|/|ref| (absolute when ref = 0); a metric that cannot be measured counts as 100%.
- Realism_Gain: score(cand) < score(base) and no metric error grows by more than 0.05. Accept: gain and every Baseline_Test (and required test) passes, counting approved Threshold_Updates.
