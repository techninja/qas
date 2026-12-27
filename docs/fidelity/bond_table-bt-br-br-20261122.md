# Fidelity_Report: bond_table (bond_table)

Generated 2026-11-22T06:26:50.394Z by `npm run fidelity -- --item bond_table --baseline baseline --candidate bt-br-br`.

- Baseline_Variant: `baseline`
- Candidate_Variant: `bt-br-br`
- Matrix_Sweep: 38 cells in one run; rows in `.check/sweeps/fidelity-bond_table-20261122T062650Z.jsonl`
- Reference_Dataset: `realism.v1`; entries used: `h2o.r_oh`, `bond.Br-Br.r`, `bond.Br-Br.D`, `bond.Br-Br.omega`

## Verdict: **accept**

- Realism_Gain: yes (Fidelity_Score 0.0254 → 0.0062)
- Baseline_Tests passing: baseline 10/11, candidate 10/11
- Failing: none
- Unapproved Threshold_Updates: none
- Missing required tests: none
- Known failures not worse than baseline (`fold.KNOWN_FAILURES`): T5

## Realism_Metrics

| Metric | Reference | Baseline | err | Candidate | err |
|---|---|---|---|---|---|
| `h2o.r_oh` | 95.78 ± 0.05 pm | 97.6506 | 1.95% | 97.6506 | 1.95% |
| `table.Br-Br.r0` (`bond.Br-Br.r`) | 228.105 ± 0.001 pm | 228 | 0.05% | 228 | 0.05% |
| `table.Br-Br.De` (`bond.Br-Br.D`) | 192.1 ± 0.2 kJ/mol | 193 | 0.47% | 193 | 0.47% |
| `table.Br-Br.omega` (`bond.Br-Br.omega`) | 325.321 ± 0.01 cm^-1 | 300.3276 | 7.68% | 325.3274 | 0.00% |

Reference entries that affect the item with no simulated metric in this report (table-only quantities, identical for both variants): 104 (bond.H-H.r, bond.H-H.D, bond.H-H.omega, bond.F-H.r, bond.F-H.D, bond.F-H.omega, bond.Cl-H.r, bond.Cl-H.D, bond.Cl-H.omega, bond.H-Br.r, bond.H-Br.D, bond.H-Br.omega, …).

## Baseline_Tests

| Test | baseline | bt-br-br |
|---|---|---|
| T1 | PASS bonds=30 ke=1.67 break=false | PASS bonds=30 ke=1.67 break=false |
| T2 | PASS bonds=30 ke=1.41 | PASS bonds=30 ke=1.41 |
| T3 | PASS first_break=1500K | PASS first_break=1500K |
| T4 | PASS bonds=12 break=false | PASS bonds=12 break=false |
| T5 | FAIL oh=3 oo=3 hh=0 | FAIL oh=3 oo=3 hh=0 |
| T7 | PASS mean=106.0° σ=22.8° | PASS mean=106.0° σ=22.8° |
| T8 | PASS H=0.89× O=1.10× | PASS H=0.89× O=1.10× |
| T9 | PASS HF=2 FF=0 | PASS HF=2 FF=0 |
| T10 | PASS mean=108.6° σ=17.6° | PASS mean=108.6° σ=17.6° |
| T11 | PASS OO=6 HO=12 | PASS OO=6 HO=12 |
| T6 | PASS ar_bonds=0 | PASS ar_bonds=0 |

## Method

- water: water_liquid bath 298 K, frames 300 and 900; O–H, H–O–H, g_OO pooled over both finals; D from MSD(O) between the finals over 600 frames (1.5 fs each).
- BOND_TABLE pair metrics: r0, De, and ω = α·√(2De/μ) (IUPAC atomic weights) of each pair whose entry differs between the variants, from `BOND_TABLE` with the preset's `pair_overrides` (config.rs) applied; no simulation. Only like-kind reference entries (r_e, D_e, ω_e) count.
- Error = |sim − ref|/|ref| (absolute when ref = 0); a metric that cannot be measured counts as 100%.
- Realism_Gain: score(cand) < score(base) and no metric error grows by more than 0.05. Accept: gain and every Baseline_Test (and required test) passes, counting approved Threshold_Updates.
