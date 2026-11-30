# Fidelity_Report: polarity (polarity)

Generated 2026-11-27T05:43:45.555Z by `npm run fidelity -- --item polarity --baseline baseline --candidate g15-lj --phase B`.

- Baseline_Variant: `baseline`
- Candidate_Variant: `g15-lj`
- Matrix_Sweep: 390 cells in one run; rows in `.check/sweeps/fidelity-polarity-20261127T054345Z.jsonl`
- Reference_Dataset: `realism.v1`; entries used: `h2o.r_oh`, `h2o.theta_hoh`, `water.rdf_oo_peak`, `water.self_diffusion`, `ar2.r_e`, `ar2.well_depth`

## Verdict: **keep-baseline**

- Realism_Gain: yes (Fidelity_Score 0.2043 → 0.2001)
- Baseline_Tests passing: baseline 11/11, candidate 10/11
- Failing: T5
- Unapproved Threshold_Updates: T5
- Missing required tests: none

## Realism_Metrics

| Metric | Reference | Baseline | err | Candidate | err |
|---|---|---|---|---|---|
| `h2o.r_oh` | 95.78 ± 0.05 pm | 96.886 | 1.15% | 97.0026 | 1.28% |
| `h2o.theta_hoh` | 104.48 ± 0.1 deg | 106.1799 | 1.63% | 106.133 | 1.58% |
| `water.rdf_oo_peak` | 280 ± 2 pm | 317.5 | 13.39% | 312.5 | 11.61% |
| `water.self_diffusion` | 2.299e-9 ± 2.000e-11 m^2/s | 1.762e-9 | 23.34% | 1.810e-9 | 21.27% |
| `ar2.r_e` | 375.7 ± 0.5 pm | 435 | 15.78% | 435 | 15.78% |
| `ar2.well_depth` | 1.191 ± 0.01 kJ/mol | 0.1461 | 87.73% | 0.136 | 88.58% |
| `t15.drift` | 0 ± 0 relative | 1.544e-5 | 0.00% | 3.126e-5 | 0.00% |

Reference entries that affect the item with no simulated metric in this report (table-only quantities, identical for both variants): 3 (na_aq.r_nao, na_aq.n_hyd, water.density).

## Baseline_Tests

| Test | baseline | g15-lj |
|---|---|---|
| T1 | PASS bonds=30 ke=1.72 break=false | PASS bonds=30 ke=1.72 break=false |
| T2 | PASS bonds=30 ke=1.27 | PASS bonds=30 ke=1.28 |
| T3 | PASS D_e=486.73kJ/mol r_e=96.0pm pe_well=487.09kJ/mol | PASS D_e=487.43kJ/mol r_e=96.0pm pe_well=487.09kJ/mol |
| T4 | PASS bonds=12 break=false | PASS bonds=12 break=false |
| T5 | PASS oh=13 oo=1 hh=2 | FAIL oh=10 oo=3 hh=3 |
| T7 | PASS mean=101.1° σ=21.2° | PASS mean=101.1° σ=21.3° |
| T8 | PASS H=1.26× O=0.97× | PASS H=1.26× O=0.98× |
| T9 | PASS HF=2 FF=1 | PASS HF=5 FF=0 |
| T10 | PASS mean=109.2° σ=6.9° | PASS mean=109.2° σ=7.5° |
| T11 | PASS OO=6 HO=12 | PASS OO=6 HO=12 |
| T6 | PASS ar_bonds=0 | PASS ar_bonds=0 |

## Failing Baseline_Tests (Req 19.7)

- **T5**: measured `oh=10 oo=3 hh=3`; old threshold `oh>=4 oo<=2` (oo max 2); contradicted reference `bond.H-O.D` = 487.09 kJ/mol (D_e_mean; Ruscic & Bross, Active Thermochemical Tables (ATcT) v1.220, 0 K enthalpies of formation; harmonic ZPE from NIST CCCBDB (H2O)).
  Suggested Threshold_Update (needs a row in "Approved Threshold Updates" of UPGRADE_TODO.md): T5.oo 2 → 3; not approved, previous threshold kept.

## Phase B

- No budget exceeded.

### Timings (single-process `--bench`, g15-lj)

| Test | Status | Measured | Budget |
|---|---|---|---|
| T22 | PASS | mean_ms=0.414 p95_ms=0.467 | mean_ms<=4 |
| T25 | PASS | mean_ms=2.803 p95_ms=3.127 | mean_ms<=8 |
| T48 | PASS | ratio=0.9993 baseline_ms=23.872 g15-lj_ms=23.899 charge_frac=0 elec_frac=0 sqe-dsf_ratio=1.7379 eeqbc-dsf_ratio=2.9674 | ratio<=2 |
| T53 | not registered |  | — |

### Charge_Model cost (T48, `.check/t534/bench.json`)

`water_liquid` --bench, 5 interleaved rounds × 100 frames, medians.

| Preset | Frame ms | × baseline | Charge_Model | Electrostatics_Solver | CG iters/solve | Adjoint iters/solve |
|---|---|---|---|---|---|---|
| baseline | 23.872 | 1 | 0.0% | 0.0% | 0 | 0 |
| sqe-dsf | 41.524 | 1.7379 | 4.1% | 37.3% | 8.89 | 0 |
| eeqbc-dsf | 70.838 | 2.9674 | 66.0% | 0.0% | 10.26 | 9.91 |

eeqbc-dsf: Electrostatics_Solver 0 % because its Coulomb pass runs inside the Charge_Model kernel loop, so the Charge_Model fraction includes it.

### Target_Tests

| Test | baseline | g15-lj |
|---|---|---|
| T42 | FAIL H2O_dipole_D=1.8397 H2O_model=none HF_dipole_D=0 HF_model=none HCl_dipole_D=0 HCl_model=none H3N_dipole_D=0 H3N_model=none ClNa_dipole_D=11.3394 ClNa_model=none | FAIL H2O_dipole_D=1.8397 H2O_model=none HF_dipole_D=0 HF_model=none HCl_dipole_D=0 HCl_model=none H3N_dipole_D=0 H3N_model=none ClNa_dipole_D=11.3394 ClNa_model=none |
| T43 | FAIL lattice_energy_kj=null lattice_constant_pm=null e_min_per_fu_kj=null e_ion_ref_per_fu_kj=0 q_na_e=1 model=none unconverged_points=9 scan_points=17 | FAIL lattice_energy_kj=null lattice_constant_pm=null e_min_per_fu_kj=null e_ion_ref_per_fu_kj=0 q_na_e=1 model=none unconverged_points=9 scan_points=17 |
| T44 | FAIL D_e_kj=-0.1228 R_OO_pm=319.617 model=none dimer_steps=20000 converged=false | FAIL D_e_kj=0.2029 R_OO_pm=318.511 model=none dimer_steps=151 converged=true |
| T45 | FAIL seed 8=HB/mol:1.119 (min 0.828, max 1.391, 51 snapshots) T_mean:298.5 K seed 9=HB/mol:1.103 (min 0.875, max 1.406, 51 snapshots) T_mean:297.5 K seed 10=HB/mol:1.105 (min 0.906, max 1.484, 51 snapshots) T_mean:298.1 K seed 11=HB/mol:1.100 (min 0.922, max 1.375, 51 snapshots) T_mean:298.6 K seed 12=HB/mol:1.100 (min 0.844, max 1.344, 51 snapshots) T_mean:297.8 K seed 13=HB/mol:1.105 (min 0.828, max 1.406, 51 snapshots) T_mean:299.0 K seeds=0/6 | FAIL seed 8=HB/mol:1.137 (min 0.984, max 1.547, 51 snapshots) T_mean:298.9 K seed 9=HB/mol:1.116 (min 0.922, max 1.344, 51 snapshots) T_mean:298.6 K seed 10=HB/mol:1.104 (min 0.875, max 1.359, 51 snapshots) T_mean:298.1 K seed 11=HB/mol:1.108 (min 0.859, max 1.391, 51 snapshots) T_mean:298.7 K seed 12=HB/mol:1.142 (min 0.813, max 1.344, 51 snapshots) T_mean:297.7 K seed 13=HB/mol:1.097 (min 0.828, max 1.344, 51 snapshots) T_mean:298.3 K seeds=0/6 |
| T46 | FAIL seed 46=like0:0.666 like_final:0.675 gain:0.009 tail5_mean:0.671 (21 snapshots) T_mean:298.8 K seed 47=like0:0.652 like_final:0.654 gain:0.002 tail5_mean:0.661 (21 snapshots) T_mean:298.7 K seed 48=like0:0.674 like_final:0.671 gain:-0.002 tail5_mean:0.671 (21 snapshots) T_mean:298.3 K seed 49=like0:0.645 like_final:0.647 gain:0.002 tail5_mean:0.647 (21 snapshots) T_mean:298.4 K seed 50=like0:0.699 like_final:0.671 gain:-0.028 tail5_mean:0.671 (21 snapshots) T_mean:298.3 K seed 51=like0:0.660 like_final:0.679 gain:0.020 tail5_mean:0.670 (21 snapshots) T_mean:298.4 K seeds=0/6 | FAIL seed 46=like0:0.666 like_final:0.681 gain:0.015 tail5_mean:0.665 (21 snapshots) T_mean:298.9 K seed 47=like0:0.652 like_final:0.644 gain:-0.008 tail5_mean:0.644 (21 snapshots) T_mean:298.7 K seed 48=like0:0.674 like_final:0.662 gain:-0.012 tail5_mean:0.673 (21 snapshots) T_mean:298.1 K seed 49=like0:0.645 like_final:0.660 gain:0.015 tail5_mean:0.661 (21 snapshots) T_mean:298.3 K seed 50=like0:0.699 like_final:0.672 gain:-0.027 tail5_mean:0.676 (21 snapshots) T_mean:298.1 K seed 51=like0:0.660 like_final:0.686 gain:0.027 tail5_mean:0.669 (21 snapshots) T_mean:298.7 K seeds=0/6 |
| T47 | FAIL seed 47=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:3×4,2×8,1×36 model:fixed charges T_mean:299.1 K seed 48=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:4×1,3×1,2×5,1×47 model:fixed charges T_mean:299.3 K seed 49=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:4×4,3×3,2×4,1×31 model:fixed charges T_mean:299.4 K seed 50=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:3×5,2×7,1×35 model:fixed charges T_mean:299.4 K seed 51=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:3×2,2×6,1×46 model:fixed charges T_mean:299.1 K seed 52=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:6×1,5×1,4×1,3×2,2×1,1×41 model:fixed charges T_mean:299.4 K seeds=0/6 | FAIL seed 47=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:3×7,2×3,1×37 model:fixed charges T_mean:298.9 K seed 48=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:4×1,3×2,2×6,1×42 model:fixed charges T_mean:299.3 K seed 49=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:5×1,4×2,3×3,2×5,1×32 model:fixed charges T_mean:299.2 K seed 50=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:3×5,2×6,1×37 model:fixed charges T_mean:299.4 K seed 51=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:4×1,3×1,2×6,1×45 model:fixed charges T_mean:299.3 K seed 52=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:6×2,4×1,3×2,2×1,1×40 model:fixed charges T_mean:299.2 K seeds=0/6 |
| T67 | FAIL seed 8=r_OO:305.2 pm g_OO:1.99 n_OO(330):4.33 n_OO(min 377):7.45 r_OH:no peak <240 n_OH(240):1.11 r_HH:no peak <295 n_HH(295):4.73 (51 snapshots) seed 9=r_OO:296.3 pm g_OO:1.98 n_OO(330):4.37 n_OO(min 379):7.55 r_OH:237.7 g:0.98 n_OH(240):1.12 r_HH:290.9 g:1.07 n_HH(295):4.73 (51 snapshots) seed 10=r_OO:298.5 pm g_OO:2.01 n_OO(330):4.38 n_OO(min 381):7.71 r_OH:232.9 g:0.96 n_OH(240):1.13 r_HH:286.6 g:1.07 n_HH(295):4.75 (51 snapshots) seed 11=r_OO:302.9 pm g_OO:1.95 n_OO(330):4.36 n_OO(min 365):6.72 r_OH:no peak <240 n_OH(240):1.12 r_HH:no peak <295 n_HH(295):4.75 (51 snapshots) seed 12=r_OO:290.9 pm g_OO:1.85 n_OO(330):4.34 n_OO(min 377):7.47 r_OH:229.2 g:0.97 n_OH(240):1.11 r_HH:291.4 g:1.12 n_HH(295):4.70 (51 snapshots) seed 13=r_OO:299.1 pm g_OO:1.97 n_OO(330):4.35 n_OO(min 379):7.54 r_OH:no peak <240 n_OH(240):1.12 r_HH:290.7 g:1.09 n_HH(295):4.77 (51 snapshots) seeds=0/6 | FAIL seed 8=r_OO:302.8 pm g_OO:2.06 n_OO(330):4.43 n_OO(min 369):6.94 r_OH:no peak <240 n_OH(240):1.18 r_HH:291.2 g:1.12 n_HH(295):4.82 (51 snapshots) seed 9=r_OO:295.7 pm g_OO:2.01 n_OO(330):4.42 n_OO(min 377):7.41 r_OH:237.1 g:1.04 n_OH(240):1.21 r_HH:288.5 g:1.06 n_HH(295):4.82 (51 snapshots) seed 10=r_OO:293.8 pm g_OO:1.97 n_OO(330):4.40 n_OO(min 375):7.30 r_OH:236.3 g:0.99 n_OH(240):1.18 r_HH:no peak <295 n_HH(295):4.76 (51 snapshots) seed 11=r_OO:301.0 pm g_OO:1.99 n_OO(330):4.41 n_OO(min 381):7.64 r_OH:233.5 g:0.96 n_OH(240):1.18 r_HH:no peak <295 n_HH(295):4.76 (51 snapshots) seed 12=r_OO:286.7 pm g_OO:1.99 n_OO(330):4.39 n_OO(min 375):7.31 r_OH:235.1 g:1.01 n_OH(240):1.17 r_HH:291.4 g:1.08 n_HH(295):4.79 (51 snapshots) seed 13=r_OO:297.3 pm g_OO:2.07 n_OO(330):4.38 n_OO(min 377):7.41 r_OH:237.3 g:1.05 n_OH(240):1.20 r_HH:no peak <295 n_HH(295):4.79 (51 snapshots) seeds=0/6 |

### Seed_Sweep (grid_fill scenes, seeds +0..+5)

| Test | baseline | g15-lj |
|---|---|---|
| T4 | +0✓ +1✓ +2✓ +3✓ +4✓ +5✓ | +0✓ +1✓ +2✓ +3✓ +4✓ +5✓ |
| T5 | +0✓ +1✓ +2✓ +3✓ +4✓ +5✗ | +0✗ +1✓ +2✓ +3✓ +4✓ +5✓ |
| T9 | +0✓ +1✓ +2✗ +3✓ +4✗ +5✓ | +0✓ +1✓ +2✗ +3✓ +4✗ +5✓ |
| T17 | +0✓ +1✓ +2✓ +3✓ +4✓ +5✓ | +0✓ +1✓ +2✓ +3✓ +4✓ +5✓ |
| T21 | +0✗ +1✗ +2✗ +3✗ +4✗ +5✗ | +0✗ +1✗ +2✗ +3✗ +4✗ +5✗ |

## Method

- water: water_liquid bath 298 K, frames 300 and 900; O–H, H–O–H, g_OO pooled over both finals; D from MSD(O) between the finals over 600 frames (1.5 fs each).
- Ar₂: argon_cluster at 150 K bath, 1000 frames, 128 seeds; r_e and well depth from w(r) = −RT ln g_ArAr(r) at the measured T (dilute gas, dr 10 pm, 3-bin pooling, first well with g − 1 > 3σ_Poisson).
- T15 drift: water_cluster 1000 frames, γ = 0, etot_drift_max against 0.
- Error = |sim − ref|/|ref| (absolute when ref = 0); a metric that cannot be measured counts as 100%.
- Realism_Gain: score(cand) < score(base) and no metric error grows by more than 0.05. Accept: gain and every Baseline_Test (and required test) passes, counting approved Threshold_Updates.
