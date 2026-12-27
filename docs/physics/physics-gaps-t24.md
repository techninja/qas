# QAS Physics Gap Analysis — vs physics-engine.md spec and LAMMPS ReaxFF — T24 diagnosis

Split from [physics-gaps.md](physics-gaps.md) for length; content unchanged.

## Water does not form (T24, task 24)

### G21. Knallgas produces no H₂O — CLOSED for `knallgas` (task 24.8 fold); `knallgas_3d` open

**Status (24.8):** `baseline` now equals `water-fix-3`. T24 on `knallgas`
passes: H₂O 5,5,4,6,5,5 on seeds +0..+5 (need 4). `knallgas_3d` gives
15,15,13,17,14,16 of the 32 needed (see "Remaining T24 limits"). The text
below describes the pre-fold `baseline` (now preset `baseline-pre-wf3`).

T24 (water-formation, Target_Test) runs `knallgas` for 3000 frames after the
scene's photon spark (600 kJ/mol on O–O at frame 10, 3010 frames total) over
seeds +0..+5 and reads the `products` count of `H2O` (the `molecules.rs`
formula, as `qas_sim --molecules` prints it) at the end of the window
(frames 2500–3000 after the spark). It passes when H2O ≥ 50% of the
stoichiometric maximum min(H/2, O) on every seed: 2H₂ + O₂ → 2H₂O, so the
24-atom scene (8 H₂ + 4 O₂) needs ≥ 4 of 8.

Baseline under `baseline`: H2O = 0 on all six seeds. Seed +0 ends as
H:12 HO:4 O:2 O2:1; seeds +1..+5 end as H:15 HO2:1 O:1 O2:1 O3:1,
H:15 HO2:1 O:1 O2:1 O3:1, H:16 O2:2 O4:1, H:15 HO:1 O:4 O3:1, and
H:14 HO:1 HO2:1 O:1 O2:2. The browser path
(`node scripts/parity/knallgas.js knallgas 3010 --button --molecules`) gives
the same products as the CLI for seed +0.

T5 (oh ≥ 4, oo ≤ 2) counts H–O bonds, which OH radicals satisfy, so T5 is not
evidence that water forms (the current run passes T5 with oh=4 oo=1 while
H2O = 0). Cause diagnosis is task 24.2 (G22–G32 below).

---

## T24 diagnosis (task 24.2): G22–G32

No kernel code changed in task 24.2. Evidence (all under `.check/sweeps/`,
which is gitignored; rerun the commands to regenerate):

- **Sweep A** `diag-water-20261122T195107Z.{csv,jsonl}` (420 cells,
  `npm run sweep -- --name diag-water --matrix-file scripts/diag/water-matrix.json --max-cells 512`):
  `knallgas`, seeds +0..+5, block `main` = preset {baseline, legacy-40a8639,
  conservative-bo, overcoord-inner} × γ {0.005, 0.05, 0.3} × bath {298, 1000}
  × spark {10, off} × 3010 frames; block `gapfix` = {noble-wall,
  backstop-r0half, uff-geometric, bt-h-h} × γ {0.005, 0.3}; block `photon` =
  photon {150, 300, 450, 1000} kJ/mol × γ {0.005, 0.05, 0.3}; block `long` =
  10010 frames. Per-group means: `diag-water-20261122T195107Z.summary.tsv`
  (`node scripts/diag/summarize.js <jsonl>`).
- **Sweep B** `diag-water-cbo-20261122T200940Z.{csv,jsonl}` (132 cells,
  `scripts/diag/water-cbo-matrix.json`): `conservative-bo` × γ {0.005, 0.02,
  0.05} × bath {298, 1000} × photon {300, 450, 600} × seeds, plus 10010-frame
  runs. Summary: `diag-water-cbo-20261122T200940Z.summary.tsv`.
- **Isolated experiments** `diag-water-exp-<name>-20261122T201500Z.txt`, the
  stdout of the `#[ignore]`d tests in `wasm-kernel/tests/diag_water.rs`
  (`cargo test --release --features cli --test diag_water <name> -- --ignored --nocapture`):
  `pair_profiles` (two-body force, PE and work U_eff(r) = ∫_r^∞ F dr),
  `collisions` (head-on H+H, H+O, H+OH), `gas_experiments` (radical gases in
  the knallgas box), `density`, `knallgas_trace` (per-100-frame populations,
  per-species KE / 1.5RT, events), `leps_h_plus_oh`, `leps_o_plus_h2`.

Headline result (Sweep A): H2O > 0 in 37 of 420 cells; `baseline` never
exceeds 2 (mean ≤ 1.0 in any group); `conservative-bo` reaches a mean of 3.17
(range 2–4) at bath 1000 K, γ = 0.005 and 3.5 (2–5) over 10010 frames
(Sweep B). No configuration passes T24 (≥ 4 on every seed).

### G22. Morse force at fixed BO_σ is not conservative: H–H has no binding well — CONFIRMED (primary cause) — CLOSED (task 24.8)

**Closed:** `baseline` uses the conservative force (`conservative_bo`) with the
`morse_taper` form since the 24.8 fold of `water-fix-3`
([d3 report](fidelity/d3-water-fix-3-20261123.md): accept, T15 drift
8.4·10⁻³ → 1.5·10⁻⁵).

**Symptom.** After the spark every H₂ breaks and the free H atoms never
recombine with each other or bind to O. Trace (`knallgas_trace`, baseline,
γ = 0.005): KE_H peaks at 51 × 1.5RT at frame 100, is back to 1.3 by frame
400, and from frame 400 to 3010 the population (H:12 HO:4 O:2 O2:1) and the
event counters do not change at all. A gas of 16 free H atoms
(`gas_experiments`) forms 0 H₂ in 3000 frames at γ 0.005, 0.05 and 0.3, and
8 OH + 8 H forms 0 H₂O.

**Mechanism.** `pair::morse_force` is 2αDe·e^{-u}(e^{-u} − BO_σ), the
gradient of De(e^{-2u} − 2BO_σe^{-u}) at *fixed* BO_σ. It omits the
−2De·e^{-u}·dBO_σ/dr term, so the attraction decays with the Gaussian BO_σ
while the e^{-2u} repulsion does not. The work an atom must do to approach
(`pair_profiles`, U_eff, baseline):

| Pair | De (table) | U_eff at r0 | Outer barrier | Effective dissociation energy |
|---|---|---|---|---|
| H–H | 432 | **+24.5** (above free atoms) | +54.9 at 104 pm (1.4 r0) | 30 kJ/mol |
| O–H | 459 | −78.7 | +13.9 at 154 pm (1.6 r0) | 93 kJ/mol |
| O–O | 498 | −213.9 | +0.5 at 242 pm | 214 kJ/mol |

So under `baseline` dynamics H₂ is less stable than two H atoms, a seeded H₂
survives only behind a 30 kJ/mol lip, and H + O must climb 13.9 kJ/mol
(5.6 RT at 298 K) to gain only 79 kJ/mol. Head-on NVE collisions
(`collisions`) confirm it: H+H turns back at 2.26/2.16/1.87·r0 for 1.5/3/10 RT
and H+O at 2.06/1.90·r0 for 1.5/3 RT. The PE accumulator uses the energy at
fixed BO, so E_tot does not see the missing work (this is the T15 drift).

**Evidence.** Sweep A: `baseline` and `legacy-40a8639`, spark 10, bath 298:
H2O = 0 in all 36 cells; at γ 0.005/0.05, H = 14.5–15.3 of 16 and H–H FORMED
0–11 per run (at γ 0.3 the spark is quenched, G24).
`conservative-bo` (−dV/dr including dBO_σ/dr): H–H well −439, O–H −460, and
8 OH + 8 H gives H2O 4 (γ 0.005) and 5 (γ 0.05) in 3000 frames; knallgas
H2O mean 1.5 (bath 298, γ 0.005) and 3.17 (bath 1000).

**Proposed fix (24.4).** Preset `conservative-bo` exists (D3). It failed T3
and T9 in task 19, so 24.4 should re-evaluate it in combination with G23 and
the scene settings of G24 rather than alone. Caveat: under `conservative-bo`
with γ = 0.005, unsparked knallgas reacts slowly at 298 K (Sweep A
spark=off: H2 7.0 of 8, H2O 0.17), which points at the energy steps of G23.
**Priority: P0.**

### G23. Pauli tail barrier and energy step at the BO cutoff — CONFIRMED (blocks H + H at 298 K under `conservative-bo`) — CLOSED (task 24.8)

**Closed:** the BO²-weighted Pauli term and the C² BO_σ taper (`morse_taper`)
are in `baseline` since the 24.8 fold.

**Symptom.** With `conservative-bo`, 16 free H atoms still form 0 H₂ in 3000
frames at γ 0.005 and 0.05 (1 H₂ at γ 0.3), in the knallgas box and in
1600³ and 2400³ boxes (`density`). Head-on H+H at 1.5 and 3 RT turns back at
2.25/2.13·r0; it binds only at 10 RT.

**Mechanism.** The repulsive De·e^{-2u} term is not BO-weighted, but the
attraction 2De·BO_σ·e^{-u} vanishes with the Gaussian BO_σ (cutoff 2.4·r0).
Between ~1.8·r0 and 2.4·r0 the conservative potential is positive: H–H PE
peaks at +19.1 kJ/mol at 143 pm (U_eff +11.5 including LJ), O–H at +3.5 kJ/mol
(U_eff +2.3) near 192 pm, O–O has none. At 2.4·r0 BO_σ = 0 and the Morse block
switches off, so the energy steps by De·e^{-2u}: 7.7 kJ/mol (H–H), 1.3 (O–H)
with no matching force impulse, a heat source under weak γ.

**Proposed fix (24.4).** Preset `morse-taper` on top of `conservative-bo`:
apply a smooth switch S(r) (1 below ~1.5·r0, 0 at 2.4·r0, C¹) to the whole
Morse energy, V = S(r)·De(e^{-2u} − 2BO_σe^{-u}), with F = −dV/dr. This removes
the 19 kJ/mol H–H recombination barrier and the cutoff step while leaving
the well and inner wall unchanged. Unit test: −dV/dr vs finite difference,
V(2.4·r0) = 0. **Priority: P0** (H + H, the chain carrier step, needs it).

### G24. Thermostat γ couples to the spark and to diffusion — PARTIAL (scene setting, not a kernel defect)

**Symptom.** At γ = 0.3 the photon spark does nothing: H2 stays 8.0 on every
seed and preset (Sweep A), because the 600 kJ/mol O–O stretch is damped
(τ = 3.3 fs) before the O atoms separate. At γ = 0.05, `conservative-bo` at
bath 298 also quenches the spark (H2 8.0, Sweep B). γ = 0.3 also overdamps
transport: D = RT/(mγ) for H drops from 49 to 8 pm²/fs, and 8 OH + 8 H gives
0 H₂O at γ 0.3 vs 5 at γ 0.05 (`gas_experiments`, `conservative-bo`).

**Not the blocker.** "γ = 0.005 too weak, bonds re-dissociate" is ruled out
for `baseline`: H2O = 0 at every γ, and the trace shows the excess heat gone
by frame ~400 (KE_H 51 → 1.3 × 1.5RT) with no reaction afterwards. Note the
`ke_ratio` column is KE/(N·R·T), whose equilibrium value is 1.5 in 3D, so the
"~1.5 after the spark" seen earlier is thermal equilibrium, not residual heat.

**Evidence.** Sweep B, `conservative-bo`, photon 600: H2O mean 1.5/1.5/0.0
at γ 0.005/0.02/0.05 (bath 298) and 3.17/2.50/0.67 (bath 1000).

**Proposed fix.** Scene parameter, no kernel preset: γ = 0.02 fs⁻¹ (τ = 50 fs)
for `knallgas_3d`. A bath of 1000 K helps (raises H2O at every γ) but is not
a 298 K experiment; it compensates the G23 barrier and should not be needed
once G23 is fixed. **Priority: P1** (24.3).

### G25. Spark energy and mode — RULED OUT as a blocker

Photon energy 150 kJ/mol leaves O₂ intact; 300–1000 kJ/mol dissociates it,
and under `baseline` H2O stays 0–0.17 at every energy (Sweep A block
`photon`). Under `conservative-bo` 600 kJ/mol is best (Sweep B: bath 1000,
γ 0.005: 0.83/1.83/3.17 at 300/450/600). Note: `inject_photon` excites every
O–O pair with BO ≥ report_off, so the scene receives 4 × 600 = 2400 kJ/mol,
about 40 × the 59 kJ/mol thermal KE of 24 atoms at 298 K (KE_H peaks at
51–89 × 1.5RT). The mode axis is not a matrix axis; discharge and collision
modes were not swept. **Priority: P3**; for `knallgas_3d` prefer photolysing
a few O₂ (a radical seed) over every O₂ once G22/G23 are fixed.

### G26. σ-only O valence allows O₃/O₄/O₆ chains — CONFIRMED (O sink, not the blocker) — CLOSED (task 24.8, by the O–O blend)

**Closed:** not by `valence-pi` (keep-baseline: breaks H₂O₂, T11) but by the
O–O single/double blend (`oo_single`, 24.5) folded into `baseline` with
`water-fix-3`. O chains remain rare (`knallgas_3d` seed +0: O3:2 of 64 O).

**Symptom.** O chains form without any spark: Sweep A spark=off, bath 298:
O3+ chains 0.2–0.7 per run under every preset; all rows together contain
O3 ×84, O4 ×63, O6 ×15. 8 free O atoms give O3 under `baseline`
(`gas_experiments`).

**Mechanism.** The overcoordination sum uses BO_σ only (`bo_sum[i] += bo_s`
in `forces.rs`). O=O has BO_σ = 1 (BO_π = 0.60 at r0 is excluded), so an O in
O₂ has Δ = ΣBO_σ − 2 = −1 and can take another O without penalty; the
middle atoms of O–O–O–O have ΣBO_σ = 2 = valence. This is G5 (σ-only BO).

**Proposed fix (24.4).** Preset `valence-pi`: include BO_π in the
overcoordination sum (Δ = ΣBO_total − valence), with the matching gradient.
**Priority: P2.**

### G27. Overcoordination too weak at the reporter thresholds (H₃O, H₃O₂) — PARTIAL — CLOSED (task 24.8)

**Closed:** linear-onset overcoordination (`overcoord_linear`) is in
`baseline` since the 24.8 fold; H₃O/H₃O₂ are at most one per run
(`knallgas` 0–1, `knallgas_3d` seed +0: H3O:1).

Under `conservative-bo` the products include H3O ×35, H3O2 ×34, H2O2 ×75,
H2O3 ×24 (Sweep B, all rows) and H3O:2 in 8 OH + 8 H (`gas_experiments`).
These hold H and O away from H₂O (peroxides are real intermediates, H₃O is
not). The overcoordination force acts only for r > r0 (G7, `dbo_dr = 0`
inside r0) and was tested only alone (`overcoord-inner` under the
non-conservative force: same as `baseline`, H2O ≤ 1.17). Valence itself is not
the blocker: O with two H has ΣBO_σ = 2 = valence, Δ = 0, no penalty.
**Proposed fix (24.4):** evaluate `overcoord-inner` combined with
`conservative-bo` + `morse-taper`. **Priority: P2.**

### G28. Angle terms exist only for seeded molecules — CONFIRMED as fact, RULED OUT as a blocker — CLOSED (task 5.32: `gen_angles`, folded into `baseline`)

The UFF angle loop in `forces.rs` iterates `st.angles`, which only the scene
loaders write (`scenes.rs` geometry, legacy JSON `angles`, `wasm_set_angles`);
bonds formed at runtime never get an angle term. But 8 seeded H₂O with no
angle term stay H2O:8 for 3000 frames at γ 0.005/0.05/0.3 under both
`baseline` and `conservative-bo`, the same as with the angle term
(`gas_experiments`). The missing term changes the H–O–H geometry, not the
formula count. **Proposed fix:** dynamic angle generation for runtime bonds
(geometry realism, not T24). **Priority: P3.**

### G29. Delta-LEPS three-body term — RULED OUT for H + OH; PARTIAL for O + H₂

`leps_h_plus_oh`: along the H–O–H 104.5° approach the three-body part of the
work is −1.2 kJ/mol over r = 100–170 pm (slightly attractive) under both
presets, so LEPS does not stop OH from taking a second H. `leps_o_plus_h2`:
an O atom broadside to H₂ pulls the H–H bond apart (Δ force +1.5 to
+3.2 kJ/mol/pm at 120–140 pm), the designed exchange; with the 30 kJ/mol
effective H–H well of G22 this alone dissociates H₂ without forming OH
(4 O + 8 H₂, `baseline`, γ 0.05: H–H broken 9, H–O formed 1). The LEPS term
switches off abruptly when the attacking atom's BO_σ to anything exceeds 0.15
(collinear force on H₂ drops from −0.26 to 0 between 170 and 160 pm), a small
non-conservative step. **Proposed fix:** none needed for T24 once G22 is
fixed; smooth the free-atom gate later. **Priority: P3.**

### G30. Box size, density and 2D-likeness — RULED OUT

The knallgas box (1800 × 1200 × 800 pm, 3 × 2 × 1 cells) holds
13.9 atoms/nm³ (6.9 molecules/nm³, ≈ 280 × an ideal gas at 1 atm and 298 K).
16 free H atoms in 1600³ and 2400³ boxes recombine exactly as rarely as in
the knallgas box (0 H₂ under both presets, `density`), so the blocker is per
encounter (G22/G23), not the encounter rate or the 800 pm depth. With
`conservative-bo`, 8 OH + 8 H in the knallgas box reaches H2O 4–5 in 3000
frames, so the knallgas density is reactive enough. **For `knallgas_3d`:**
2400 pm cube (3 cells/axis, a multiple of 800 pm) for 64 H₂ + 32 O₂ keeps
the knallgas density (192/13.8 nm³ = 13.9 atoms/nm³); a 3200 pm cube
(5.9 atoms/nm³) lowers encounter rates by 2.4 ×. **Priority: P1** (24.3).

### G31. Kernel defects G15–G19 in knallgas — RULED OUT

- **G15 (LJ sign):** LJ as applied contributes ≤ +0.4 kJ/mol to the H–H and
  O–H recombination barriers and −15.5 kJ/mol (H–H), −3.6 (O–H) to the
  wells (`pair_profiles`, U_LJ column). It cannot cause G22/G23; fixing it
  makes those wells shallower by twice that.
- **G16 (Coulomb form):** knallgas atoms carry no charge; Coulomb never runs.
- **G17 (exclusion over-spread):** affects only LJ (ε ≤ 0.65 kJ/mol) and
  Coulomb (off) for pairs sharing a neighbour; below 1 kJ/mol.
- **G18 (cell list):** 3 × 2 × 1 cells, fewer than 4 per axis, so every
  cell is a neighbour of every other; no pair is lost.
- **G19 (reported bonds feed dynamics):** `apply_plasma_break` needs bath
  > 3800 K (never). `apply_boundary` skips reported pairs; the H–H backstop
  r_min = 0.325 × (120 + 120) = 78 pm is above r0 = 74 pm, so an unreported
  H–H pair inside 78 pm is bounced, but `legacy-40a8639` (report 0.40/0.10)
  and `backstop-r0half` (r_min 37 pm) give the same H2O = 0 as `baseline`
  (Sweep A). **Priority: P3** (fix with G19).

### G32. Bond-energy realism — RULED OUT

Table De values are realistic (H–H 432, O–H 459, O=O 498 kJ/mol; 2H₂ + O₂ →
2H₂O releases 474 kJ/mol vs 483 experimental). `bt-h-h` (H–H De 458.39)
gives the same result as `baseline` (H2O 0, H 15.3; Sweep A `gapfix`). The
energies that matter are the effective ones of G22 (H–H +24.5, O–H −79).

### T24 diagnosis summary

| Mechanism | Verdict | Evidence | Proposed fix (24.4 preset) | Priority |
|---|---|---|---|---|
| H–H not reforming / H not binding O (G22: fixed-BO Morse force) | confirmed, primary | `pair_profiles`, `collisions`, `gas_experiments`, Sweep A | `conservative-bo` (exists), re-evaluate combined | P0 |
| Pauli tail barrier + BO-cutoff energy step (G23) | confirmed | `pair_profiles`, `gas_experiments`, `density` | new `morse-taper` (on `conservative-bo`) | P0 |
| γ: 0.3 quenches spark and diffusion; 0.005 not "too weak" (G24) | partial | Sweep A/B, `knallgas_trace` | scene γ = 0.02 for `knallgas_3d` | P1 |
| Spark energy too high (G25) | ruled out | Sweep A `photon`, Sweep B | none; fewer photolysed O₂ in 3D scene | P3 |
| O valence: O₃/O₄ chains (G26, G5) | confirmed (sink) | Sweep A spark=off, `gas_experiments` | new `valence-pi` | P2 |
| OH taking a 3rd H / H₃O, overcoordination G7 (G27) | partial (sink) | Sweep B products | `overcoord-inner` + `conservative-bo` | P2 |
| Missing runtime angle term (G28) | ruled out (fact confirmed) | `gas_experiments` water with/without angle | dynamic angles (later) | P3 |
| Delta-LEPS three-body term (G29) | ruled out for H+OH; partial for O+H₂ | `leps_h_plus_oh`, `leps_o_plus_h2` | none for T24 | P3 |
| Box too small / 2D-like (G30) | ruled out | `density`, `gas_experiments` | 2400 pm cube for `knallgas_3d` | P1 |
| G15, G16, G17, G18, G19 (G31) | ruled out | `pair_profiles`, Sweep A `gapfix`, code | none for T24 | P3 |
| Bond-energy realism (G32) | ruled out | Sweep A `bt-h-h` | none | — |

**Recommendation for 24.4 (in order):** (1) `morse-taper` built on the
`conservative-bo` force, evaluated together with `conservative-bo`, since G22
alone leaves the H + H barrier; (2) `overcoord-inner` and `valence-pi` as
add-ons to that combination, to remove the H₃O and O-chain sinks. Every
combination needs its own preset name; the T3/T9 regressions of
`conservative-bo` (task 19) must be re-checked under the combination.
**For 24.3 (`knallgas_3d`):** 64 H₂ + 32 O₂ in a 2400 pm cube
(13.9 atoms/nm³, same density as `knallgas`), γ = 0.02 fs⁻¹, bath 298 K.

---

## Summary — Priority Fix Order

| # | Gap | Impact | Effort | Blocks |
|---|---|---|---|---|
| G1 | LJ mixing: wrong sigma/epsilon values | High | Medium | T6, T9, all vdW |
| G2 | Bond_Reporter thresholds 0.55/0.25 — **closed (in baseline)** | High | Low | T5, T9 |
| G3 | Morse split not implemented — **closed** | Medium | Low | LEPS accuracy |
| G4 | LJ hard cutoff at BO_ON — **closed (in baseline)** | Medium | Low | Bond formation |
| G7 | dbo_dr zero for r≤r₀ — preset only (T5, T9 regress) | Medium | Low | Overcoord penalty |
| G8 | Backstop threshold breaks after G1 fix — preset only (T10 regresses) | High | Low | Must fix with G1 |
| G5 | σ-only BO (no π) | High | High | Knallgas COMPLETE |
| G6 | No PCA torque (3D projection) — **closed** | Medium | Medium | UX |
| G11 | Coulomb O(N³) exclusion scan — **closed** | Low | Low | Performance |
| G9 | Nascent bond rendering — **closed** | Low | Low | Visual |
| G10 | EHT transition zone — **closed** | Low | Medium | Visual |
| G15 | LJ sign inverted (core attracts) — preset only (`g15-lj`; not folded, T5 regresses; task 5.27) | High | Low | vdW, golden parity; T37, T38 (Ar pairs collapse to 120–220 pm, bath runs away) |
| G16 | Coulomb 1/r³ form vs doc — **closed (in baseline)**: `coul-dsf` folded (task 5.27), DSF form documented (task 5.28) | Medium | Low | Ionic scenes; T30–T32 with G46 |
| G17 | Exclusion bitset over-spread — **closed (in baseline)**: strict exclusion folded with `coul-dsf` (task 5.27) | Medium | Low | H-bond networks |
| G18 | Cell-list edge pair loss (≥ 4 cells) — preset only (`g18-cells`; not folded, no gain and T5 regresses; task 5.27) | Medium | Low | Volume rescale |
| G19 | Reported bonds feed dynamics — preset only (`g19-bo-dyn`; not folded, no gain; task 5.27) | Medium | Medium | Req 9.6 |
| G20 | Property 22 ideal-gas DOF wording | Low | Low | Spec only |
| G21 | Knallgas produces no H₂O — **closed for `knallgas`** (24.8: 5,5,4,6,5,5); `knallgas_3d` 13–17 of 32, open; `knallgas_3d_ign` 28–33 of 32 (2/6 seeds, task 3.4) | High | — | T24 |
| G22 | Fixed-BO Morse force not conservative: H–H well +24.5, O–H −79 kJ/mol — **closed** (24.8 fold) | Critical | Low (preset `conservative-bo` exists) | T24, T15 |
| G23 | Pauli tail barrier (H–H +19 kJ/mol) and BO-cutoff energy step — **closed** (24.8 fold) | High | Medium (`morse-taper`) | T24 (H + H) |
| G24 | γ ≥ 0.05 quenches the spark, γ 0.3 overdamps diffusion — **partial** (scene setting) | Medium | Low | T24, 24.3 |
| G25 | Spark energy / every O₂ photolysed — **ruled out** | Low | Low | — |
| G26 | σ-only O valence allows O₃/O₄ chains — **closed** (24.8, O–O blend; `valence-pi` rejected) | Medium | Medium (`valence-pi`) | T24 yield |
| G27 | Overcoordination too weak: H₃O, H₃O₂ — **closed** (24.8, `overcoord_linear`) | Medium | Low (`overcoord-inner` combined) | T24 yield |
| G28 | Angle terms only for seeded molecules — **ruled out** as blocker | Low | Medium | Geometry |
| G29 | Delta-LEPS: neutral for H+OH, breaks H₂ with O — **ruled out / partial** | Low | Low | — |
| G30 | Box size / density / 2D — **ruled out** | Low | — | 24.3 sizing |
| G31 | G15–G19 in knallgas — **ruled out** | Low | — | — |
| G32 | Bond-energy realism — **ruled out** | Low | — | — |
| G33 | T3 needs an artifact once the O–H well is realistic — **closed** (2026-11-23: T3 is the O–H energy gate, onset is Target T26) | — | — | — |
| G35 | `baseline` O–H force well 78.7 kJ/mol (PE says 459); H–O De 459 is D₀,mean not D_e,mean (487.09) — **closed** (24.8: `baseline` D_e 486.73, T3 ✓) | High | Low (H–O De override preset) / Medium (baseline force consistency) | 24.8 fold |
| G34 | T7 measures one molecule across the z period (22–32° outlier) — **confirmed**, test unchanged | Medium | Low (needs re-baselined threshold) | T7 margin |
| G36 | Folded `baseline` shifts the liquid-water g_OO first peak 272.5 → 317.5 pm (ref 280; `g1` report) — **open**, diagnosed in task 3.15: `overcoord_linear` (physics-gaps.md) | Medium | Medium | `water.rdf_oo_peak`, T39 |
| G37 | PE not invariant under rigid periodic translation (ΔPE −0.1525 kJ/mol) / rotation (−0.0415) on `peroxide_decomp` seed 526 — **diagnosed** (task 5.9): 1-3 exclusion cap in pair-list order (G17), Coulomb + LJ only; invariant under `g17-excl`; `rigid_motion` tests re-enabled under `g17-excl` (task 5.10, seeds 1..1000 until G48) | Medium | Low (`g17-excl`) | Req 5.6, 23.8 (Property 18) |
| G38 | Path_Profile barriers on PE steps at BO_ON; LEPS free-atom gate off at every transition state — **open** (tasks 1.17, 3.3, 3.5, 3.22) | High | Medium (smooth free-valence LEPS weight) | T27, T29 barriers, T66, G44 |
| G39 | Intermolecular H···O contacts feed the overcoordination sum; H-bonded dimer has no well — **open** (task 3.15) | High | Medium (fragment-gated Δ or H-bond term, Phase B) | T39, T41 |
| G40 | `water_liquid` pressure ≈ 7000–7800 bar at 997 kg/m³ (missing cohesion) — **open** (tasks 3.15, 3.16) | Medium | High (depends on G15, G16, G39) | T39 density, NPT scenes |
| G41 | O₂ and N₂ aggregate into O₄–O₁₆ / N₄–N₆ (σ-only valence count) — **open** for O₂ (N₂ fixed by task 5.32 `val-pi`, folded) | High | Medium (`valence_pi` on today's `baseline`) | T28, T34, T36 margin, `knallgas_3d_ign` |
| G42 | O₃ forms as a 60° ring at 153–155 pm, never bent — **open** (task 5.32: generated angles open some O₃, r_OO still ≈ 150 pm) | Medium | Medium (with G41, G28) | T34 geometry |
| G43 | No N≡N: `parse_smiles` has no `#`, N–N row is the 163 kJ/mol single bond — **closed** (task 5.32: `#`, N–N single/triple blend) | Medium | Medium | T36 (seeded workaround), nitrogen chemistry |
| G44 | H₂O₂ chain stops at OH: OH + H₂O₂ and HO₂ + OH too slow — **open** (task 3.11) | Medium | Medium (Path_Profiles, then G38) | T33 O₂ ≥ 1 |
| G45 | H–N–H θ₀ is the 109.5° default (ref 106.67°) — **closed** (task 5.32: per-element θ₀, N 106.7°) | Low | Low | T35 margin |
| G46 | Ions bond through neutral covalent Morse rows (OH⁻ + OH⁻ → H₂O₂, Na–Cl clusters, Ca–F 128–155 pm) — **open** (tasks 3.8–3.10) | High | High (Phase B Electrostatics_Solver + Charge_Model, ionic rows) | T18, T30, T31, T32 |
| G47 | CH₄ does not ignite at 1500–3000 K — **open**, not diagnosed (task 3.6) | Medium | Unknown | T28 |

## T24 fix presets (task 24.4)

All off by default; `baseline` and `legacy-40a8639` are bit-identical
(golden `tests/determinism.rs` unchanged). Presets in `config.rs`:

| Preset | Flags | Cause |
|---|---|---|
| `morse-taper` | `conservative_bo`, `morse_taper` | G22 + G23 |
| `valence-pi` | `valence_pi` | G26 |
| `overcoord-linear` | `overcoord_linear` | G27 |
| `taper-overcoord` | taper + `overcoord_inner` | G22 + G23 + G27 (G7 form) |
| `taper-valence-pi` | taper + `valence_pi` | G22 + G23 + G26 |
| `taper-oc-linear` | taper + `overcoord_linear` | G22 + G23 + G27 |
| `water-fix` | taper + `overcoord_linear` + `valence_pi` | all of the above |

- **`morse-taper`** (`pair::morse_force_taper` / `morse_energy_taper`):
  V = De·(x² − 2x), x = B(r)·e^{-u}, B = BO_σ·S with S the C² smootherstep
  from 2·r0 to 2.4·r0. For r ≤ r0 it is the ordinary Morse wall. The Pauli
  term is BO²-weighted, so V rises monotonically from −De at r0 to 0 at
  2.4·r0: H–H well −432 (U_eff with LJ −431.7), O–H −459 (−458.6), no outer
  barrier (was +19.1 / +3.5 kJ/mol under `conservative-bo`), and V = F = 0 at
  the cutoff (no 7.7 kJ/mol step). The overcoordination sum and gradient use
  the same tapered B. Property 9 holds through the cutoff
  (`tests/pair_gradient.rs`). Side effect: with no Pauli tail, the 1-3 H···H
  in water attracts (−25 kJ/mol at 89°), so T7 fails (mean 89°) unless the
  linear overcoordination is on.
- **`valence-pi`**: Δ = Σ(BO_σ + BO_π) − valence with dBO_π/dr in the gradient
  (`pair::bond_order_pi_deriv`). Removes O₃ chains in knallgas but breaks the
  H₂O₂ O–O bond at 220 K (T11 OO 3–4 of 6): BO_π(O–O) is 0.12–0.29 at
  135–145 pm.
- **`overcoord-linear`** (`pair::overcoord_linear_energy`): E = ko·Δ²/(Δ + 0.05).
  The ReaxFF form ko·Δ²/(1 + cs·Δ) is quadratic at small Δ, so a saturated
  atom still gains from a partial bond (H₃, H₃O, the 1-3 H···H); the linear
  onset costs ≈ ko per unit BO. Under the fixed-BO force alone it fails T15.
Evaluation (`scripts/diag/water-fix-matrix.json`, sweep
`water-fix-20261122T204152Z`, knallgas spark 10, 3010 frames, seeds +0..+5;
gates from `node scripts/validate.js --config <preset>`; P4 for every preset
via `node scripts/diag/parity-presets.js <presets…>`, 15/15 scenes bitwise):
| Preset | knallgas H2O per seed (298 K, γ 0.005) | mean | 1000 K, γ 0.005 | knallgas_3d mean (need 32) | T1–T11 failing | T15 drift |
|---|---|---|---|---|---|---|
| baseline | 0,0,0,0,0,0 | 0.00 | – | 0.0 | none | 8.4e-3 |
| conservative-bo | 0,0,0,2,4,3 | 1.50 | 3.17 | 9.0 | T3, T5, T9 | 1.8e-4 |
| morse-taper | 1,3,1,2,4,2 | 2.17 | 2.50 | 6.0 | T5, T7, T9 | 2.8e-5 |
| valence-pi | 0,0,0,0,0,0 | 0.00 | 0.67 | 0.5 | T5, T11 | 8.4e-3 |
| overcoord-linear | 0,0,1,0,0,1 | 0.33 | 0.67 | 1.2 | T5, T9 (+T15 fail) | 2.7e-2 |
| taper-overcoord | 1,2,1,3,2,2 | 1.83 | 3.33 | 6.0 | T5, T7, T9 | 1.5e-4 |
| taper-valence-pi | 2,4,5,3,4,3 | 3.50 | 3.67 | 10.3 | T5, T7, T9, T11 | 2.8e-5 |
| taper-oc-linear | 2,4,5,1,4,5 | 3.50 | 3.83 | 11.7 | T3, T5 | 2.1e-5 |
| water-fix | 3,5,3,0,4,6 | 3.50 | 5.67 (8,6,6,4,4,6) | 12.2 | T3, T11 | 2.1e-5 |
No preset passes T24. `water-fix` at bath 1000 K meets ≥ 4 on every knallgas
seed; at 298 K seed +3 forms 0. Remaining sinks under the taper presets:
H₂O₂ and unreacted H₂ (2–3 of 8); H₃/H₃O vanish with `overcoord-linear`.
T3 (water dissociation onset) fails under every `overcoord-linear`
combination: no O–H break up to 3500 K in 300 frames.
