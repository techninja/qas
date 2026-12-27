# Fidelity_Report: polarity (polarity)

Generated 2026-11-27T08:49:46.830Z by `npm run fidelity -- --item polarity --baseline baseline --candidate sqe-dsf --phase B`.

- Baseline_Variant: `baseline`
- Candidate_Variant: `sqe-dsf`
- Matrix_Sweep: 390 cells in one run; rows in `.check/sweeps/fidelity-polarity-20261127T084946Z.jsonl`
- Reference_Dataset: `realism.v1`; entries used: `h2o.r_oh`, `h2o.theta_hoh`, `water.rdf_oo_peak`, `water.self_diffusion`, `ar2.r_e`, `ar2.well_depth`

## Verdict: **accept**

- Realism_Gain: yes (Fidelity_Score 0.2043 → 0.2006)
- Baseline_Tests passing: baseline 11/11, candidate 11/11
- Failing: none
- Unapproved Threshold_Updates: none
- Missing required tests: none

## Realism_Metrics

| Metric | Reference | Baseline | err | Candidate | err |
|---|---|---|---|---|---|
| `h2o.r_oh` | 95.78 ± 0.05 pm | 96.886 | 1.15% | 96.5597 | 0.81% |
| `h2o.theta_hoh` | 104.48 ± 0.1 deg | 106.1799 | 1.63% | 107.45 | 2.84% |
| `water.rdf_oo_peak` | 280 ± 2 pm | 317.5 | 13.39% | 302.5 | 8.04% |
| `water.self_diffusion` | 2.299e-9 ± 2.000e-11 m^2/s | 1.762e-9 | 23.34% | 1.744e-9 | 24.16% |
| `ar2.r_e` | 375.7 ± 0.5 pm | 435 | 15.78% | 435 | 15.78% |
| `ar2.well_depth` | 1.191 ± 0.01 kJ/mol | 0.1461 | 87.73% | 0.1461 | 87.73% |
| `t15.drift` | 0 ± 0 relative | 1.544e-5 | 0.00% | 0.0104 | 1.04% |

Reference entries that affect the item with no simulated metric in this report (table-only quantities, identical for both variants): 3 (na_aq.r_nao, na_aq.n_hyd, water.density).

## Baseline_Tests

| Test | baseline | sqe-dsf |
|---|---|---|
| T1 | PASS bonds=30 ke=1.72 break=false | PASS bonds=30 ke=1.42 break=false |
| T2 | PASS bonds=30 ke=1.27 | PASS bonds=30 ke=1.33 |
| T3 | PASS D_e=486.73kJ/mol r_e=96.0pm pe_well=487.09kJ/mol | PASS D_e=486.73kJ/mol r_e=96.0pm pe_well=487.09kJ/mol |
| T4 | PASS bonds=12 break=false | PASS bonds=12 break=false |
| T5 | PASS oh=13 oo=1 hh=2 | PASS oh=11 oo=1 hh=2 |
| T7 | PASS mean=101.1° σ=21.2° | PASS mean=108.7° σ=3.0° |
| T8 | PASS H=1.26× O=0.97× | PASS H=1.06× O=0.96× |
| T9 | PASS HF=2 FF=1 | PASS HF=2 FF=1 |
| T10 | PASS mean=109.2° σ=6.9° | PASS mean=109.4° σ=4.5° |
| T11 | PASS OO=6 HO=12 | PASS OO=6 HO=12 |
| T6 | PASS ar_bonds=0 | PASS ar_bonds=0 |

## Phase B

- No budget exceeded.

### Timings (single-process `--bench`, sqe-dsf)

| Test | Status | Measured | Budget |
|---|---|---|---|
| T22 | PASS | mean_ms=0.662 p95_ms=0.675 | mean_ms<=4 |
| T25 | PASS | mean_ms=3.737 p95_ms=3.953 | mean_ms<=8 |
| T48 | PASS | ratio=1.7423 baseline_ms=22.274 sqe-dsf_ms=38.954 charge_frac=0.0404 elec_frac=0.3742 eeqbc-dsf_ratio=2.9344 | ratio<=2 |
| T53 | not registered |  | — |

### Charge_Model cost (T48, `.check/t534/bench.json`)

`water_liquid` --bench, 5 interleaved rounds × 100 frames, medians.

| Preset | Frame ms | × baseline | Charge_Model | Electrostatics_Solver | CG iters/solve | Adjoint iters/solve |
|---|---|---|---|---|---|---|
| baseline | 22.274 | 1 | 0.0% | 0.0% | 0 | 0 |
| sqe-dsf | 38.954 | 1.7423 | 4.0% | 37.4% | 8.89 | 0 |
| eeqbc-dsf | 65.668 | 2.9344 | 66.0% | 0.0% | 10.26 | 9.91 |

eeqbc-dsf: Electrostatics_Solver 0 % because its Coulomb pass runs inside the Charge_Model kernel loop, so the Charge_Model fraction includes it.

### Target_Tests

| Test | baseline | sqe-dsf |
|---|---|---|
| T42 | FAIL H2O_dipole_D=1.8397 H2O_model=none HF_dipole_D=0 HF_model=none HCl_dipole_D=0 HCl_model=none H3N_dipole_D=0 H3N_model=none ClNa_dipole_D=11.3394 ClNa_model=none | FAIL H2O_dipole_D=1.8506 H2O_model=sqe HF_dipole_D=5.6735 HF_model=qeq-fallback (elements=- pairs=H-F) HCl_dipole_D=4.3632 HCl_model=qeq-fallback (elements=- pairs=H-Cl) H3N_dipole_D=1.1481 H3N_model=sqe ClNa_dipole_D=14.7116 ClNa_model=qeq-fallback (elements=Na pairs=Na-Cl) |
| T43 | FAIL lattice_energy_kj=null lattice_constant_pm=null e_min_per_fu_kj=null e_ion_ref_per_fu_kj=0 q_na_e=1 model=none unconverged_points=9 scan_points=17 | FAIL lattice_energy_kj=null lattice_constant_pm=null e_min_per_fu_kj=null e_ion_ref_per_fu_kj=146.754 q_na_e=5.708 model=qeq-fallback (elements=Na pairs=Na-Cl) unconverged_points=17 scan_points=17 |
| T44 | FAIL D_e_kj=-0.1228 R_OO_pm=319.617 model=none dimer_steps=20000 converged=false | FAIL D_e_kj=14.1486 R_OO_pm=266.674 model=sqe dimer_steps=20000 converged=false |
| T45 | FAIL seed 8=HB/mol:1.119 (min 0.828, max 1.391, 51 snapshots) T_mean:298.5 K seed 9=HB/mol:1.103 (min 0.875, max 1.406, 51 snapshots) T_mean:297.5 K seed 10=HB/mol:1.105 (min 0.906, max 1.484, 51 snapshots) T_mean:298.1 K seed 11=HB/mol:1.100 (min 0.922, max 1.375, 51 snapshots) T_mean:298.6 K seed 12=HB/mol:1.100 (min 0.844, max 1.344, 51 snapshots) T_mean:297.8 K seed 13=HB/mol:1.105 (min 0.828, max 1.406, 51 snapshots) T_mean:299.0 K seeds=0/6 | FAIL seed 8=HB/mol:1.738 (min 1.469, max 2.000, 51 snapshots) T_mean:295.5 K seed 9=HB/mol:1.748 (min 1.406, max 2.063, 51 snapshots) T_mean:294.3 K seed 10=HB/mol:1.795 (min 1.516, max 2.094, 51 snapshots) T_mean:295.4 K seed 11=HB/mol:1.763 (min 1.531, max 2.141, 51 snapshots) T_mean:295.8 K seed 12=HB/mol:1.773 (min 1.438, max 1.984, 51 snapshots) T_mean:295.1 K seed 13=HB/mol:1.794 (min 1.438, max 2.063, 51 snapshots) T_mean:296.0 K seeds=0/6 |
| T46 | FAIL seed 46=like0:0.666 like_final:0.675 gain:0.009 tail5_mean:0.671 (21 snapshots) T_mean:298.8 K seed 47=like0:0.652 like_final:0.654 gain:0.002 tail5_mean:0.661 (21 snapshots) T_mean:298.7 K seed 48=like0:0.674 like_final:0.671 gain:-0.002 tail5_mean:0.671 (21 snapshots) T_mean:298.3 K seed 49=like0:0.645 like_final:0.647 gain:0.002 tail5_mean:0.647 (21 snapshots) T_mean:298.4 K seed 50=like0:0.699 like_final:0.671 gain:-0.028 tail5_mean:0.671 (21 snapshots) T_mean:298.3 K seed 51=like0:0.660 like_final:0.679 gain:0.020 tail5_mean:0.670 (21 snapshots) T_mean:298.4 K seeds=0/6 | FAIL seed 46=like0:0.666 like_final:0.751 gain:0.086 tail5_mean:0.734 (21 snapshots) T_mean:296.0 K seed 47=like0:0.652 like_final:0.722 gain:0.071 tail5_mean:0.733 (21 snapshots) T_mean:296.1 K seed 48=like0:0.674 like_final:0.769 gain:0.095 tail5_mean:0.756 (21 snapshots) T_mean:296.3 K seed 49=like0:0.645 like_final:0.712 gain:0.067 tail5_mean:0.725 (21 snapshots) T_mean:296.2 K seed 50=like0:0.699 like_final:0.729 gain:0.030 tail5_mean:0.747 (21 snapshots) T_mean:296.0 K seed 51=like0:0.660 like_final:0.747 gain:0.087 tail5_mean:0.737 (21 snapshots) T_mean:296.3 K seeds=0/6 |
| T47 | FAIL seed 47=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:3×4,2×8,1×36 model:fixed charges T_mean:299.1 K seed 48=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:4×1,3×1,2×5,1×47 model:fixed charges T_mean:299.3 K seed 49=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:4×4,3×3,2×4,1×31 model:fixed charges T_mean:299.4 K seed 50=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:3×5,2×7,1×35 model:fixed charges T_mean:299.4 K seed 51=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:3×2,2×6,1×46 model:fixed charges T_mean:299.1 K seed 52=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:6×1,5×1,4×1,3×2,2×1,1×41 model:fixed charges T_mean:299.4 K seeds=0/6 | FAIL seed 47=pairs:0/32 fraction:0.000 NH4+:0 Cl-:3 best:0.031 clusters:62×1,1×2 model:qeq-fallback T_mean:474.7 K seed 48=pairs:0/32 fraction:0.000 NH4+:0 Cl-:7 best:0.000 clusters:56×1,3×1,1×5 model:qeq-fallback T_mean:497.4 K seed 49=pairs:0/32 fraction:0.000 NH4+:1 Cl-:6 best:0.031 clusters:49×1,7×1,6×1,1×2 model:qeq-fallback T_mean:426.7 K seed 50=pairs:0/32 fraction:0.000 NH4+:0 Cl-:6 best:0.031 clusters:52×1,7×1,2×1,1×3 model:qeq-fallback T_mean:477.5 K seed 51=pairs:1/32 fraction:0.031 NH4+:1 Cl-:4 best:0.063 clusters:64×1 model:qeq-fallback T_mean:513.1 K seed 52=pairs:0/32 fraction:0.000 NH4+:0 Cl-:9 best:0.031 clusters:62×1,1×2 model:qeq-fallback T_mean:439.4 K seeds=0/6 |
| T67 | FAIL seed 8=r_OO:305.2 pm g_OO:1.99 n_OO(330):4.33 n_OO(min 377):7.45 r_OH:no peak <240 n_OH(240):1.11 r_HH:no peak <295 n_HH(295):4.73 (51 snapshots) seed 9=r_OO:296.3 pm g_OO:1.98 n_OO(330):4.37 n_OO(min 379):7.55 r_OH:237.7 g:0.98 n_OH(240):1.12 r_HH:290.9 g:1.07 n_HH(295):4.73 (51 snapshots) seed 10=r_OO:298.5 pm g_OO:2.01 n_OO(330):4.38 n_OO(min 381):7.71 r_OH:232.9 g:0.96 n_OH(240):1.13 r_HH:286.6 g:1.07 n_HH(295):4.75 (51 snapshots) seed 11=r_OO:302.9 pm g_OO:1.95 n_OO(330):4.36 n_OO(min 365):6.72 r_OH:no peak <240 n_OH(240):1.12 r_HH:no peak <295 n_HH(295):4.75 (51 snapshots) seed 12=r_OO:290.9 pm g_OO:1.85 n_OO(330):4.34 n_OO(min 377):7.47 r_OH:229.2 g:0.97 n_OH(240):1.11 r_HH:291.4 g:1.12 n_HH(295):4.70 (51 snapshots) seed 13=r_OO:299.1 pm g_OO:1.97 n_OO(330):4.35 n_OO(min 379):7.54 r_OH:no peak <240 n_OH(240):1.12 r_HH:290.7 g:1.09 n_HH(295):4.77 (51 snapshots) seeds=0/6 | FAIL seed 8=r_OO:293.4 pm g_OO:2.49 n_OO(330):4.74 n_OO(min 357):6.36 r_OH:214.5 g:1.25 n_OH(240):1.75 r_HH:277.5 g:1.27 n_HH(295):5.03 (51 snapshots) seed 9=r_OO:300.3 pm g_OO:2.51 n_OO(330):4.85 n_OO(min 355):6.30 r_OH:219.5 g:1.28 n_OH(240):1.79 r_HH:269.6 g:1.27 n_HH(295):5.09 (51 snapshots) seed 10=r_OO:297.6 pm g_OO:2.48 n_OO(330):4.81 n_OO(min 361):6.67 r_OH:214.4 g:1.29 n_OH(240):1.75 r_HH:286.4 g:1.27 n_HH(295):5.09 (51 snapshots) seed 11=r_OO:296.8 pm g_OO:2.56 n_OO(330):4.74 n_OO(min 355):6.32 r_OH:218.8 g:1.29 n_OH(240):1.75 r_HH:287.6 g:1.28 n_HH(295):5.08 (51 snapshots) seed 12=r_OO:291.3 pm g_OO:2.45 n_OO(330):4.77 n_OO(min 363):6.77 r_OH:219.0 g:1.26 n_OH(240):1.75 r_HH:no peak <295 n_HH(295):5.05 (51 snapshots) seed 13=r_OO:293.2 pm g_OO:2.51 n_OO(330):4.79 n_OO(min 355):6.34 r_OH:217.3 g:1.25 n_OH(240):1.74 r_HH:no peak <295 n_HH(295):5.05 (51 snapshots) seeds=0/6 |

### Seed_Sweep (grid_fill scenes, seeds +0..+5)

| Test | baseline | sqe-dsf |
|---|---|---|
| T4 | +0✓ +1✓ +2✓ +3✓ +4✓ +5✓ | +0✓ +1✓ +2✓ +3✓ +4✓ +5✓ |
| T5 | +0✓ +1✓ +2✓ +3✓ +4✓ +5✗ | +0✓ +1✓ +2✓ +3✓ +4✓ +5✓ |
| T9 | +0✓ +1✓ +2✗ +3✓ +4✗ +5✓ | +0✓ +1✗ +2✗ +3✓ +4✗ +5✓ |
| T17 | +0✓ +1✓ +2✓ +3✓ +4✓ +5✓ | +0✓ +1✓ +2✓ +3✓ +4✓ +5✓ |
| T21 | +0✗ +1✗ +2✗ +3✗ +4✗ +5✗ | +0✗ +1✗ +2✗ +3✗ +4✗ +5✗ |

## Method

- water: water_liquid bath 298 K, frames 300 and 900; O–H, H–O–H, g_OO pooled over both finals; D from MSD(O) between the finals over 600 frames (1.5 fs each).
- Ar₂: argon_cluster at 150 K bath, 1000 frames, 128 seeds; r_e and well depth from w(r) = −RT ln g_ArAr(r) at the measured T (dilute gas, dr 10 pm, 3-bin pooling, first well with g − 1 > 3σ_Poisson).
- T15 drift: water_cluster 1000 frames, γ = 0, etot_drift_max against 0.
- Error = |sim − ref|/|ref| (absolute when ref = 0); a metric that cannot be measured counts as 100%.
- Realism_Gain: score(cand) < score(base) and no metric error grows by more than 0.05. Accept: gain and every Baseline_Test (and required test) passes, counting approved Threshold_Updates.
