# Fidelity_Report: polarity (polarity)

Generated 2026-11-27T17:29:40.362Z by `npm run fidelity -- --item polarity --baseline baseline --candidate polar-1 --phase B`.

- Baseline_Variant: `baseline`
- Candidate_Variant: `polar-1`
- Matrix_Sweep: 390 cells in one run; rows in `.check/sweeps/fidelity-polarity-20261127T172940Z.jsonl`
- Reference_Dataset: `realism.v1`; entries used: `h2o.r_oh`, `h2o.theta_hoh`, `water.rdf_oo_peak`, `water.self_diffusion`, `ar2.r_e`, `ar2.well_depth`

## Verdict: **accept**

- Realism_Gain: yes (Fidelity_Score 0.2043 → 0.1968)
- Baseline_Tests passing: baseline 11/11, candidate 11/11
- Failing: none
- Unapproved Threshold_Updates: none
- Missing required tests: none

## Realism_Metrics

| Metric | Reference | Baseline | err | Candidate | err |
|---|---|---|---|---|---|
| `h2o.r_oh` | 95.78 ± 0.05 pm | 96.886 | 1.15% | 96.7288 | 0.99% |
| `h2o.theta_hoh` | 104.48 ± 0.1 deg | 106.1799 | 1.63% | 106.9636 | 2.38% |
| `water.rdf_oo_peak` | 280 ± 2 pm | 317.5 | 13.39% | 302.5 | 8.04% |
| `water.self_diffusion` | 2.299e-9 ± 2.000e-11 m^2/s | 1.762e-9 | 23.34% | 1.783e-9 | 22.45% |
| `ar2.r_e` | 375.7 ± 0.5 pm | 435 | 15.78% | 435 | 15.78% |
| `ar2.well_depth` | 1.191 ± 0.01 kJ/mol | 0.1461 | 87.73% | 0.1461 | 87.73% |
| `t15.drift` | 0 ± 0 relative | 1.544e-5 | 0.00% | 0.0042 | 0.42% |

Reference entries that affect the item with no simulated metric in this report (table-only quantities, identical for both variants): 3 (na_aq.r_nao, na_aq.n_hyd, water.density).

## Baseline_Tests

| Test | baseline | polar-1 |
|---|---|---|
| T1 | PASS bonds=30 ke=1.72 break=false | PASS bonds=30 ke=1.45 break=false |
| T2 | PASS bonds=30 ke=1.27 | PASS bonds=30 ke=1.34 |
| T3 | PASS D_e=486.73kJ/mol r_e=96.0pm pe_well=487.09kJ/mol | PASS D_e=486.73kJ/mol r_e=96.0pm pe_well=487.09kJ/mol |
| T4 | PASS bonds=12 break=false | PASS bonds=12 break=false |
| T5 | PASS oh=13 oo=1 hh=2 | PASS oh=12 oo=2 hh=2 |
| T7 | PASS mean=101.1° σ=21.2° | PASS mean=108.2° σ=3.2° |
| T8 | PASS H=1.26× O=0.97× | PASS H=1.04× O=0.96× |
| T9 | PASS HF=2 FF=1 | PASS HF=2 FF=1 |
| T10 | PASS mean=109.2° σ=6.9° | PASS mean=109.3° σ=5.6° |
| T11 | PASS OO=6 HO=12 | PASS OO=6 HO=12 |
| T6 | PASS ar_bonds=0 | PASS ar_bonds=0 |

## Phase B

- No budget exceeded.

### Timings (single-process `--bench`, polar-1)

| Test | Status | Measured | Budget |
|---|---|---|---|
| T22 | PASS | mean_ms=0.665 p95_ms=0.738 | mean_ms<=4 |
| T25 | PASS | mean_ms=3.744 p95_ms=4.037 | mean_ms<=8 |
| T48 | PASS | ratio=1.565 baseline_ms=23.359 polar-1_ms=36.893 charge_frac=0.0478 elec_frac=0.3026 sqe-dsf_ratio=1.7399 eeqbc-dsf_ratio=2.9831 | ratio<=2 |
| T53 | not registered |  | — |

### Charge_Model cost (T48, `.check/t534/bench.json`)

`water_liquid` --bench, 5 interleaved rounds × 100 frames, medians.

| Preset | Frame ms | × baseline | Charge_Model | Electrostatics_Solver | CG iters/solve | Adjoint iters/solve |
|---|---|---|---|---|---|---|
| baseline | 23.359 | 1 | 0.0% | 0.0% | 0 | 0 |
| sqe-dsf | 40.932 | 1.7399 | 4.1% | 37.2% | 8.89 | 0 |
| eeqbc-dsf | 70.043 | 2.9831 | 65.9% | 0.0% | 10.26 | 9.91 |

eeqbc-dsf: Electrostatics_Solver 0 % because its Coulomb pass runs inside the Charge_Model kernel loop, so the Charge_Model fraction includes it.

### Target_Tests

| Test | baseline | polar-1 |
|---|---|---|
| T42 | FAIL H2O_dipole_D=1.8397 H2O_model=none HF_dipole_D=0 HF_model=none HCl_dipole_D=0 HCl_model=none H3N_dipole_D=0 H3N_model=none ClNa_dipole_D=11.3394 ClNa_model=none | FAIL H2O_dipole_D=1.3996 H2O_model=sqe HF_dipole_D=3.3433 HF_model=qeq-fallback (elements=- pairs=H-F) HCl_dipole_D=2.8181 HCl_model=qeq-fallback (elements=- pairs=H-Cl) H3N_dipole_D=0.8619 H3N_model=sqe ClNa_dipole_D=8.5822 ClNa_model=qeq-fallback (elements=Na pairs=Na-Cl) |
| T43 | FAIL lattice_energy_kj=null lattice_constant_pm=null e_min_per_fu_kj=null e_ion_ref_per_fu_kj=0 q_na_e=1 model=none unconverged_points=9 scan_points=17 | FAIL lattice_energy_kj=null lattice_constant_pm=null e_min_per_fu_kj=null e_ion_ref_per_fu_kj=146.754 q_na_e=1.597 model=qeq-fallback (elements=Na pairs=Na-Cl) unconverged_points=8 scan_points=17 |
| T44 | FAIL D_e_kj=-0.1228 R_OO_pm=319.617 model=none dimer_steps=20000 converged=false | FAIL D_e_kj=7.3036 R_OO_pm=268.031 model=sqe dimer_steps=20000 converged=false |
| T45 | FAIL seed 8=HB/mol:1.119 (min 0.828, max 1.391, 51 snapshots) T_mean:298.5 K seed 9=HB/mol:1.103 (min 0.875, max 1.406, 51 snapshots) T_mean:297.5 K seed 10=HB/mol:1.105 (min 0.906, max 1.484, 51 snapshots) T_mean:298.1 K seed 11=HB/mol:1.100 (min 0.922, max 1.375, 51 snapshots) T_mean:298.6 K seed 12=HB/mol:1.100 (min 0.844, max 1.344, 51 snapshots) T_mean:297.8 K seed 13=HB/mol:1.105 (min 0.828, max 1.406, 51 snapshots) T_mean:299.0 K seeds=0/6 | FAIL seed 8=HB/mol:1.459 (min 1.141, max 1.688, 51 snapshots) T_mean:296.6 K seed 9=HB/mol:1.436 (min 1.078, max 1.688, 51 snapshots) T_mean:298.0 K seed 10=HB/mol:1.456 (min 1.109, max 1.672, 51 snapshots) T_mean:296.7 K seed 11=HB/mol:1.468 (min 1.188, max 1.703, 51 snapshots) T_mean:297.0 K seed 12=HB/mol:1.445 (min 1.141, max 1.719, 51 snapshots) T_mean:296.7 K seed 13=HB/mol:1.460 (min 1.266, max 1.766, 51 snapshots) T_mean:297.0 K seeds=0/6 |
| T46 | FAIL seed 46=like0:0.666 like_final:0.675 gain:0.009 tail5_mean:0.671 (21 snapshots) T_mean:298.8 K seed 47=like0:0.652 like_final:0.654 gain:0.002 tail5_mean:0.661 (21 snapshots) T_mean:298.7 K seed 48=like0:0.674 like_final:0.671 gain:-0.002 tail5_mean:0.671 (21 snapshots) T_mean:298.3 K seed 49=like0:0.645 like_final:0.647 gain:0.002 tail5_mean:0.647 (21 snapshots) T_mean:298.4 K seed 50=like0:0.699 like_final:0.671 gain:-0.028 tail5_mean:0.671 (21 snapshots) T_mean:298.3 K seed 51=like0:0.660 like_final:0.679 gain:0.020 tail5_mean:0.670 (21 snapshots) T_mean:298.4 K seeds=0/6 | FAIL seed 46=like0:0.666 like_final:0.730 gain:0.065 tail5_mean:0.715 (21 snapshots) T_mean:297.4 K seed 47=like0:0.652 like_final:0.676 gain:0.024 tail5_mean:0.681 (21 snapshots) T_mean:297.2 K seed 48=like0:0.674 like_final:0.716 gain:0.043 tail5_mean:0.708 (21 snapshots) T_mean:296.8 K seed 49=like0:0.645 like_final:0.686 gain:0.042 tail5_mean:0.700 (21 snapshots) T_mean:297.4 K seed 50=like0:0.699 like_final:0.693 gain:-0.006 tail5_mean:0.702 (21 snapshots) T_mean:297.2 K seed 51=like0:0.660 like_final:0.708 gain:0.049 tail5_mean:0.695 (21 snapshots) T_mean:297.6 K seeds=0/6 |
| T47 | FAIL seed 47=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:3×4,2×8,1×36 model:fixed charges T_mean:299.1 K seed 48=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:4×1,3×1,2×5,1×47 model:fixed charges T_mean:299.3 K seed 49=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:4×4,3×3,2×4,1×31 model:fixed charges T_mean:299.4 K seed 50=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:3×5,2×7,1×35 model:fixed charges T_mean:299.4 K seed 51=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:3×2,2×6,1×46 model:fixed charges T_mean:299.1 K seed 52=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:6×1,5×1,4×1,3×2,2×1,1×41 model:fixed charges T_mean:299.4 K seeds=0/6 | FAIL seed 47=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:9×1,6×1,5×1,4×1,3×3,2×8,1×15 model:qeq-fallback T_mean:293.0 K seed 48=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:5×1,4×2,3×3,2×11,1×20 model:qeq-fallback T_mean:293.3 K seed 49=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:13×1,9×2,8×1,4×2,2×4,1×9 model:qeq-fallback T_mean:293.5 K seed 50=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:17×1,9×1,5×1,4×1,3×1,2×5,1×16 model:qeq-fallback T_mean:292.9 K seed 51=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:11×1,6×1,5×2,4×2,3×3,2×6,1×8 model:qeq-fallback T_mean:293.5 K seed 52=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:13×1,6×1,5×2,4×1,3×2,2×4,1×17 model:qeq-fallback T_mean:293.2 K seeds=0/6 |
| T67 | FAIL seed 8=r_OO:305.2 pm g_OO:1.99 n_OO(330):4.33 n_OO(min 377):7.45 r_OH:no peak <240 n_OH(240):1.11 r_HH:no peak <295 n_HH(295):4.73 (51 snapshots) seed 9=r_OO:296.3 pm g_OO:1.98 n_OO(330):4.37 n_OO(min 379):7.55 r_OH:237.7 g:0.98 n_OH(240):1.12 r_HH:290.9 g:1.07 n_HH(295):4.73 (51 snapshots) seed 10=r_OO:298.5 pm g_OO:2.01 n_OO(330):4.38 n_OO(min 381):7.71 r_OH:232.9 g:0.96 n_OH(240):1.13 r_HH:286.6 g:1.07 n_HH(295):4.75 (51 snapshots) seed 11=r_OO:302.9 pm g_OO:1.95 n_OO(330):4.36 n_OO(min 365):6.72 r_OH:no peak <240 n_OH(240):1.12 r_HH:no peak <295 n_HH(295):4.75 (51 snapshots) seed 12=r_OO:290.9 pm g_OO:1.85 n_OO(330):4.34 n_OO(min 377):7.47 r_OH:229.2 g:0.97 n_OH(240):1.11 r_HH:291.4 g:1.12 n_HH(295):4.70 (51 snapshots) seed 13=r_OO:299.1 pm g_OO:1.97 n_OO(330):4.35 n_OO(min 379):7.54 r_OH:no peak <240 n_OH(240):1.12 r_HH:290.7 g:1.09 n_HH(295):4.77 (51 snapshots) seeds=0/6 | FAIL seed 8=r_OO:301.1 pm g_OO:2.23 n_OO(330):4.56 n_OO(min 371):7.16 r_OH:231.1 g:1.10 n_OH(240):1.49 r_HH:288.6 g:1.22 n_HH(295):4.80 (51 snapshots) seed 9=r_OO:295.0 pm g_OO:2.16 n_OO(330):4.53 n_OO(min 361):6.52 r_OH:223.3 g:1.10 n_OH(240):1.51 r_HH:no peak <295 n_HH(295):4.82 (51 snapshots) seed 10=r_OO:300.8 pm g_OO:2.25 n_OO(330):4.54 n_OO(min 477):14.08 r_OH:220.9 g:1.10 n_OH(240):1.49 r_HH:no peak <295 n_HH(295):4.82 (51 snapshots) seed 11=r_OO:295.2 pm g_OO:2.42 n_OO(330):4.58 n_OO(min 367):6.90 r_OH:233.1 g:1.11 n_OH(240):1.53 r_HH:289.2 g:1.25 n_HH(295):4.85 (51 snapshots) seed 12=r_OO:297.0 pm g_OO:2.27 n_OO(330):4.54 n_OO(min 377):7.48 r_OH:220.6 g:1.06 n_OH(240):1.51 r_HH:290.4 g:1.21 n_HH(295):4.83 (51 snapshots) seed 13=r_OO:296.5 pm g_OO:2.29 n_OO(330):4.63 n_OO(min 371):7.15 r_OH:228.8 g:1.14 n_OH(240):1.53 r_HH:no peak <295 n_HH(295):4.87 (51 snapshots) seeds=0/6 |

### Seed_Sweep (grid_fill scenes, seeds +0..+5)

| Test | baseline | polar-1 |
|---|---|---|
| T4 | +0✓ +1✓ +2✓ +3✓ +4✓ +5✓ | +0✓ +1✓ +2✓ +3✓ +4✓ +5✓ |
| T5 | +0✓ +1✓ +2✓ +3✓ +4✓ +5✗ | +0✓ +1✓ +2✓ +3✓ +4✓ +5✓ |
| T9 | +0✓ +1✓ +2✗ +3✓ +4✗ +5✓ | +0✓ +1✓ +2✗ +3✓ +4✗ +5✓ |
| T17 | +0✓ +1✓ +2✓ +3✓ +4✓ +5✓ | +0✓ +1✓ +2✓ +3✓ +4✓ +5✓ |
| T21 | +0✗ +1✗ +2✗ +3✗ +4✗ +5✗ | +0✗ +1✗ +2✗ +3✗ +4✗ +5✗ |

## Method

- water: water_liquid bath 298 K, frames 300 and 900; O–H, H–O–H, g_OO pooled over both finals; D from MSD(O) between the finals over 600 frames (1.5 fs each).
- Ar₂: argon_cluster at 150 K bath, 1000 frames, 128 seeds; r_e and well depth from w(r) = −RT ln g_ArAr(r) at the measured T (dilute gas, dr 10 pm, 3-bin pooling, first well with g − 1 > 3σ_Poisson).
- T15 drift: water_cluster 1000 frames, γ = 0, etot_drift_max against 0.
- Error = |sim − ref|/|ref| (absolute when ref = 0); a metric that cannot be measured counts as 100%.
- Realism_Gain: score(cand) < score(base) and no metric error grows by more than 0.05. Accept: gain and every Baseline_Test (and required test) passes, counting approved Threshold_Updates.
