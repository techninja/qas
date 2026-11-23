# Fidelity_Report: baoab (baoab)

Generated 2026-11-23T04:41:33.017Z by `npm run fidelity -- --item baoab --baseline baseline --candidate water-fix-3`.

- Baseline_Variant: `baseline`
- Candidate_Variant: `water-fix-3`
- Matrix_Sweep: 28 cells in one run; rows in `.check/sweeps/fidelity-baoab-20261123T044133Z.jsonl`
- Reference_Dataset: `realism.v1`; entries used: `water.self_diffusion`, `mb.speed_distribution`

## Verdict: **keep-baseline**

- Realism_Gain: no (Fidelity_Score 0.0475 → 0.0481)
- Baseline_Tests passing: baseline 10/11, candidate 11/11
- Failing: none
- Unapproved Threshold_Updates: none
- Missing required tests: none

## Realism_Metrics

| Metric | Reference | Baseline | err | Candidate | err |
|---|---|---|---|---|---|
| `water.self_diffusion` | 2.299e-9 ± 2.000e-11 m^2/s | 1.785e-9 | 22.36% | 1.762e-9 | 23.34% |
| `mb.ks.H` (`mb.speed_distribution`) | 0 ± 0 KS D | 0.0156 | 1.56% | 0.0154 | 1.54% |
| `mb.ks.O` (`mb.speed_distribution`) | 0 ± 0 KS D | 0.016 | 1.60% | 0.0119 | 1.19% |
| `baoab.t.H` | 298 ± 0 K | 295.4787 | 0.85% | 292.8285 | 1.74% |
| `baoab.t.O` | 298 ± 0 K | 301.8174 | 1.28% | 301.1151 | 1.05% |
| `t15.drift` | 0 ± 0 relative | 0.0084 | 0.84% | 1.544e-5 | 0.00% |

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
- BAOAB: water_liquid 400 frames with --atoms, frames ≥ 200 every 10th; in-plane speeds vs Rayleigh (MB marginal) by two-sample KS D, per-element T vs bath.
- T15 drift: water_cluster 1000 frames, γ = 0, etot_drift_max against 0.
- Error = |sim − ref|/|ref| (absolute when ref = 0); a metric that cannot be measured counts as 100%.
- Realism_Gain: score(cand) < score(base) and no metric error grows by more than 0.05. Accept: gain and every Baseline_Test (and required test) passes, counting approved Threshold_Updates.
