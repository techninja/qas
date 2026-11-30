# QAS Physics Gap Analysis — vs physics-engine.md spec and LAMMPS ReaxFF — T24 fix rounds

Split from [physics-gaps.md](physics-gaps.md) for length; content unchanged.

## T24 second fix round (task 24.5)

**Result.** New preset `water-fix-2` passes T24 on `knallgas` at 298 K
(H₂O per seed +0..+5: 5,6,5,4,4,5) and every gate except **T3**. A second
preset, `water-fix-2-t3`, passes every T1–T11 gate (T3 at 2000 K) but fails
T24 (2,3,6,5,5,3). No preset passes both, and the blocker is T3 itself (G33
below). `knallgas_3d` improves from 12.2 (`water-fix`) to 14.5 of the 32
needed. Thresholds, `baseline`, `legacy-40a8639` and the golden test are
unchanged (`tests/determinism.rs` passes; `validate.js --gates-only` is
15/15 on `baseline`).

**Update 2026-11-23 (T3 redefinition, G33).** T3 now counts only O–H
(`H-O`) breaks over 2000 frames per temperature (approved definition update).
`baseline` still passes (onset 1500 K, 15/15 gates). `water-fix-2` still
fails only T3 (no O–H break at any temperature, also in 30 ps), so the 24.5
goal is **not** met. `water-fix-2-t3` passes all 15 gates (T3 at 3500 K
through an intermolecular H···O contact) and still fails T24 on `knallgas`
(2,3,6,5,5,3). Details at the end of G33.

**Update 2026-11-23 (T3 energy gate, T26).** T3 is now the O–H bond
energetics gate and the onset is Target T26 (G33 resolution). Every preset
fails T3: `baseline` D_e 78.71 kJ/mol, `water-fix-2` and `water-fix-2-t3`
458.64 kJ/mol (band 461.74–512.44). All other gates pass for the three.
T26 passes only for `water-fix-2` (no O–H break ≤ 3500 K). See G35.

**Update 2026-11-23 (`water-fix-3`).** `water-fix-3` (H–O De 487.09, α
2.2520, H–O–H bonus E_s 39.2 / k₂ 6) passes all 15 gates (T3 D_e 486.73
kJ/mol), T26, and T24 on `knallgas` at 298 K (5,5,4,6,5,5): the 24.5 goal
is met. `knallgas_3d` 15,15,13,17,14,16 (need 32). See "`water-fix-3`"
below.

### New kernel terms (`physics/manybody.rs`, off by default)

Both read the tapered σ bond order B (`pair::bond_order_sigma_tapered`, table
r0) through the CSR adjacency of the 1-3 exclusion pass. They do not change
the BO_ON tests (exclusion, `bonded12`, `leps_pairs`), so the LEPS free-atom
shortcut guard `leps_free_from_pairs` stays valid. They allocate nothing
(`tests/alloc.rs`), conserve momentum (`tests/momentum.rs`), and their
forces are −∇ of the PE they add (`tests/manybody_gradient.rs`, property
tests on H₂O₂ + H, O₃ + H and H₂O + H + O clusters, and the full
`water-fix-2` force field).

- **`oo-blend`** (`cfg.oo_single` = (De, r0, α, w)). The O–O pair energy is
  F·V_D + (1 − F)·V_S, where V_D is the table O=O (498 kJ/mol) and V_S is the
  O–O single bond. F = f_i·f_j, and f = S((1 − o)/w) is the free valence of
  each O. Here o is the O's B to every atom except its O–O partner, and S is
  the C² smootherstep (`pair::oo_free_valence`). So O₂ keeps 498 kJ/mol,
  while HO–OH, HO–O and the middle O of O₃ get the single bond. The term adds
  ΔE = (1 − F)(V_S − V_D): a radial force on (i, j), plus a pair force on
  every other bonded neighbour of i and j (through ∂f/∂o). Seeded bonds with
  a scene Morse override (the `peroxide_decomp` O–O, De 146) are left to the
  pair loop. `water-fix-2` uses V_S = (213 kJ/mol, the HO–OH D0; r0 121 pm and
  α 2.659/Å of the O=O row; w = 0.5). With r0_S = 147.5 pm (the real H₂O₂
  length), V_S still binds at 170–200 pm, where the table BO_σ that the
  overcoordination sum reads is already small. Saturated O atoms then bind
  each other: a cyclic H₃O₃ forms and T5 fails (OO:3). w = 0.5 lets the new
  bond form before the O–O bond loses its π energy, so H + O₂ → HO₂ has no
  plateau (w = 1: 0 HO₂ from 8 H + 4 O₂ in 2000 frames; w = 0.5: 2).
- **`hoh-bonus`** (`cfg.hoh_bonus` = (E_s, k₂, cos θ₀)). For each O with H
  neighbours a and b: E = −E_s·B_a·B_b·exp(−k₂(cos θ − cos θ₀)²)
  (`pair::hoh_bonus_energy` / `hoh_bonus_forces`). A pair potential gives
  both O–H bonds of water the same 459 kJ/mol, but HO–H is the stronger one
  (D0 499 vs 428 for OH). So the model had OH + H₂ → H₂O + H uphill by
  27 kJ/mol (real −63). The bonus also acts as a valence-angle term for
  runtime-formed water, which had none (G28): its bending constant is
  2·E_s·k₂·sin²θ₀. `water-fix-2` uses E_s = 61 (water atomization
  918 + 61 = 979 kJ/mol), k₂ = 2.0 (215 kJ/mol/rad²) and θ₀ = 104.5°.
- Knobs for `water-fix-2-t3`: `over_lin_delta_h` (the G27 onset δ for H,
  separate from `over_lin_delta` for the other elements) and `taper_hh` (an
  H–H-only taper window; `forces::taper_for`).

Model energetics under `water-fix-2` (pair De plus these terms, equilibrium
geometry, kJ/mol; real ΔH₀ in brackets): H + O₂ → OH + O +39 (+70);
H + O₂ → HO₂ −174 (−203); OH + H₂ → H₂O + H −88 (−63);
H + H₂O₂ → H₂O + OH −307 (−285); 2 OH → H₂O₂ −213 (−213);
O + O₂ → O₃ +72 (−106, so O chains are no longer a sink). The `diag_water`
scan `abstraction_barrier` gives a collinear OH + H₂ barrier of 25.7 kJ/mol
(real ~22) with the bonus, against 53.5 under `taper-oc-linear` and 0.1
under `morse-taper` (the latter is why H₃/H₃O form there).

### Candidates (knallgas 298 K, γ 0.005, spark 10, 3010 frames)

Gates are from `node scripts/validate.js --config <preset>` (T1–T11, T6,
P1–P4, T15); P4 per preset is from `scripts/diag/parity-presets.js` (15/15
scenes bitwise for `water-fix-2`, `water-fix-2-t3` and `baseline`). Sweep:
`.check/sweeps/water-fix-2-20261123T003620Z.{csv,jsonl,summary.tsv}`
(`npm run sweep -- --name water-fix-2 --matrix-file scripts/diag/water-fix-2-matrix.json`).
Gate JSON: `.check/t245/<preset>.json`. Rows marked † were run during
iteration as temporary configurations, not presets. Their T24 numbers come
from `scripts/diag/t24-quick.js`, which runs the same CLI cells as the sweep.

| Candidate | H₂O seeds +0..+5 | seeds +6..+11 | knallgas_3d | Failing gates | T15 drift |
|---|---|---|---|---|---|
| `water-fix` (24.4) | 3,5,3,0,4,6 | 6,5,5,6,0,4 | 13.0 (2 seeds) | T3, T11 | 2.1e-5 |
| † `water-fix` + BO_π threshold (0.3–0.5) | – | – | – | T3, T11 (OO 3, unchanged) | – |
| † `taper-oc-linear`, taper 1.4–1.7·r0 | 4,4,4,3,5,4 | 2,3,4,7,2,4 | 21.5 (2) | T3, T7, T9 | – |
| † + `oo-blend` (r0_S 147.5) + `hoh-bonus` k₂ 2 | 5,4,7,5,5,6 | 5,5,5,5,0,5 | 13.7 (3) | T3, T5 | – |
| † same, H–O De 428 (OH D0) | 2,1,6,2,4,2 | 1,3,3,4,2,4 | 13.0 (2) | – | – |
| † same, H–H De 458 (`bt-h-h`) | 2,4,7,6,2,5 | 6,3,3,4,0,6 | 17.5 (2) | – | – |
| **`water-fix-2`** | **5,6,5,4,4,5** | 4,4,4,7,0,2 | 14.5 (6 seeds: 16,16,14,8,14,19) | **T3** | 1.6e-5 |
| † `water-fix-2`, δ_H 0.3, H–H taper 1.5–1.8, θ₀ 110° | 4,5,5,4,4,6 | 6,6,2,3,0,4 | 12.0 (2) | T3 | – |
| † same, δ_H 0.5 | 3,3,4,4,2,8 | 3,4,1,3,2,3 | 12.5 (2) | T5 | – |
| `water-fix-2-t3` (δ_H 1.0, H–H taper 1.5–1.8, θ₀ 110°, k₂ 3.67) | 2,3,6,5,5,3 | 2,5,3,3,2,3 | 9.2 (6 seeds) | none | 1.3e-5 |

Seed +10 forms 0 H₂O under every preset: its photon breaks only one O₂, which
recombines. Over 12 seeds `water-fix-2` averages 4.17 (`water-fix` 3.92), so
its pass on +0..+5 has little margin: seeds +11 (2) and +10 (0) would fail.
At 1000 K `water-fix-2` gives 4,5,4,2,6,7.
`knallgas_3d` performance: 2.43 ms/frame (`baseline` 2.01, `water-fix` 2.31).

### What was tried and why it was dropped

- **BO_π threshold for `valence-pi`** (count BO_π only above 0.3–0.55, C²
  ramp): T11 stays at OO = 3. The thermal ignition of `peroxide_decomp`
  (450 K) compresses O–O to where BO_π passes any useful threshold, and the
  π penalty then pushes the pair apart. Replaced by `oo-blend`, which removes
  the O-chain sink (G26) from the energy side and leaves T11 at OO = 6. The
  ramp code was removed.
- **Short taper for all pairs** (1.4–1.7·r0): gives the best `knallgas_3d`
  (21–24), but T9 fails (HF = 0: F + H₂ captures less). An H–H-only short
  taper (`taper_hh`) keeps T9.
- **H–O De 428** (the OH-radical D0): lowers the driving force and gives
  fewer H₂O. **H–H De 458** (`bt-h-h`, the H₂ De; the rest of the table is
  D0-like): no gain within seed noise.
- **Overcoordination δ** (G27 onset width): as δ grows from 0.05 to 1, the
  H–H 1-3 contact that T3 counts appears (none → 3500 K → 2000 K). H₃, H₄ and
  H₃O₂ sinks return at the same rate (G33).

### G33. T3 requires an artifact once the O–H well is realistic — CONFIRMED (blocks `water-fix-2`)

T3 (`water_cluster`, 300 frames = 450 fs per bath temperature, γ 0.3) passes
when any reported bond breaks first between 1500 and 3500 K. Under `baseline`
the breaks are O–H dissociations (`BROKEN(24,25)` and similar at 1500 K),
because the effective O–H well there is ~93 kJ/mol (G22). Under every taper
preset the O–H well is the full 459 kJ/mol. Reporting an O–H break means
stretching it to BO < 0.25 (158 pm), which costs ~406 kJ/mol. A Kramers
estimate at 3500 K (RT = 29 kJ/mol) gives ~10⁻⁷ such events over 30 bonds in
450 fs. So every taper preset that passes T3 does so through **intramolecular
H–H 1-3 contacts**: the two H atoms of one water reach BO ≥ 0.55 (104 pm,
H–O–H ≈ 65°) and separate again. Examples: `morse-taper` at 3000 K
`BROKEN(18,20)`, `BROKEN(21,23)`; `water-fix-2-t3` at 2000 K `BROKEN(33,35)`,
`BROKEN(21,23)`. Each slot triple is H,O,H. The same weak H overcoordination
that allows these contacts at 2000–3500 K also allows H₃, H₄ and H₃O₂ in
knallgas, which costs T24. No setting of δ_H separates the two (table
above). Ways forward, both needing approval: redefine T3 to count only O–H
breaks (or the Thermal_Break of an O–H pair), with a threshold set from a
realistic water model; or a Threshold_Update of `T3.first_break_k`. Neither
was done here. **Priority: P1** (gates the fold of any realistic-well preset).

**T3 redefinition (approved by the project maintainer, 2026-11-23).** T3 now
counts only `H-O` BROKEN events (`--events` EV lines; slot elements from the
`water_cluster` H,O,H layout) and runs 2000 frames (3 ps) per bath
temperature. The pass range 1500–3500 K is unchanged. The record is the
`definition` row in `UPGRADE_TODO.md` "Approved Threshold Updates" and
`DEFINITIONS.T3` in `scripts/validate/thresholds.js`; reference
`bond.H-O.D` (487.09 kJ/mol). Window choice: 3 ps is ~330 O–H stretch
periods and ~900 bath times (τ = 3.3 fs) per temperature, with 7 runs in
parallel (the full validate stays ~10 s). It cannot go to 3000 frames:
`baseline`'s first O–H break at 1000 K is at frame 2999, so a 3000-frame
window would move its onset to 1000 K and fail the gate. Re-run results
(first `H-O` break frame per temperature, `/tmp` probe of the same runs):

| Preset | T3 onset | First `H-O` break |
|---|---|---|
| `baseline` | **1500 K ✓** | 1500 K frame 29 (native O–H); 1000 K only at frame 2999 |
| `water-fix-2` | **none ✗** | no `H-O` break at any temperature, also with 20000 frames (30 ps) |
| `water-fix-2-t3` | 3500 K ✓ | 3500 K frame 1465: `BROKEN(15,34)`, H of molecule 5 and O of molecule 11, formed at frame 1455 |

The redefinition removes the H–H 1-3 artifact but does not unblock
`water-fix-2`. `water-fix-2-t3` still passes only through an artifact: a
10-frame intermolecular H···O contact that the reporter counts as a bond.
Its own O–H bonds never break. With the 459 kJ/mol O–H well no preset can
show a thermal O–H dissociation at ≤ 3500 K on an MD time scale (the Kramers
estimate above gives ~10⁻⁶ events in 3 ps). Real water dissociation at
2500–3500 K is an equilibrium effect over µs and longer. A T3 that a
realistic well can pass needs a different measure (for example a free-energy
or stretched-bond probe, or a higher temperature range set from a realistic
water model). That needs another approval.

**Resolution (2026-11-23, maintainer decision "Both", approved).** (a) T3
is now the "O–H bond energetics" gate: `qas_sim --pair-profile H,O
--config <preset>` (new, additive CLI flag; `src/bin/qas_sim/profile.rs`)
prints the two-atom H–O curve; D_e = −min U_eff (U_eff = −∫F dr from 790 pm)
and r_e must lie within the reference uncertainty + 5 % of `bond.H-O.D`
(487.09 kJ/mol, D_e_mean) and `h2o.r_oh` (95.78 pm, r_e), i.e. 461.74–512.44
kJ/mol and 90.94–100.62 pm. (b) The onset is Target T26 (same 2000-frame,
`H-O`-only runs), expected first break 4786–9376 K from n(T) =
N·τ·ν·exp(−D_e/RT) (N = 30, τ = 3 ps, ν = 1.149·10¹⁴ s⁻¹), so "none ≤ 3500 K"
passes. Results: `baseline` D_e **78.71** kJ/mol (T3 ✗, T26 ✗ at 1500 K);
`water-fix-2` **458.64** kJ/mol (T3 ✗ by 3.1 kJ/mol, T26 ✓ none, T24
`knallgas` 5,6,5,4,4,5 ✓); `water-fix-2-t3` 458.64 kJ/mol (T3 ✗, T26 ✗ at
3500 K, the H···O contact artifact). r_e = 96.0 pm for all three. G33 is
closed as a test-definition gap; the remaining gaps are in G35.

### G35. `baseline` O–H force well is 78.7 kJ/mol, not 459 — CONFIRMED (T3 gate) — CLOSED (task 24.8)

**Closed:** with `water-fix-3` folded, `baseline` gives D_e 486.73 kJ/mol,
r_e 96.0 pm (PE 487.09) and passes T3
([bond_table report](fidelity/bond_table-water-fix-3-20261123.md): accept,
ω_HO 3639 → 3832 cm⁻¹). The pre-fold numbers below are for
`baseline-pre-wf3`.

`--pair-profile H,O --config baseline` (and `legacy-40a8639`): the reported
PE has a 459.00 kJ/mol well at 96 pm, but integrating the force on the pair
gives a 78.71 kJ/mol well at the same r. Dynamics follow the force, so
`baseline` water dissociates at 1500 K in 3 ps (T26 n_expected = 1.1·10⁻¹³
for the reference well). The `water-fix-2` presets (taper + overcoord-linear)
make force and PE consistent (U_eff 458.64 vs PE 459.00). Not changed in
24.5; it is a finding for the 24.8 fold.

**H–O De kind.** The table De of 459 kJ/mol is the mean **D₀** per O–H bond
in H₂O (TAE₀/2 = 458.9), not the mean **D_e** (487.09, ZPE added back). A
classical well is a D_e, so even the consistent `water-fix-2` well is 3.1
kJ/mol below the T3 band. The realistic fix is an H–O De near 487 kJ/mol
(a `pair_overrides` preset), to be re-checked against T24 and every gate.

**Fix: preset `water-fix-3`** (next section) sets H–O De 487.09; T3 now
measures D_e 486.73 kJ/mol, r_e 96.0 pm.

**Bond_Reporter flicker above 3500 K.** `water_cluster --bath 4000` (and
higher) reports every O–H bond BROKEN and FORMED again in frame 1 for both
`baseline` and `water-fix-2`, so T26 cannot extend above 3500 K.

### G34. T7 measures one molecule across the periodic z boundary — CONFIRMED (test artifact, not changed)

The T7 check (`baseline.js`) takes the H–O–H angle from raw coordinates. In
`water_cluster` at frame 300, the molecule in slots 36–38 straddles the
600 pm z period: one H appears 545 pm from its O, and that angle reads
22–32° under every preset. The T7 mean (100–109°) therefore needs a true mean
of ≥ 105.4° over the other 14 molecules. That takes net H···H 1-3 repulsion,
more than the 104.5° angle term alone gives (99.6–99.7° under every short
H–H taper). Using the minimum image would put `baseline` at a true mean of
~112° and fail its own T7, so the check was left unchanged. `water-fix-2`
passes T7 at 101.6° through the H repulsion of `overcoord-linear`;
`water-fix-2-t3` passes at 102.8° through the bonus's θ₀ = 110°. Flexible
water models also set θ₀ above the 104.5° gas value (SPC/Fw: 113.24°).
**Priority: P2** (fix together with a re-baselined T7 threshold).

### `water-fix-3`: H–O well at D_e, bonus re-derived — passes the 24.5 goal

`water-fix-3` = `water-fix-2` with `pair_overrides` H–O De 487.09 kJ/mol
(`bond.H-O.D`, D_e_mean) and α 2.2520/Å, and `hoh_bonus` (39.2, 6.0, cos
104.5°) (`config.rs`: `WF3_PAIRS`, `WF3_HOH`).

- **α.** ω = α·√(2De/μ) (`harmonicWavenumber`, IUPAC masses). At De 487.09,
  α 2.203 gives 3749 cm⁻¹ (−2.2%); α = 2.203·3832/3749 = 2.2520 gives the
  reference 3832 cm⁻¹ (`bond.H-O.omega`), the same rule as the `bt-*`
  presets. r0 stays 96 pm.
- **E_s.** With the bonus unchanged (E_s 61) the first bond HO–H is
  487 + 61 = 548 kJ/mol against a real D_e(HO–H) = D₀ 492 (ATcT) +
  ZPE(H₂O) 56.4 − ZPE(OH) 22.1 = 526.3. E_s = 526.3 − 487.1 = 39.2 restores
  it. The OH radical stays at 487 (real D_e ≈ 449): a pair potential cannot
  split the two bonds further while T3 holds the diatomic H–O curve to the
  mean.
- **k₂.** The bonus bend constant is 2·E_s·k₂·sin²θ₀. k₂ = 6 gives 441
  kJ/mol/rad², near water's f_α ≈ 0.70 aJ/rad² (420); E_s 39.2 with k₂ 2
  gives 147.

Iterations (knallgas 298 K seeds +0..+5 / knallgas_3d seeds +0..+5,
`scripts/diag/t24-quick.js --3d 6 --bath 298`; OH + H₂ → H₂O + H barrier
and product-corner ΔE from `diag_water::abstraction_barrier`):

| Variant (all with De 487.09) | `knallgas` H₂O | min | `knallgas_3d` mean (min) | Barrier / ΔE kJ/mol |
|---|---|---|---|---|
| `water-fix-2` (De 459, reference) | 5,6,5,4,4,5 | 4 | 14.5 (8) | 25.7 / −86.1 |
| α 2.252, E_s 61, k₂ 2 (first `water-fix-3`) | 3,5,4,6,3,4 | 3 | 15.2 (10) | 21.8 / −114.1 |
| α 2.203, E_s 61, k₂ 2 | 5,5,3,3,4,4 | 3 | 14.7 (11) | 19.4 / −114.1 |
| α 2.252, E_s 33, k₂ 2 | 6,4,2,5,4,4 | 2 | 16.0 (14) | 32.5 / −86.1 |
| α 2.203, E_s 33, k₂ 2 | 0,4,6,3,4,2 | 0 | 14.7 (13) | – |
| α 2.252, E_s 5, k₂ 2 | 3,2,5,5,4,3 | 2 | 15.0 (12) | – |
| α 2.252, E_s 45, k₂ 2 | 6,4,4,5,5,4 | 4 | 14.7 (9) | – |
| α 2.252, E_s 61, k₂ 3 / 4 / 6 | 3,6,3,5,5,6 / 3,4,1,4,2,6 / 6,4,4,6,6,4 | 3 / 1 / 4 | 13.5 / 11.8 / 13.0 | 21.8 (k₂ 6) |
| α 2.252, E_s 61, k₂ 3.67, θ₀ 110° | 4,5,4,5,5,4 | 4 | 13.3 (9) | – |
| α 2.252, E_s 39.2, k₂ 2 | 4,6,6,4,3,4 | 3 | 14.2 (13) | 30.0 / −92.3 |
| α 2.252, E_s 39.2, k₂ 3.67, θ₀ 110° | 6,4,6,6,4,2 | 2 | 14.3 (10) | – |
| **α 2.252, E_s 39.2, k₂ 6 (`water-fix-3`)** | **5,5,4,6,5,5** | **4** | **15.0 (13)** | **30.0 / −92.3** |

Per-seed counts move by ±2 between near-identical variants (k₂ 3 → 4 → 6
gives min 3 → 1 → 4), so a 6-seed min ≥ 4 is a noisy criterion. The chosen
parameters come from the reference values above, not from the best seed
row; E_s 61 with k₂ 6 also passes (min 4) but keeps HO–H 22 kJ/mol too
deep and a bend constant of 686. `water-fix-3` on seeds +6..+11: 5,2,6,4,0,4
(`water-fix-2`: 4,4,4,7,0,2); 12-seed mean 4.25 (4.17).

`node scripts/validate.js --config water-fix-3`: gates 15/15 (T3 D_e
486.73 kJ/mol, r_e 96.0 pm, PE well 487.09), T26 ✓ (no O–H break ≤ 3500 K),
T15 drift 0, T23 r_OH 97.15 pm θ 105.96°, P3/P4 15/15 scenes. Failing
targets as for `water-fix-2`: T12, T18, T21, T24 (`knallgas_3d` only:
15,15,13,17,14,16, need 32), BOND_AUDIT (H–H.De). `elementary_steps`:
H + H₂O₂ → H₂O + OH runs (2 H₂O in 2000 frames; `water-fix-2` 0), OH + OH
gives H₂O₂ as before.

Open: the OH + H₂ barrier rose from 25.7 to 30.0 kJ/mol (real ~22). The
bonus assists the H_b approach (B_a·B_b), so a smaller E_s raises the
barrier; at E_s 61 it is 21.8 but HO–H is 548. Lowering it without
changing the bond energies needs a different term, not a parameter.

### Remaining T24 limits

- `knallgas_3d` (needs 32 of 64): 15 of the 32 O₂ survive the spark, and
  H₂O beyond the photolysed O needs the chain step OH + H₂ → H₂O + H. With a
  realistic barrier (25.7 kJ/mol in `water-fix-2`, 30.0 in `water-fix-3`,
  ~22 real), that step runs at about
  10⁻⁴ per collision at 298 K. The real rate at this density gives a lifetime
  of ~30 ns against the 4.5 ps window, so at a 298 K bath the 3D target needs
  more heat from the spark or a longer window. At the end of the run,
  `water-fix-2` still has H₂ ≈ 24, H ≈ 12, HO₂ ≈ 10 and H₂O₂ ≈ 7.5
  (2 seeds). Lowering the abstraction barrier below the real one would be
  tuning to the test.
- `knallgas`: the remaining products are unreacted H₂ (1.8 of 8) plus one
  O-containing sink per run (HO₂, HO, O₂). After ~2000 frames the mixture is
  nearly frozen: 30010 frames give a 12-seed mean of 4.58 against 4.17 at
  3010.

### Other checks

- `physics::pair::tests::overcoord_linear_is_c1_and_derivative_matches`
  passes alone (`cargo test --release --features cli --lib
  overcoord_linear_is_c1`) and in the full suite. It tests a pure function
  with a 1e-6 relative FD tolerance, about 10⁴ above the FD error, so the
  earlier failure was not reproducible here. The function now takes δ as an
  argument and the test passes `OVER_LIN_DELTA`.
- Full suite (`cargo test --release --features cli --no-fail-fast`): every
  target passes except `rigid_motion::pe_invariant_under_periodic_translation`
  (`peroxide_decomp` seed 867, PE diff −0.44 kJ/mol). That failure also
  occurs on `baseline` and predates this task. After the 24.8 fold both
  `rigid_motion` properties fail on `peroxide_decomp` seed 526 (periodic
  translation −0.1525, rotation n=11 −0.0415 kJ/mol), with the same
  differences under `baseline-pre-wf3`; a direct check (200 seeds × 4
  translations) gives 4/800 failing cases under every preset tried
  (`baseline-pre-wf3`, `conservative-bo`, `morse-taper`, `taper-oc-linear`,
  `water-fix-2`, `baseline`). So it is a pre-existing defect in a term the
  fold does not touch, and it stays open.
- Diagnostics added to `wasm-kernel/tests/diag_water.rs` (`#[ignore]`d):
  `elementary_steps` (H + O₂, OH + H₂, H + H₂O₂, O + H₂, OH + OH gases per
  preset, `QAS_DIAG_PRESETS`) and `abstraction_barrier` (minimax OH + H₂
  barrier on a collinear scan).

## Fold of `water-fix-3` into `baseline` (task 24.8)

`baseline` = `water-fix-3` except the name (`wasm-kernel/src/physics/config.rs`);
the pre-fold config is preset `baseline-pre-wf3`, and every trial preset is
built on it. Reports (`npm run fidelity -- --item <item> --baseline baseline
--candidate water-fix-3 --tag water-fix-3`): `d3` accept (0.0140 → 0.0058),
`bond_table` accept (0.0241 → 0.0046); `g1` and `baoab` keep-baseline (no
Realism_Gain, run for information). `water-fix-2` is keep-baseline on `d3`
and `bond_table` (T3 ✗). Dispositions of every T24 preset are in
`UPGRADE_TODO.md` ("What NOT to change"). Closed: G21 (`knallgas` only),
G22, G23, G26, G27, G35.

### G36. Folded `baseline` moves the liquid-water g_OO first peak out — OPEN

**Diagnosed (task 3.15):** the term is `overcoord_linear` (G27); see
"G36 diagnosis" in [physics-gaps.md](physics-gaps.md), sweep
`.check/sweeps/diag-g36-20261124T033000Z.jsonl`, follow-ups G39 and G40.

[g1 report](fidelity/g1-water-fix-3-20261123.md) (`water_liquid`, 298 K,
frames 300 and 900): the O–O first peak is at 317.5 pm under `water-fix-3`
against 272.5 pm under `baseline-pre-wf3` (reference 280 ± 2 pm; error 2.7 →
13.4 %), while θ_HOH improves (112.3° → 106.2°, ref 104.48°) and D is
unchanged (1.79 → 1.76·10⁻⁹ m²/s, ref 2.30). The `g1` item is the
non-bonded set, which the fold does not change, so this did not block the
fold; under the Realism_Gain rule an error growth of 0.107 (> 0.05) would
block a `g1` candidate. Likely cause, not yet checked: the O–H bonds are
stiffer and the intermolecular H···O contacts now see the tapered,
BO²-weighted Pauli term instead of the full-strength one, so hydrogen-bond
distances change. Next step: an O···O pair profile in `water_liquid` per
preset and the H···O contact distance distribution.

### G37. PE not invariant under rigid periodic translation / rotation — CLOSED (task 5.27): fixed in `baseline`

**Closed by the task 5.27 fold.** No `g37-*` preset was needed: the cause is
G17, and `excl_strict` is part of `coul-dsf`, which was folded into
`baseline` (docs/fidelity/polarity-coul-dsf-20261127.md). `baseline` is
therefore invariant under rigid periodic motion like `g17-excl`;
`baseline-pre-b` and older presets keep the order-dependent exclusion.

Earlier status: DIAGNOSED (task 5.9), fixed under `g17-excl`; tests re-enabled (task 5.10).

Found by the `wasm-kernel/tests/rigid_motion.rs` property tests in the task
24.10 checkpoint. On `peroxide_decomp` seed 526 (24 atoms, box
2000 × 1200 × 600 pm) the potential energy changes when the system moves
rigidly (`.check/t2410-check.out`):

- periodic translation by 0.872 box heights
  (`pe_invariant_under_periodic_translation`): ΔPE = −0.1525 kJ/mol;
- rotation plus translation of an isolated 11-atom cluster (pick 164)
  (`pe_invariant_under_rotation_and_translation`): ΔPE = −0.0415 kJ/mol.

Both exceed the 1e-9 relative tolerance, under every preset tried before
Phase B (`baseline`, `baseline-pre-wf3`, `legacy-40a8639`, …).

**Cause (task 5.9, design D16 confirmed): the 1-3 exclusion pass, G17.** The
box has 3 × 2 × 1 cells, so the cell list visits every pair and the pair set
is the same before and after the motion; only its order changes. Per-term PE
(charges or LJ ε zeroed in turn; Morse/BO, overcoordination, LEPS, angles and
the many-body terms together as "rest"):

| motion (`baseline`) | ΔPE total | Coulomb | LJ | rest |
|---|---|---|---|---|
| periodic translation | −0.15245 | −0.07171 | −0.08074 | 0 |
| cluster rotation | −0.04148 | −0.15637 | +0.11488 | 6.5e-12 |

Mechanism. Under `baseline` the 1-3 pass (`forces.rs`, pass 2) reads the
exclusion bitset it is writing, so 1-3 bits set for earlier atoms count as
1-2 neighbours of later ones, and exclusion cascades through intermolecular
contacts with BO_σ > BO_ON. On this scene some atoms end with 11 excluded
neighbours. The pass then keeps only the first 8 excluded neighbours of each
atom in pair-list order, and pair-list order follows cell traversal, which
changes when atoms cross cell boundaries. The excluded set therefore depends
on the position of the system in the box. In the translation case ten
intermolecular pairs between the H₂O₂ molecules {0–3}, {8–11} and {20–23}
become excluded (O1–H8, O1–O9, O2–H8, O2–O9, H3–H8, H3–O9, H8–H20, H8–O21,
O9–H20, O9–O21); their Coulomb and LJ terms drop out of the sum.

Under `g17-excl` (`excl_strict`: 1-3 bits from the 1-2 bits only, no cap)
the excluded set is a function of the bond graph alone. Both recorded cases
are then invariant (ΔPE −4.5e-12 and +5.6e-12 kJ/mol, relative ≤ 1.4e-15),
and the two properties pass with 512 cases each. A sweep of the 11
`rigid_motion` scenes × seeds 0–999 × 4 translations fails 11/44000 cases
under `baseline` (peroxide_decomp seeds 470 and 526, plus seed 0) and only
the seed-0 cases under `g17-excl`; seed 0 is a separate layout defect (G48).
No `g37-*` preset is needed.

Evidence: `wasm-kernel/tests/g37_exclusion_order.rs` (per-term check of the
recorded inputs under `baseline`, invariance under `g17-excl`).

**Status:** the cause is fixed by preset `g17-excl` (not folded into
`baseline`). Task 5.10 removed `#[ignore]` from both `rigid_motion.rs`
periodic-invariance tests; they now run under `g17-excl` (100 cases each,
tagged as realism-expansion Property 18, Req 23.8) and pass in
`cargo test --release --features cli`. Layout seeds are drawn from 1..1000
until G48 is fixed.
