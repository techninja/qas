# Fidelity_Report: polarity (polarity)

Generated 2026-11-27T10:57:00.028Z by `npm run fidelity -- --item polarity --baseline baseline --candidate eeqbc-dsf --phase B`.

- Baseline_Variant: `baseline`
- Candidate_Variant: `eeqbc-dsf`
- Matrix_Sweep: 390 cells in one run; rows in `.check/sweeps/fidelity-polarity-20261127T105700Z.jsonl`
- Reference_Dataset: `realism.v1`; entries used: `h2o.r_oh`, `h2o.theta_hoh`, `water.rdf_oo_peak`, `water.self_diffusion`, `ar2.r_e`, `ar2.well_depth`

## Verdict: **keep-baseline**

- Realism_Gain: no (Fidelity_Score 0.2043 → 0.2113)
- Baseline_Tests passing: baseline 11/11, candidate 11/11
- Failing: none
- Unapproved Threshold_Updates: none
- Missing required tests: none

## Realism_Metrics

| Metric | Reference | Baseline | err | Candidate | err |
|---|---|---|---|---|---|
| `h2o.r_oh` | 95.78 ± 0.05 pm | 96.886 | 1.15% | 96.3542 | 0.60% |
| `h2o.theta_hoh` | 104.48 ± 0.1 deg | 106.1799 | 1.63% | 106.7893 | 2.21% |
| `water.rdf_oo_peak` | 280 ± 2 pm | 317.5 | 13.39% | 332.5 | 18.75% |
| `water.self_diffusion` | 2.299e-9 ± 2.000e-11 m^2/s | 1.762e-9 | 23.34% | 1.778e-9 | 22.66% |
| `ar2.r_e` | 375.7 ± 0.5 pm | 435 | 15.78% | 435 | 15.78% |
| `ar2.well_depth` | 1.191 ± 0.01 kJ/mol | 0.1461 | 87.73% | 0.1481 | 87.56% |
| `t15.drift` | 0 ± 0 relative | 1.544e-5 | 0.00% | 0.0034 | 0.34% |

Reference entries that affect the item with no simulated metric in this report (table-only quantities, identical for both variants): 3 (na_aq.r_nao, na_aq.n_hyd, water.density).

## Baseline_Tests

| Test | baseline | eeqbc-dsf |
|---|---|---|
| T1 | PASS bonds=30 ke=1.72 break=false | PASS bonds=30 ke=1.59 break=false |
| T2 | PASS bonds=30 ke=1.27 | PASS bonds=30 ke=1.22 |
| T3 | PASS D_e=486.73kJ/mol r_e=96.0pm pe_well=487.09kJ/mol | PASS D_e=486.73kJ/mol r_e=96.0pm pe_well=487.09kJ/mol |
| T4 | PASS bonds=12 break=false | PASS bonds=12 break=false |
| T5 | PASS oh=13 oo=1 hh=2 | PASS oh=16 oo=0 hh=0 |
| T7 | PASS mean=101.1° σ=21.2° | PASS mean=108.2° σ=3.2° |
| T8 | PASS H=1.26× O=0.97× | PASS H=1.18× O=0.98× |
| T9 | PASS HF=2 FF=1 | PASS HF=4 FF=0 |
| T10 | PASS mean=109.2° σ=6.9° | PASS mean=109.2° σ=5.1° |
| T11 | PASS OO=6 HO=12 | PASS OO=6 HO=12 |
| T6 | PASS ar_bonds=0 | PASS ar_bonds=0 |

## Phase B

- budget exceeded: T48 ratio=2.9637 > 2; no approved Threshold_Update, baseline kept

### Timings (single-process `--bench`, eeqbc-dsf)

| Test | Status | Measured | Budget |
|---|---|---|---|
| T22 | PASS | mean_ms=1.215 p95_ms=1.403 | mean_ms<=4 |
| T25 | PASS | mean_ms=6.975 p95_ms=7.879 | mean_ms<=8 |
| T48 | EXCEEDED | ratio=2.9637 baseline_ms=22.649 eeqbc-dsf_ms=67.125 charge_frac=0.6605 elec_frac=0 sqe-dsf_ratio=1.7441 | ratio<=2 |
| T53 | not registered |  | — |

### Charge_Model cost (T48, `.check/t534/bench.json`)

`water_liquid` --bench, 5 interleaved rounds × 100 frames, medians.

| Preset | Frame ms | × baseline | Charge_Model | Electrostatics_Solver | CG iters/solve | Adjoint iters/solve |
|---|---|---|---|---|---|---|
| baseline | 22.649 | 1 | 0.0% | 0.0% | 0 | 0 |
| sqe-dsf | 39.726 | 1.7441 | 4.0% | 37.4% | 8.89 | 0 |
| eeqbc-dsf | 67.125 | 2.9637 | 66.0% | 0.0% | 10.26 | 9.91 |

eeqbc-dsf: Electrostatics_Solver 0 % because its Coulomb pass runs inside the Charge_Model kernel loop, so the Charge_Model fraction includes it.

### Target_Tests

| Test | baseline | eeqbc-dsf |
|---|---|---|
| T42 | FAIL H2O_dipole_D=1.8397 H2O_model=none HF_dipole_D=0 HF_model=none HCl_dipole_D=0 HCl_model=none H3N_dipole_D=0 H3N_model=none ClNa_dipole_D=11.3394 ClNa_model=none | FAIL H2O_dipole_D=0.7551 H2O_model=eeqbc HF_dipole_D=0.515 HF_model=eeqbc HCl_dipole_D=0.5033 HCl_model=eeqbc H3N_dipole_D=0.3812 H3N_model=eeqbc ClNa_dipole_D=4.9949 ClNa_model=eeqbc |
| T43 | FAIL lattice_energy_kj=null lattice_constant_pm=null e_min_per_fu_kj=null e_ion_ref_per_fu_kj=0 q_na_e=1 model=none unconverged_points=9 scan_points=17 | FAIL lattice_energy_kj=null lattice_constant_pm=null e_min_per_fu_kj=null e_ion_ref_per_fu_kj=0 q_na_e=0.3127 model=eeqbc unconverged_points=7 scan_points=17 |
| T44 | FAIL D_e_kj=-0.1228 R_OO_pm=319.617 model=none dimer_steps=20000 converged=false | FAIL D_e_kj=0.0611 R_OO_pm=663.868 model=eeqbc dimer_steps=704 converged=true |
| T45 | FAIL seed 8=HB/mol:1.119 (min 0.828, max 1.391, 51 snapshots) T_mean:298.5 K seed 9=HB/mol:1.103 (min 0.875, max 1.406, 51 snapshots) T_mean:297.5 K seed 10=HB/mol:1.105 (min 0.906, max 1.484, 51 snapshots) T_mean:298.1 K seed 11=HB/mol:1.100 (min 0.922, max 1.375, 51 snapshots) T_mean:298.6 K seed 12=HB/mol:1.100 (min 0.844, max 1.344, 51 snapshots) T_mean:297.8 K seed 13=HB/mol:1.105 (min 0.828, max 1.406, 51 snapshots) T_mean:299.0 K seeds=0/6 | FAIL seed 8=HB/mol:1.179 (min 0.953, max 1.344, 51 snapshots) T_mean:287.7 K seed 9=HB/mol:1.166 (min 0.953, max 1.344, 51 snapshots) T_mean:289.0 K seed 10=HB/mol:1.234 (min 0.875, max 1.438, 51 snapshots) T_mean:287.9 K seed 11=HB/mol:1.172 (min 0.969, max 1.406, 51 snapshots) T_mean:288.3 K seed 12=HB/mol:1.195 (min 0.953, max 1.422, 51 snapshots) T_mean:288.1 K seed 13=HB/mol:1.199 (min 0.906, max 1.578, 51 snapshots) T_mean:288.4 K seeds=0/6 |
| T46 | FAIL seed 46=like0:0.666 like_final:0.675 gain:0.009 tail5_mean:0.671 (21 snapshots) T_mean:298.8 K seed 47=like0:0.652 like_final:0.654 gain:0.002 tail5_mean:0.661 (21 snapshots) T_mean:298.7 K seed 48=like0:0.674 like_final:0.671 gain:-0.002 tail5_mean:0.671 (21 snapshots) T_mean:298.3 K seed 49=like0:0.645 like_final:0.647 gain:0.002 tail5_mean:0.647 (21 snapshots) T_mean:298.4 K seed 50=like0:0.699 like_final:0.671 gain:-0.028 tail5_mean:0.671 (21 snapshots) T_mean:298.3 K seed 51=like0:0.660 like_final:0.679 gain:0.020 tail5_mean:0.670 (21 snapshots) T_mean:298.4 K seeds=0/6 | FAIL seed 46=like0:0.666 like_final:0.672 gain:0.007 tail5_mean:0.664 (21 snapshots) T_mean:289.1 K seed 47=like0:0.652 like_final:0.654 gain:0.002 tail5_mean:0.656 (21 snapshots) T_mean:289.0 K seed 48=like0:0.674 like_final:0.678 gain:0.005 tail5_mean:0.672 (21 snapshots) T_mean:288.8 K seed 49=like0:0.645 like_final:0.678 gain:0.034 tail5_mean:0.661 (21 snapshots) T_mean:289.1 K seed 50=like0:0.699 like_final:0.646 gain:-0.053 tail5_mean:0.663 (21 snapshots) T_mean:288.7 K seed 51=like0:0.660 like_final:0.668 gain:0.008 tail5_mean:0.671 (21 snapshots) T_mean:289.1 K seeds=0/6 |
| T47 | FAIL seed 47=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:3×4,2×8,1×36 model:fixed charges T_mean:299.1 K seed 48=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:4×1,3×1,2×5,1×47 model:fixed charges T_mean:299.3 K seed 49=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:4×4,3×3,2×4,1×31 model:fixed charges T_mean:299.4 K seed 50=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:3×5,2×7,1×35 model:fixed charges T_mean:299.4 K seed 51=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:3×2,2×6,1×46 model:fixed charges T_mean:299.1 K seed 52=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:6×1,5×1,4×1,3×2,2×1,1×41 model:fixed charges T_mean:299.4 K seeds=0/6 | FAIL seed 47=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:3×5,2×6,1×37 model:eeqbc T_mean:289.8 K seed 48=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:4×1,3×2,2×4,1×46 model:eeqbc T_mean:290.2 K seed 49=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:5×1,4×1,3×4,2×6,1×31 model:eeqbc T_mean:289.9 K seed 50=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:3×5,2×6,1×37 model:eeqbc T_mean:289.9 K seed 51=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:3×1,2×9,1×43 model:eeqbc T_mean:289.9 K seed 52=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:6×1,5×1,4×2,2×3,1×39 model:eeqbc T_mean:290.0 K seeds=0/6 |
| T67 | FAIL seed 8=r_OO:305.2 pm g_OO:1.99 n_OO(330):4.33 n_OO(min 377):7.45 r_OH:no peak <240 n_OH(240):1.11 r_HH:no peak <295 n_HH(295):4.73 (51 snapshots) seed 9=r_OO:296.3 pm g_OO:1.98 n_OO(330):4.37 n_OO(min 379):7.55 r_OH:237.7 g:0.98 n_OH(240):1.12 r_HH:290.9 g:1.07 n_HH(295):4.73 (51 snapshots) seed 10=r_OO:298.5 pm g_OO:2.01 n_OO(330):4.38 n_OO(min 381):7.71 r_OH:232.9 g:0.96 n_OH(240):1.13 r_HH:286.6 g:1.07 n_HH(295):4.75 (51 snapshots) seed 11=r_OO:302.9 pm g_OO:1.95 n_OO(330):4.36 n_OO(min 365):6.72 r_OH:no peak <240 n_OH(240):1.12 r_HH:no peak <295 n_HH(295):4.75 (51 snapshots) seed 12=r_OO:290.9 pm g_OO:1.85 n_OO(330):4.34 n_OO(min 377):7.47 r_OH:229.2 g:0.97 n_OH(240):1.11 r_HH:291.4 g:1.12 n_HH(295):4.70 (51 snapshots) seed 13=r_OO:299.1 pm g_OO:1.97 n_OO(330):4.35 n_OO(min 379):7.54 r_OH:no peak <240 n_OH(240):1.12 r_HH:290.7 g:1.09 n_HH(295):4.77 (51 snapshots) seeds=0/6 | FAIL seed 8=r_OO:295.2 pm g_OO:2.00 n_OO(330):4.35 n_OO(min 391):8.32 r_OH:237.9 g:0.95 n_OH(240):1.20 r_HH:288.2 g:1.11 n_HH(295):4.73 (51 snapshots) seed 9=r_OO:297.1 pm g_OO:1.97 n_OO(330):4.38 n_OO(min 375):7.33 r_OH:235.5 g:1.01 n_OH(240):1.21 r_HH:no peak <295 n_HH(295):4.72 (51 snapshots) seed 10=r_OO:306.2 pm g_OO:1.97 n_OO(330):4.36 n_OO(min 387):8.11 r_OH:235.7 g:1.02 n_OH(240):1.22 r_HH:291.5 g:1.10 n_HH(295):4.71 (51 snapshots) seed 11=r_OO:303.3 pm g_OO:2.02 n_OO(330):4.36 n_OO(min 375):7.36 r_OH:no peak <240 n_OH(240):1.21 r_HH:no peak <295 n_HH(295):4.72 (51 snapshots) seed 12=r_OO:304.6 pm g_OO:2.00 n_OO(330):4.39 n_OO(min 369):6.98 r_OH:no peak <240 n_OH(240):1.20 r_HH:no peak <295 n_HH(295):4.74 (51 snapshots) seed 13=r_OO:297.5 pm g_OO:2.00 n_OO(330):4.40 n_OO(min 371):7.07 r_OH:237.5 g:1.00 n_OH(240):1.22 r_HH:289.5 g:1.11 n_HH(295):4.72 (51 snapshots) seeds=0/6 |

### Seed_Sweep (grid_fill scenes, seeds +0..+5)

| Test | baseline | eeqbc-dsf |
|---|---|---|
| T4 | +0✓ +1✓ +2✓ +3✓ +4✓ +5✓ | +0✓ +1✓ +2✓ +3✓ +4✓ +5✓ |
| T5 | +0✓ +1✓ +2✓ +3✓ +4✓ +5✗ | +0✓ +1✓ +2✓ +3✓ +4✓ +5✓ |
| T9 | +0✓ +1✓ +2✗ +3✓ +4✗ +5✓ | +0✓ +1✓ +2✗ +3✓ +4✗ +5✓ |
| T17 | +0✓ +1✓ +2✓ +3✓ +4✓ +5✓ | +0✓ +1✓ +2✓ +3✓ +4✓ +5✗ |
| T21 | +0✗ +1✗ +2✗ +3✗ +4✗ +5✗ | +0✗ +1✗ +2✗ +3✗ +4✗ +5✗ |

## Method

- water: water_liquid bath 298 K, frames 300 and 900; O–H, H–O–H, g_OO pooled over both finals; D from MSD(O) between the finals over 600 frames (1.5 fs each).
- Ar₂: argon_cluster at 150 K bath, 1000 frames, 128 seeds; r_e and well depth from w(r) = −RT ln g_ArAr(r) at the measured T (dilute gas, dr 10 pm, 3-bin pooling, first well with g − 1 > 3σ_Poisson).
- T15 drift: water_cluster 1000 frames, γ = 0, etot_drift_max against 0.
- Error = |sim − ref|/|ref| (absolute when ref = 0); a metric that cannot be measured counts as 100%.
- Realism_Gain: score(cand) < score(base) and no metric error grows by more than 0.05. Accept: gain and every Baseline_Test (and required test) passes, counting approved Threshold_Updates.
