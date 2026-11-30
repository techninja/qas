# Fidelity_Report: polarity (polarity)

Generated 2026-11-27T14:08:59.234Z by `npm run fidelity -- --item polarity --baseline baseline --candidate qeq-dsf --phase B`.

- Baseline_Variant: `baseline`
- Candidate_Variant: `qeq-dsf`
- Matrix_Sweep: 390 cells in one run; rows in `.check/sweeps/fidelity-polarity-20261127T140859Z.jsonl`
- Reference_Dataset: `realism.v1`; entries used: `h2o.r_oh`, `h2o.theta_hoh`, `water.rdf_oo_peak`, `water.self_diffusion`, `ar2.r_e`, `ar2.well_depth`

## Verdict: **keep-baseline**

- Realism_Gain: no (Fidelity_Score 0.2043 → 5.2529)
- Baseline_Tests passing: baseline 11/11, candidate 7/11
- Failing: T1, T7, T8, T11
- Unapproved Threshold_Updates: T1, T7, T8, T11
- Missing required tests: none

## Realism_Metrics

| Metric | Reference | Baseline | err | Candidate | err |
|---|---|---|---|---|---|
| `h2o.r_oh` | 95.78 ± 0.05 pm | 96.886 | 1.15% | 83.9897 | 12.31% |
| `h2o.theta_hoh` | 104.48 ± 0.1 deg | 106.1799 | 1.63% | 97.1325 | 7.03% |
| `water.rdf_oo_peak` | 280 ± 2 pm | 317.5 | 13.39% | 37.5 | 86.61% |
| `water.self_diffusion` | 2.299e-9 ± 2.000e-11 m^2/s | 1.762e-9 | 23.34% | 1.055e-9 | 54.11% |
| `ar2.r_e` | 375.7 ± 0.5 pm | 435 | 15.78% | 435 | 15.78% |
| `ar2.well_depth` | 1.191 ± 0.01 kJ/mol | 0.1461 | 87.73% | 0.1461 | 87.73% |
| `t15.drift` | 0 ± 0 relative | 1.544e-5 | 0.00% | 34.1343 | 3413.43% |

Reference entries that affect the item with no simulated metric in this report (table-only quantities, identical for both variants): 3 (na_aq.r_nao, na_aq.n_hyd, water.density).

## Baseline_Tests

| Test | baseline | qeq-dsf |
|---|---|---|
| T1 | PASS bonds=30 ke=1.72 break=false | FAIL bonds=25 ke=5.81 break=true |
| T2 | PASS bonds=30 ke=1.27 | PASS bonds=25 ke=2.52 |
| T3 | PASS D_e=486.73kJ/mol r_e=96.0pm pe_well=487.09kJ/mol | PASS D_e=486.73kJ/mol r_e=96.0pm pe_well=487.09kJ/mol |
| T4 | PASS bonds=12 break=false | PASS bonds=12 break=false |
| T5 | PASS oh=13 oo=1 hh=2 | PASS oh=11 oo=1 hh=2 |
| T7 | PASS mean=101.1° σ=21.2° | FAIL mean=99.5° σ=59.1° |
| T8 | PASS H=1.26× O=0.97× | FAIL H=1.66× O=5.25× |
| T9 | PASS HF=2 FF=1 | PASS HF=2 FF=1 |
| T10 | PASS mean=109.2° σ=6.9° | PASS mean=109.3° σ=4.1° |
| T11 | PASS OO=6 HO=12 | FAIL OO=3 HO=7 |
| T6 | PASS ar_bonds=0 | PASS ar_bonds=0 |

## Failing Baseline_Tests (Req 19.7) — no Realism_Gain, for information

- **T1**: measured `bonds=25 ke=5.81 break=true`; old threshold `bonds=30 ke<2 break=false` (bonds eq 30, ke_ratio max 2, breaks eq 0); contradicted reference `bond.H-O.D` = 487.09 kJ/mol (D_e_mean; Ruscic & Bross, Active Thermochemical Tables (ATcT) v1.220, 0 K enthalpies of formation; harmonic ZPE from NIST CCCBDB (H2O)).
  Suggested Threshold_Update (needs a row in "Approved Threshold Updates" of UPGRADE_TODO.md): T1.bonds 30 → 25, T1.ke_ratio 2 → 5.81, T1.breaks 0 → 1; not approved, previous threshold kept.
- **T7**: measured `mean=99.5° σ=59.1°`; old threshold `100–109° σ<25°` (mean_deg.min min 100, sigma_deg max 25); contradicted reference `h2o.theta_hoh` = 104.48 deg (theta_e; Hoy & Bunker, J. Mol. Spectrosc. 74, 1 (1979); NIST CCCBDB (H2O)).
  Suggested Threshold_Update (needs a row in "Approved Threshold Updates" of UPGRADE_TODO.md): T7.mean_deg.min 100 → 99.5, T7.sigma_deg 25 → 59.1; not approved, previous threshold kept.
- **T8**: measured `H=1.66× O=5.25×`; old threshold `0.7–1.5× each` (ratio_h.max max 1.5, ratio_o.max max 1.5); contradicted reference `mb.speed_distribution` = null s/m (exact; Maxwell–Boltzmann distribution (exact result of equilibrium statistical mechanics); see e.g. NIST Digital Library / any statistical-mechanics text).
  Suggested Threshold_Update (needs a row in "Approved Threshold Updates" of UPGRADE_TODO.md): T8.ratio_h.max 1.5 → 1.66, T8.ratio_o.max 1.5 → 5.25; not approved, previous threshold kept.
- **T11**: measured `OO=3 HO=7`; old threshold `OO=6 HO>=9 at 220K` (oo eq 6, ho min 9); contradicted reference `bond.O-O-single.D` = 203.97 kJ/mol (D_0; Ruscic & Bross, Active Thermochemical Tables (ATcT) v1.220, 0 K enthalpies of formation).
  Suggested Threshold_Update (needs a row in "Approved Threshold Updates" of UPGRADE_TODO.md): T11.oo 6 → 3, T11.ho 9 → 7; not approved, previous threshold kept.

## Phase B

- budget exceeded: T48 ratio=2.2233 > 2; no approved Threshold_Update, baseline kept

### Timings (single-process `--bench`, qeq-dsf)

| Test | Status | Measured | Budget |
|---|---|---|---|
| T22 | PASS | mean_ms=0.671 p95_ms=0.761 | mean_ms<=4 |
| T25 | PASS | mean_ms=3.82 p95_ms=4.028 | mean_ms<=8 |
| T48 | EXCEEDED | ratio=2.2233 baseline_ms=22.49 qeq-dsf_ms=50.046 charge_frac=0.1495 elec_frac=0.0497 sqe-dsf_ratio=1.7349 eeqbc-dsf_ratio=2.9719 | ratio<=2 |
| T53 | not registered |  | — |

### Charge_Model cost (T48, `.check/t534/bench.json`)

`water_liquid` --bench, 5 interleaved rounds × 100 frames, medians.

| Preset | Frame ms | × baseline | Charge_Model | Electrostatics_Solver | CG iters/solve | Adjoint iters/solve |
|---|---|---|---|---|---|---|
| baseline | 22.49 | 1 | 0.0% | 0.0% | 0 | 0 |
| sqe-dsf | 39.019 | 1.7349 | 4.0% | 37.5% | 8.89 | 0 |
| eeqbc-dsf | 66.866 | 2.9719 | 66.0% | 0.0% | 10.26 | 9.91 |

eeqbc-dsf: Electrostatics_Solver 0 % because its Coulomb pass runs inside the Charge_Model kernel loop, so the Charge_Model fraction includes it.

### Target_Tests

| Test | baseline | qeq-dsf |
|---|---|---|
| T42 | FAIL H2O_dipole_D=1.8397 H2O_model=none HF_dipole_D=0 HF_model=none HCl_dipole_D=0 HCl_model=none H3N_dipole_D=0 H3N_model=none ClNa_dipole_D=11.3394 ClNa_model=none | FAIL H2O_dipole_D=9.000e-6 H2O_model=qeq HF_dipole_D=5.6735 HF_model=qeq HCl_dipole_D=4.3632 HCl_model=qeq H3N_dipole_D=2.900e-5 H3N_model=qeq ClNa_dipole_D=14.7116 ClNa_model=qeq |
| T43 | FAIL lattice_energy_kj=null lattice_constant_pm=null e_min_per_fu_kj=null e_ion_ref_per_fu_kj=0 q_na_e=1 model=none unconverged_points=9 scan_points=17 | FAIL lattice_energy_kj=null lattice_constant_pm=null e_min_per_fu_kj=null e_ion_ref_per_fu_kj=146.754 q_na_e=5.708 model=qeq unconverged_points=17 scan_points=17 |
| T44 | FAIL D_e_kj=-0.1228 R_OO_pm=319.617 model=none dimer_steps=20000 converged=false | FAIL D_e_kj=238.429 R_OO_pm=255.268 model=qeq dimer_steps=164 converged=true |
| T45 | FAIL seed 8=HB/mol:1.119 (min 0.828, max 1.391, 51 snapshots) T_mean:298.5 K seed 9=HB/mol:1.103 (min 0.875, max 1.406, 51 snapshots) T_mean:297.5 K seed 10=HB/mol:1.105 (min 0.906, max 1.484, 51 snapshots) T_mean:298.1 K seed 11=HB/mol:1.100 (min 0.922, max 1.375, 51 snapshots) T_mean:298.6 K seed 12=HB/mol:1.100 (min 0.844, max 1.344, 51 snapshots) T_mean:297.8 K seed 13=HB/mol:1.105 (min 0.828, max 1.406, 51 snapshots) T_mean:299.0 K seeds=0/6 | FAIL seed 8=n/a seed 9=n/a seed 10=n/a seed 11=n/a seed 12=n/a seed 13=n/a seeds=0/6 |
| T46 | FAIL seed 46=like0:0.666 like_final:0.675 gain:0.009 tail5_mean:0.671 (21 snapshots) T_mean:298.8 K seed 47=like0:0.652 like_final:0.654 gain:0.002 tail5_mean:0.661 (21 snapshots) T_mean:298.7 K seed 48=like0:0.674 like_final:0.671 gain:-0.002 tail5_mean:0.671 (21 snapshots) T_mean:298.3 K seed 49=like0:0.645 like_final:0.647 gain:0.002 tail5_mean:0.647 (21 snapshots) T_mean:298.4 K seed 50=like0:0.699 like_final:0.671 gain:-0.028 tail5_mean:0.671 (21 snapshots) T_mean:298.3 K seed 51=like0:0.660 like_final:0.679 gain:0.020 tail5_mean:0.670 (21 snapshots) T_mean:298.4 K seeds=0/6 | FAIL seed 46=n/a seed 47=n/a seed 48=n/a seed 49=n/a seed 50=n/a seed 51=n/a seeds=0/6 |
| T47 | FAIL seed 47=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:3×4,2×8,1×36 model:fixed charges T_mean:299.1 K seed 48=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:4×1,3×1,2×5,1×47 model:fixed charges T_mean:299.3 K seed 49=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:4×4,3×3,2×4,1×31 model:fixed charges T_mean:299.4 K seed 50=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:3×5,2×7,1×35 model:fixed charges T_mean:299.4 K seed 51=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:3×2,2×6,1×46 model:fixed charges T_mean:299.1 K seed 52=pairs:0/32 fraction:0.000 NH4+:0 Cl-:0 best:0.000 clusters:6×1,5×1,4×1,3×2,2×1,1×41 model:fixed charges T_mean:299.4 K seeds=0/6 | FAIL seed 47=n/a seed 48=n/a seed 49=n/a seed 50=n/a seed 51=n/a seed 52=n/a seeds=0/6 |
| T67 | FAIL seed 8=r_OO:305.2 pm g_OO:1.99 n_OO(330):4.33 n_OO(min 377):7.45 r_OH:no peak <240 n_OH(240):1.11 r_HH:no peak <295 n_HH(295):4.73 (51 snapshots) seed 9=r_OO:296.3 pm g_OO:1.98 n_OO(330):4.37 n_OO(min 379):7.55 r_OH:237.7 g:0.98 n_OH(240):1.12 r_HH:290.9 g:1.07 n_HH(295):4.73 (51 snapshots) seed 10=r_OO:298.5 pm g_OO:2.01 n_OO(330):4.38 n_OO(min 381):7.71 r_OH:232.9 g:0.96 n_OH(240):1.13 r_HH:286.6 g:1.07 n_HH(295):4.75 (51 snapshots) seed 11=r_OO:302.9 pm g_OO:1.95 n_OO(330):4.36 n_OO(min 365):6.72 r_OH:no peak <240 n_OH(240):1.12 r_HH:no peak <295 n_HH(295):4.75 (51 snapshots) seed 12=r_OO:290.9 pm g_OO:1.85 n_OO(330):4.34 n_OO(min 377):7.47 r_OH:229.2 g:0.97 n_OH(240):1.11 r_HH:291.4 g:1.12 n_HH(295):4.70 (51 snapshots) seed 13=r_OO:299.1 pm g_OO:1.97 n_OO(330):4.35 n_OO(min 379):7.54 r_OH:no peak <240 n_OH(240):1.12 r_HH:290.7 g:1.09 n_HH(295):4.77 (51 snapshots) seeds=0/6 | FAIL seed 8=n/a seed 9=n/a seed 10=n/a seed 11=n/a seed 12=n/a seed 13=n/a seeds=0/6 |

### Seed_Sweep (grid_fill scenes, seeds +0..+5)

| Test | baseline | qeq-dsf |
|---|---|---|
| T4 | +0✓ +1✓ +2✓ +3✓ +4✓ +5✓ | +0✓ +1✓ +2✓ +3✓ +4✓ +5✓ |
| T5 | +0✓ +1✓ +2✓ +3✓ +4✓ +5✗ | +0✓ +1✓ +2✓ +3✓ +4✓ +5✓ |
| T9 | +0✓ +1✓ +2✗ +3✓ +4✗ +5✓ | +0✓ +1✗ +2✗ +3✓ +4✗ +5✓ |
| T17 | +0✓ +1✓ +2✓ +3✓ +4✓ +5✓ | +0✓ +1✓ +2✓ +3✓ +4✓ +5✗ |
| T21 | +0✗ +1✗ +2✗ +3✗ +4✗ +5✗ | +0✗ +1✗ +2✗ +3✗ +4✗ +5✗ |

## Method

- water: water_liquid bath 298 K, frames 300 and 900; O–H, H–O–H, g_OO pooled over both finals; D from MSD(O) between the finals over 600 frames (1.5 fs each).
- Ar₂: argon_cluster at 150 K bath, 1000 frames, 128 seeds; r_e and well depth from w(r) = −RT ln g_ArAr(r) at the measured T (dilute gas, dr 10 pm, 3-bin pooling, first well with g − 1 > 3σ_Poisson).
- T15 drift: water_cluster 1000 frames, γ = 0, etot_drift_max against 0.
- Error = |sim − ref|/|ref| (absolute when ref = 0); a metric that cannot be measured counts as 100%.
- Realism_Gain: score(cand) < score(base) and no metric error grows by more than 0.05. Accept: gain and every Baseline_Test (and required test) passes, counting approved Threshold_Updates.
