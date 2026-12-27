# QAS Physics Roadmap — Next Physics Priorities

Split from [UPGRADE_TODO.md](../../UPGRADE_TODO.md) for length; content unchanged.

## Next Physics Priorities

### G2 — Bond_Reporter thresholds (done: baseline 0.55/0.25)

**Spec:** report a pair once BO > 0.55 (ON); keep it reported until
BO < 0.25 (OFF). Unreported pairs with 0.25 ≤ BO ≤ 0.55 are Transition_Pairs.
**Current:** the Bond_Reporter (`physics/report.rs`, task 10.1) replaced the
Schmitt trigger and its KE gate. `report_step` applies the hysteresis per
pair; the reporter writes only the bond list, bond events, and Transition_Pairs.
Thresholds are `KernelConfig.report_on/report_off` (`physics/config.rs`):
`baseline` 0.55/0.25, `legacy-40a8639` 0.40/0.10, preset `report-055-025`
0.55/0.25.

**Trial (task 10.5):** preset `report-055-025` gave the same T1–T11 metrics as
the 0.40/0.10 reporter (T5 still `oh=3 oo=3 hh=0`; no other failure), so
`baseline` now uses `report_on/off = 0.55/0.25`. `legacy-40a8639` keeps
0.40/0.10. Open issue: the reported bond list still feeds the dynamics in two
places, the hard-core backstop skip in `apply_boundary` and the live-bond loop
in `apply_plasma_break` (`physics/integrator.rs`), so the thresholds change
some spark trajectories (sweep `report-trial-*`: h2_f2 2/6 seeds, knallgas
1/6 seeds differ in state hash). This conflicts with Req 9.6. Tracked as G19.

### G15 — LJ force sign inverted

**Spec:** LJ core repels (`F = −dE/dr`, positive = repulsive)
**Current:** `forces.rs` LJ block (NOTE comment from task 11.1): `f_lj` is
`−dE/dr` but enters `f_pair = −f_morse + f_lj`, whose sign convention makes the
LJ repulsive core attract non-excluded pairs.

Kept for golden parity (`legacy-40a8639`). The PE term uses `−lj_w·lj_energy`
so energy matches the force actually applied. A fix must ship as a preset.

### G16 — Coulomb force/energy form differs from doc

**Spec:** `docs/physics-engine.md:161` documents `F = −K·q·q/(r²+400)`.
**Current:** `pair::coulomb_force` is `K·qi·qj/((r²+400)·r)`, which falls off as
1/r³ at long range (energy ~`K·q·q/(2r²)`), not Coulomb's 1/r².

Either the doc or the kernel must change; a kernel change needs a preset.

### G17 — Exclusion bitset over-spreads beyond 1-2/1-3

**Spec:** Design Property 17: exclude exactly the 1-2 and 1-3 pairs of the
reported bond list.
**Current:** Pass 2 of the bitset build in `forces.rs` (`for k in 0..MAX_ATOMS`)
reads the bitset while writing it, so exclusion spreads further depending on
atom order (hf_water seed 1: H–H pairs across two H-bonded waters lose Coulomb
and LJ). The bitset is also built from BO_σ > 0.15, not the reported bond list.

See ignored test `tests/coulomb_exclusion.rs::strict_1_2_and_1_3_exclusion`.

### G18 — Cell-list pair loss at ≥ 4 cells/axis with non-multiple box

**Current:** `CellList::rebuild_from` uses R_CUT-wide (800 pm) cells with a
narrower last cell, and `cell_pair_list` searches only ±1 neighbours. When a
box has ≥ 4 cells per axis and is not a multiple of R_CUT, pairs across the
periodic edge (cells n−2 and 0) can be within R_CUT and are missed.

No catalog scene is affected today (≤ 3 cells/axis). Volume rescale (task 15.5)
could trigger it. Fix: equal-width cells `w / floor(w / R_CUT)`.

### G37 — PE not invariant under rigid periodic translation / rotation

**Current:** on `peroxide_decomp` (seed 526) PE changes by −0.1525 kJ/mol
under a periodic translation and −0.0415 kJ/mol under a cluster rotation
under `baseline`. **Diagnosed (task 5.9):** the G17 1-3 exclusion pass keeps
the first 8 excluded neighbours in pair-list order after a read-while-write
cascade, so the excluded set follows cell traversal; only Coulomb and LJ
change. Invariant under `g17-excl`; no `g37-*` preset. Details:
`docs/physics-gaps-t24-fixes.md` G37.

**Known-failing (user decision, task 24.10):** `tests/rigid_motion.rs::
pe_invariant_under_periodic_translation` and
`pe_invariant_under_rotation_and_translation` carry
`#[ignore = "known failure G37: ..."]`. **Task 5.10 removes both ignores and
runs them under `g17-excl`** (seed 0 is a separate layout defect, G48).
`water_cluster_pe_invariant_under_quarter_turn` still runs.

### Kernel performance (task 24.6, bit-identical)

Speedups in `forces.rs`/`integrator.rs` that change no result bit: 480
state+stdout hashes (15 scenes × 28 presets plus spark/align variants,
`.check/perf246/hashes.sh`), the `validate.js` Matrix_Sweep rows for
`baseline` and `water-fix`, P3/P4 and `parity-presets.js` for all 28 presets
are identical before and after.

- Pass 2 of the exclusion build scanned the whole pair list for every slot
  (O(N·P)); it now walks a CSR adjacency in pair-list order, which selects the
  same ≤ 8 neighbours, G17 cascade included.
- Each pair's minimum-image geometry (dx, dy, dz, r², r) is computed once per
  `accumulate_forces` call, and the overcoordination pass reuses BO_σ from the
  pair loop when no Morse override changed r0.
- LEPS: the B–C bond test is a per-pair property, so only pairs passing it
  are visited; the free-atom test reads the pass-1 bond flags instead of
  scanning all slots. The latter is used only when the pair list provably
  contains every pair with BO_σ > BO_ON (`leps_free_from_pairs`, which
  accounts for G18's narrow last cell); otherwise the full scan runs.
- `cell_pair_list` skips repeat visits of the same neighbour cell (boxes with
  < 3 cells per axis); `apply_boundary` tests "bonded" with a bitset instead
  of scanning the bond list per pair.

| Measurement | Before | After |
|---|---|---|
| CLI `knallgas_3d 200 --bench` | 5.9 ms/frame | 2.1 ms/frame |
| CLI `knallgas_3d 200 --spark --bench` (T25) | 29.3 ms/frame | 2.4 ms/frame |
| CLI `water_liquid 200 --bench` | 108–111 ms/frame | 20.4 ms/frame |
| CLI `water_cluster 500 --bench` (T22) | 0.66 ms/frame | 0.34 ms/frame |
| Browser `knallgas_3d` (lab drawer) | 39.6 steps/s | 51.9 steps/s |
| Browser `knallgas_3d` + spark | 10.7 steps/s | 60.0 steps/s |
| Browser `water_liquid` | 5.0 steps/s | 15.5 steps/s |
| Browser `water_cluster` | 60.1 steps/s | 60.0 steps/s |

Browser: headless Chromium via Playwright on <http://localhost:6342/sandbox>,
kernel frames (`obs[0]`) counted over 6 s after a 3 s warm-up
(`.check/perf246/browser.mjs`). One kernel step per rAF caps it at 60 steps/s;
task 24.7 removes that coupling. `water_liquid` stays pair-loop bound
(384 atoms; LJ for every non-bonded pair within R_CUT).

### G19 — Reported bonds feed the dynamics (Req 9.6)

**Spec:** Req 9.6: reporter thresholds do not change forces or trajectories.
**Current:** `apply_boundary` skips the hard-core backstop for reported-bonded
pairs, and `apply_plasma_break` draws one RNG value per reported bond
(`physics/integrator.rs`). Report thresholds therefore change spark
trajectories (task 10.5 sweep). Same issue as the G2 trial note above.

### G20 — Spec wording: ideal-gas pressure DOF

**Spec:** Design Property 22 states the ideal-gas clause `P = N·R·T/V`.
**Current:** Temperature uses 3N−3 DOF, so the consistent ideal-gas pressure is
`(N−1)·R·T/V`. The spec wording should change; the kernel is consistent.

### G22–G32 — Why knallgas forms no H₂O (T24 diagnosis, task 24.2)

Full entries, evidence paths and commands: `docs/physics-gaps.md`, section
"T24 diagnosis (task 24.2)". No kernel change was made. Sweeps:
`.check/sweeps/diag-water-20261122T195107Z` (420 cells,
`scripts/diag/water-matrix.json`) and `.check/sweeps/diag-water-cbo-20261122T200940Z`
(132 cells, `scripts/diag/water-cbo-matrix.json`); isolated experiments:
`wasm-kernel/tests/diag_water.rs` (`#[ignore]`d, output in
`.check/sweeps/diag-water-exp-*-20261122T201500Z.txt`).

| Gap | Mechanism | Verdict | Fix for 24.4 / 24.3 | Priority |
|---|---|---|---|---|
| G22 | `morse_force` is −dV/dr at fixed BO_σ (no dBO_σ/dr): H–H work-integral well is +24.5 kJ/mol (unbound), O–H −79, O–O −214; free H never recombines, H + O climbs 13.9 kJ/mol | confirmed, primary | `conservative-bo` (exists; H–H −439, O–H −460) in combination | P0 |
| G23 | un-weighted Pauli e^{-2u} past the Gaussian BO: H–H barrier +19 kJ/mol at 143 pm, 7.7 kJ/mol energy step at 2.4·r0 | confirmed | new `morse-taper` on the conservative force | P0 |
| G24 | γ 0.3 quenches the photon and overdamps H diffusion; γ 0.05 quenches it under `conservative-bo`; γ 0.005 is not "too weak" (heat gone by frame ~400) | partial | scene γ = 0.02 for `knallgas_3d` | P1 |
| G25 | spark energy (2400 kJ/mol into 24 atoms) | ruled out | fewer photolysed O₂ in the 3D scene | P3 |
| G26 | overcoordination uses BO_σ only → O₃/O₄/O₆ chains even without a spark | confirmed (O sink) | new `valence-pi` | P2 |
| G27 | H₃O, H₃O₂ under `conservative-bo` (G7) | partial (sink) | `overcoord-inner` combined | P2 |
| G28 | angle terms only from scene seeding; seeded water without them stays H₂O | ruled out | dynamic angles (later) | P3 |
| G29 | Delta-LEPS: −1.2 kJ/mol for H + OH; breaks H₂ next to O | ruled out / partial | none for T24 | P3 |
| G30 | box / density / 800 pm depth | ruled out | `knallgas_3d`: 2400 pm cube, 13.9 atoms/nm³ | P1 |
| G31 | G15, G16, G17, G18, G19 | ruled out | — | P3 |
| G32 | table De values | ruled out | — | — |

Best result in the diagnosis: `conservative-bo`, bath 1000 K, γ 0.005,
H2O mean 3.17 (2–4) at 3010 frames and 3.5 (2–5) at 10010; no configuration
passes T24 (≥ 4 on every seed). `baseline` never exceeds H2O = 2.

**Recommendation.** 24.4 implements `morse-taper` on the conservative force
first and evaluates it with `conservative-bo`, then `overcoord-inner` and
`valence-pi` as add-ons; T3/T9 (the task 19 regressions of
`conservative-bo`) must be re-checked under each combination. 24.3 builds
`knallgas_3d` as 64 H₂ + 32 O₂ in a 2400 pm cube with γ = 0.02, bath 298 K.

### T24 second fix round (task 24.5): `water-fix-2`, `water-fix-2-t3`

Full write-up: `docs/physics-gaps.md`, section "T24 second fix round
(task 24.5)", G33 and G34. Two new conservative many-body terms in
`physics/manybody.rs`, both off by default:

- `oo-blend` (`oo_single`): each O–O pair blends between the table O=O and an
  O–O single bond (213 kJ/mol), weighted by the free valence of both O atoms.
  H₂O₂, HO₂ and O₃ get the single bond. The H₂O₂ trap is gone
  (H + H₂O₂ → H₂O + OH is −307 kJ/mol), and O chains are uphill without
  `valence-pi`, so T11 passes.
- `hoh-bonus` (`hoh_bonus`): a B·B-gated H–O–H valence-angle bonus
  (61 kJ/mol). OH + H₂ → H₂O + H goes from +27 to −88 kJ/mol, with a 25.7
  kJ/mol barrier. Runtime-formed water also gets an angle term (G28).

| Preset | knallgas H₂O seeds +0..+5 (298 K) | knallgas_3d (6 seeds) | Failing gates | T15 drift |
|---|---|---|---|---|
| `water-fix` (24.4) | 3,5,3,0,4,6 | 12.2 | T3, T11 | 2.1e-5 |
| `water-fix-2` | **5,6,5,4,4,5** (T24 knallgas ✓) | 14.5 | T3 | 1.6e-5 |
| `water-fix-2-t3` | 2,3,6,5,5,3 | 9.2 | none | 1.3e-5 |

P4 holds for both new presets (`parity-presets.js`: 15/15 scenes). No
threshold changed, and `baseline`, `legacy-40a8639` and the golden test are
unchanged. Margin is thin: on seeds +6..+11 `water-fix-2` gives 4,4,4,7,0,2.
**Open blocker: T3 (G33).** With a realistic O–H well, the only "break" T3
could see between 1500 and 3500 K was an intramolecular H–H 1-3 contact. The
weak H overcoordination that permits it also forms the H₃/H₄/H₃O₂ sinks that
cost T24.

**T3 redefinition (2026-11-23, approved, see "Approved Threshold Updates").**
T3 now counts only `H-O` BROKEN events, 2000 frames per temperature (3000
would move `baseline`'s onset to 1000 K: its first O–H break there is at
frame 2999). Range 1500–3500 K unchanged. Re-run gates:

| Preset | Gates | T3 onset | T24 `knallgas` 298 K (seeds +0..+5) | T24 `knallgas_3d` |
|---|---|---|---|---|
| `baseline` | 15/15 | 1500 K | 0,0,0,0,0,0 ✗ | 0 ×6 ✗ |
| `water-fix-2` | 14/15 (T3 ✗) | none | **5,6,5,4,4,5 ✓** | 16,16,14,8,14,19 ✗ |
| `water-fix-2-t3` | 15/15 | 3500 K | 2,3,6,5,5,3 ✗ | 10,8,10,9,11,7 ✗ |

The 24.5 goal (all gates and T24 on `knallgas` at 298 K) is **not** met.
`water-fix-2` has no O–H break at any T3 temperature, also over 20000 frames
(30 ps): with the 459 kJ/mol well, thermal O–H dissociation below 3500 K is
not observable on an MD time scale. `water-fix-2-t3` passes T3 only through
a 10-frame intermolecular H···O contact (`BROKEN(15,34)` at 3500 K, frame
1465). A T3 measure that a realistic well can pass needs a further
maintainer decision before 24.8 can fold a realistic-well preset.
`knallgas_3d` needs 32: at a 298 K bath the chain step OH + H₂ has a
realistic barrier and is too slow for the 4.5 ps window.

**T3 energy gate and T26 (2026-11-23, approved, see "Approved Threshold
Updates").** T3 is now "O–H bond energetics": `qas_sim --pair-profile H,O
--config <preset>` prints the two-atom H–O curve (r, PE, F, U_eff = −∫F dr
from 790 pm; same construction as `tests/diag_water.rs` `pair_profiles`).
D_e = −min U_eff and r_e = argmin must not be correction candidates against
`bond.H-O.D` (487.09 ± 1 kJ/mol, D_e_mean) and `h2o.r_oh` (95.78 ± 0.05 pm):
D_e 461.74–512.44 kJ/mol, r_e 90.94–100.62 pm. The onset check is Target
T26 (former T3 runs, 2000 frames = 3 ps per temperature, `H-O` breaks only).
T26 range from a one-oscillator Arrhenius estimate n(T) = N·τ·ν·exp(−D_e/RT)
with N = 30 O–H bonds, τ = 3 ps, ν = c·3832 cm⁻¹ = 1.149·10¹⁴ s⁻¹,
D_e = 487.09 kJ/mol: n = 0.05 at 4786 K, n = 1 at 6338 K, n = 20 at 9376 K;
n(3500 K) = 5.6·10⁻⁴. So a realistic well shows no O–H break in 500–3500 K,
and a break below 4786 K means the well is too shallow or the break is an
artifact. (`--bath` ≥ 4000 K is not usable: every bond is reported BROKEN
and FORMED again in frame 1, a Bond_Reporter flicker, not dissociation.)

| Preset | Gates | T3 D_e / r_e (PE well) | T26 | T24 `knallgas` 298 K (+0..+5) | T24 `knallgas_3d` |
|---|---|---|---|---|---|
| `baseline` | 14/15 (T3 ✗) | **78.71** kJ/mol / 96.0 pm (459.00) | ✗ 1500 K (n = 1.1·10⁻¹³) | 0,0,0,0,0,0 ✗ | 0 ×6 ✗ |
| `water-fix-2` | 14/15 (T3 ✗) | **458.64** kJ/mol / 96.0 pm (459.00) | ✓ none | **5,6,5,4,4,5 ✓** | 16,16,14,8,14,19 ✗ |
| `water-fix-2-t3` | 14/15 (T3 ✗) | **458.64** kJ/mol / 96.0 pm (459.00) | ✗ 3500 K (n = 5.6·10⁻⁴) | 2,3,6,5,5,3 ✗ | 10,8,10,9,11,7 ✗ |

All other gates (T1, T2, T4–T11, T6, P1–P4) pass for all three; T5 now passes
on `baseline` too (`oh=4 oo=1`). Findings:

- `baseline` (and `legacy-40a8639`, same profile) reports a 459 kJ/mol PE
  well but its forces integrate to a 78.7 kJ/mol well: the dynamics feel a
  well about 6× too shallow (PE and force are inconsistent, G15). That is
  why it dissociates at 1500 K. Not changed here; relevant to 24.8.
- `water-fix-2`'s well is 458.6 kJ/mol, 3.1 kJ/mol below the band. The
  kernel H–O De of 459 equals the mean **D₀** per bond (TAE₀/2 = 917.816/2 =
  458.9 kJ/mol), not the mean **D_e** (D₀ + ZPE/2 = 487.09). A classical
  well is a D_e, so T3 compares with D_e_mean; a preset with H–O De ≈ 487
  (e.g. a `pair_overrides` entry) would be the realistic fix. Comparing to
  D₀ instead would be a further definition change for the maintainer.
- `fold.js` treats a reference failure with no `KNOWN_FAILURES` rule as
  ignored, so with T3 failing on `baseline` a candidate's T3 result does not
  block a fold. Resolved in 24.8 without a new rule: the Fidelity_Report
  verdict (`fidelityTests.testRecords`) requires the candidate to pass every
  Baseline_Test whatever the baseline did, so `water-fix-2` (T3 ✗) is
  keep-baseline and `water-fix-3` (T3 ✓, baseline ✗) is accepted. After the
  fold `baseline` passes T3, so T3 is an ordinary gate again and needs no
  `KNOWN_FAILURES` entry.

### `water-fix-3`: H–O well at D_e (task 24.5)

**Folded into `baseline` in task 24.8** (see "What NOT to change" for the
reports); `baseline` now equals `water-fix-3` except its name.

`water-fix-3` = `water-fix-2` + `pair_overrides` H–O De 487.09 kJ/mol
(`bond.H-O.D`, D_e_mean) and α 2.2520/Å + H–O–H bonus (E_s 39.2, k₂ 6.0,
θ₀ 104.5°) (`wasm-kernel/src/physics/config.rs`, `WF3_PAIRS`, `WF3_HOH`).

- α: ω = α·√(2De/μ). Keeping α = 2.203 at De 487.09 gives ω = 3749 cm⁻¹;
  2.2520 puts it on the reference 3832 (`bond.H-O.omega`), as for the
  `bt-*` presets. (The old 459/2.203 row gives 3639.)
- E_s: the deeper well alone (E_s 61) lost T24 (3,5,4,6,3,4; H₃O 0.7/seed)
  because the first bond HO–H became 487 + 61 = 548 kJ/mol. E_s = D_e(HO–H)
  − 487.09 = 39.2, with D_e(HO–H) = D₀ 492 + ZPE(H₂O) 56.4 − ZPE(OH) 22.1 =
  526.3. k₂ = 6 gives a bonus bend constant 2·E_s·k₂·sin²θ₀ = 441
  kJ/mol/rad² (water f_α ≈ 0.70 aJ/rad² = 420).

| Preset | Gates | T3 D_e / r_e | T26 | T24 `knallgas` (+0..+5) | +6..+11 | `knallgas_3d` (need 32) | OH + H₂ barrier / ΔE |
|---|---|---|---|---|---|---|---|
| `water-fix-2` | 14/15 (T3 ✗) | 458.64 / 96.0 | ✓ none | 5,6,5,4,4,5 ✓ | 4,4,4,7,0,2 | 16,16,14,8,14,19 | 25.7 / −86.1 kJ/mol |
| **`water-fix-3`** | **15/15** | **486.73** / 96.0 | ✓ none | **5,5,4,6,5,5 ✓** | 5,2,6,4,0,4 | 15,15,13,17,14,16 | 30.0 / −92.3 kJ/mol |

`water-fix-3` meets the 24.5 goal (every gate and T24 on `knallgas` at
298 K). Same targets fail as `water-fix-2` (T12, T18, T21, T24 on
`knallgas_3d`, BOND_AUDIT H–H.De); T15 drift 0, T23 θ 105.96° (106.74° for
`water-fix-2`). H + H₂O₂ is downhill and now forms H₂O (2 in the
`elementary_steps` trace; `water-fix-2` 0). Caveats: the OH + H₂ barrier is
30.0 kJ/mol, 8 above the real ~22; the margin over seeds +6..+11 is as thin
as `water-fix-2`'s (seed +10 gives 0); `knallgas_3d` stays at about half
of the 32 needed. The iteration log is in `docs/physics-gaps.md`
("`water-fix-3`").

### G3 — Morse force split (closed, task 13.10)

`pair::morse_split` now carries the split; the sum is exact by algebra, so no
preset was needed. Original note:

**Spec:** Pauli repulsion always active, covalent attraction BO-weighted
**Current:** Single Morse term `eu*(eu-bo)` — mathematically equivalent but
doesn't cleanly separate the two contributions.

```rust
let f_pauli    =  2.0 * al_pm * de * morse_scale * eu * eu;
let f_covalent = -2.0 * al_pm * de * morse_scale * bo * eu;
```

### G4 — LJ smooth BO weighting (closed, task 13.10: folded into `baseline`)

**Spec:** `F_LJ = (1 - BO_ij) × F_LJ(r)` continuously
**Current:** Hard cutoff `if bo >= BO_ON { lj_w = 0 }` — discontinuous at latch

Remove the `bo >= BO_ON` hard cutoff. Use `lj_w = (1.0 - bo).max(0.0)` directly.

**Trial (task 13.1):** preset `lj-smooth` (`pair::lj_weight`, clamp(1 − BO, 0, 1),
0 for excluded pairs) gave the same T1–T11 metrics and the same state hashes
as `baseline`. The step and smooth weights differ only for non-excluded pairs
with total BO ≥ BO_ON, and the exclusion bitset already covers every pair with
BO_σ > BO_ON. No such pair occurred in the catalog scenes (500 frames, plus
spark runs). The change becomes visible only once exclusion follows the
reported bond list (G17).

**Fold (task 13.10):** the fold Matrix_Sweep (`node scripts/validate/fold.js
--presets lj-smooth,overcoord-inner,backstop-r0half --compare-single`, 68
cells, reference `baseline` in the same sweep) gave:

| Preset | Regressions vs `baseline` | Folded |
|---|---|---|
| `lj-smooth` | none (T5 unchanged, oh=3 oo=3 hh=0) | yes |
| `overcoord-inner` | T9 HF=1; T5 worse, oh=0 oo=5 | no |
| `backstop-r0half` | T10 σ=26.6° (limit 25°) | no |

Matrix rows and single runs agreed for every preset and test. `baseline` now
has `lj_smooth: true`; `legacy-40a8639` is unchanged.

### G7 — dbo_dr for all r (open: preset `overcoord-inner` not folded, T9 and T5 regress)

**Current:** `dbo_dr = 0` for `r ≤ r0` — overcoordination has no restoring force
when atoms are compressed inside equilibrium distance.

```rust
let dbo_dr = -2.0 * ABO * (r - r0) / (r0 * r0) * bo;  // correct for all r
```

### G11 — Coulomb exclusion O(N³) → O(1) (closed, task 13.10)

Already done in code: the Coulomb block calls `excl_test(&excl, i, j)`.
Original note:

**Current:** For each pair (i,j), scans all bonds to check 1-2 exclusion.
**Fix:** Use the existing 1-2/1-3 exclusion bitset. Replace the `is_12` bond
scan with `excl_test(&excl, i, j)`.

---
