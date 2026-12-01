# QAS Physics Gap Analysis — vs physics-engine.md spec and LAMMPS ReaxFF

Generated from systematic comparison of docs/physics-engine.md, LAMMPS source,
and current wasm-kernel implementation. Ordered by impact on simulation correctness.

---

## CRITICAL — Wrong physics producing incorrect results

### G1. LJ mixing rule: Lorentz-Berthelot used, UFF geometric specified

**Doc spec:** `x_ij = sqrt(x1_i * x1_j)`, `eps_ij = sqrt(D1_i * D1_j)` (UFF geometric)
**Implemented:** `sig_ij = (sig_i + sig_j) / 2`, `eps_ij = sqrt(eps_i * eps_j)` (Lorentz-Berthelot)

Worse: the `sigma` and `epsilon` fields in `elements.js` are NOT the UFF `uffX1`/`uffD1`
values — they're ad-hoc approximations. O-H sigma: LB=136pm vs UFF_geom=296pm (2.2×
difference). This means the O-H vdW repulsion wall is at the wrong distance.

**Impact:** Non-bonded repulsion between water molecules is too strong (sigma too small
→ wall too close → over-repulsion at short range). Directly affects water cluster
stability, knallgas O-H approach geometry, and all inter-molecular distances.

**Fix:** Replace `epsilon`/`sigma` fields with `uffX1`/`uffD1` in `elements.js`.
Update `wasmBridge.js` to send `uffX1`/`uffD1`. Update `forces.rs` to use geometric
mixing: `sig_ij = sqrt(sig_i * sig_j)`, `eps_ij = sqrt(eps_i * eps_j)`.

**Status: OPEN, verdict keep-baseline (task 19).** Preset `uff-geometric`
(UFF set + geometric mixing + `backstop-r0half`) scored 0.8634 vs 0.2299 for
`baseline` (no Realism_Gain) and fails T1, T3, T4, T5, T10. Report:
[fidelity/uff-geometric-20261122.md](fidelity/uff-geometric-20261122.md).
Likely interaction with G15: the larger UFF sigma moves the LJ core outward,
and with the LJ sign inverted that core attracts, which fits the longer O-H
(125 pm), the collapsed O-O RDF peak (122 pm) and the early T3/T4 breaks.
Re-run this candidate after G15 is fixed. Still NOT a priority until then.
**Re-run on G15 (task 5.27, Req 23.9): keep-baseline, G1 stays OPEN.**
Preset `uff-geometric-g15` (UFF set + geometric mixing + 0.5·r0 backstop on
`g15-lj`, built on `baseline-pre-b`), item `g1`: Fidelity_Score 0.2384 →
0.2322 but no Realism_Gain (self-diffusion error +32.3 pp, g_OO peak +8.9 pp;
Ar₂ well depth −31.6 pp and r_e −13.3 pp improve), and it fails T3, T5, T9.
With the LJ sign fixed the O–H geometry is normal (r_OH error −0.24 pp), so
the earlier 125 pm O–H came from the G15 interaction. Report:
[fidelity/g1-uff-geometric-g15-20261127.md](fidelity/g1-uff-geometric-g15-20261127.md).

---

### G2. Bond_Reporter thresholds

**Status: CLOSED (tasks 10.1, 10.5).** The Bond_Reporter in
`physics/report.rs` replaced the Schmitt trigger and its KE gate. It reports
a pair once `BO > report_on` and keeps it until `BO < report_off`; unreported
pairs with `report_off ≤ BO ≤ report_on` are Transition_Pairs (rendered by
G9, clustered by G10). `baseline` uses 0.55/0.25 per spec since task 10.5
(same T1–T11 metrics as 0.40/0.10); `legacy-40a8639` keeps 0.40/0.10.
Open coupling: the reported bond list still feeds `apply_boundary` and
`apply_plasma_break`, so thresholds change some spark trajectories (G19).

**Doc spec:** report ON at `BO > 0.55`, OFF at `BO < 0.25`.
**Before:** a Schmitt trigger with `BO_ON = 0.15`, `BO_OFF = 0.005` and a KE
gate (`rel_ke <= de * 0.15`). Bonds latched at r ≈ 1.9×r₀ (O-H: 182 pm) and
persisted to r ≈ 2.35×r₀, which gave premature bonds and ghost bonds.

---

### G3. Morse force split not implemented — Pauli repulsion always active

**Status: CLOSED (task 13.10).** `pair::morse_split` returns the Pauli and
BO-weighted covalent terms; their sum equals the combined Morse force by
algebra (Req 10.2), so `baseline` and `legacy-40a8639` are unchanged. The
noble-gas Pauli wall ships as preset `noble-wall` (D3a). Tests:
`pair.rs::morse_split_sums_to_combined`, `tests/pair_morse_split.rs`.
**D3a `noble-wall`: keep-baseline (task 19).** Realism_Gain (score 0.5176 →
0.5127) but required T14 fails (nn 470.52 → 470.79 pm, Ar cluster no longer
contracts). Default keeps zero Morse for noble-gas pairs; preset stays
selectable. Report: [fidelity/noble-wall-20261122.md](fidelity/noble-wall-20261122.md).
**D3 `conservative-bo`: keep-baseline (task 19).** Adds the missing
`dBO_σ/dr` Morse term. Realism_Gain (T15 drift 8.39e-3 → 1.79e-4) but fails T3
(`first_break=none`; no threshold update can fix a missing onset) and T9
(`HF=0 FF=4`; suggested Threshold_Update not approved). `baseline` keeps the
Current_Pair_Force; preset stays selectable. Report:
[fidelity/conservative-bo-20261122.md](fidelity/conservative-bo-20261122.md).

**Doc spec:** Morse force split into Pauli repulsion (always) + covalent attraction
(scaled by BO_ij). Noble gases get repulsion but no attraction.
**Implemented:** Single Morse term with `bo.max(0.0)` — noble gases get zero Morse
(correct) but the split form is not used. The `f_morse` term uses `eu - bo` which
is the full Morse, not the split form.

**Impact:** At short range (r < r₀), the Morse inner wall is correct. But at
intermediate range (r₀ < r < 2.4×r₀), the force profile differs from the split
form — the covalent attraction is not properly weighted by BO_ij for partially-
formed bonds. This affects the transition state geometry in LEPS reactions.

**Fix:** Implement split Morse per spec:

```rust
let f_pauli    =  2.0 * al_pm * de * eu * eu;          // always repulsive
let f_covalent = -2.0 * al_pm * de * bo * eu;          // BO-weighted attraction
let f_morse    = (f_pauli + f_covalent).clamp(-F_MAX, F_MAX);
```

---

### G4. LJ `lj_w` cutoff at `BO_ON` instead of smooth BO weighting

**Status: CLOSED (task 13.10).** Folded into `baseline` (`lj_smooth: true`):
the fold Matrix_Sweep (`node scripts/validate/fold.js --presets
lj-smooth,overcoord-inner,backstop-r0half`) gave `lj-smooth` the same T1–T11
results as `baseline` (T5 is the accepted known failure, oh=3 oo=3 hh=0).
`legacy-40a8639` keeps the step weight. Test: `tests/pair_lj.rs`.

**Doc spec:** `F_LJ = (1 - BO_ij) × F_LJ_UFF(r)` — smooth transition
**Implemented:** `lj_w = if excluded || bo >= BO_ON { 0.0 } else { 1.0 - bo }`

The hard cutoff at `BO_ON=0.15` means LJ switches off abruptly when a bond latches,
injecting a discontinuous force. With the correct `BO_ON=0.55` this becomes even
more abrupt. Should be `lj_w = 1.0 - bo` continuously (already the formula, just
the cutoff is wrong).

**Fix:** Remove the `bo >= BO_ON` hard cutoff. Use `lj_w = (1.0 - bo).max(0.0)`
directly — the BO already goes to zero smoothly at 2.4×r₀.

---

## HIGH — Missing features causing known test failures

### G5. No π bond order component (σ-only BO)

**Doc spec / LAMMPS:** BO = σ + π + π² (three components)
**Implemented:** BO = σ only (Gaussian decay)

O=O double bond has BO≈1.0 in our model vs BO≈2.0 in LAMMPS. O is already "at
valency" from O=O alone, so overcoordination fires when O radical approaches H₂.
Primary reason knallgas stays at PARTIAL.

**Fix (E1b):** Add π BO component for O-O, C-O, C-C, N-N, N-O pairs. Deferred
until G1–G4 are fixed (those may resolve T5 without needing π BO).

---

### G6. 3D projection: z-trap removed but no replacement

**Status: CLOSED (task 15).** Plane_Alignment in `physics/align.rs` applies
the PCA plane torque below, scaled by η = 1 − 2λ_min/(λ₁ + λ₂), to bonded
clusters of 3+ atoms. Toggle in the sandbox `physics-controls` molecule
(`setAlign`, `src/sim/wasmBridgeControls.js`) and CLI `--align`; off by
default. Tests: `tests/align_geometry.rs` (bond lengths/angles change
< 1e-6), `tests/align_normal.rs`, `tests/align_tetra.rs` (CH₄ torque < 1% of
H₂O).

**Doc spec:** PCA plane torque — keeps molecules face-on to camera without
constraining 3D geometry. Per-atom z-restraint with critical damping.
**Implemented:** z-trap removed (correct), `k_iso` added (isotropic confinement).
PCA torque NOT implemented.

Without any z-alignment, molecules tumble freely in 3D. The renderer projects
x,y only — a water molecule edge-on to the camera appears as a line. For the
classroom demo use case this is a significant UX regression.

**Fix:** Implement PCA plane torque per spec. For each bonded cluster: compute
mass-weighted covariance, find smallest eigenvector (normal to molecular plane),
apply torque `τ = k_align × η × (n × ẑ)` where η=planarity factor. This is
purely a rendering aid — zero effect on bond lengths or angles.

---

### G7. Overcoordination: Padé approximant vs LAMMPS bond-weighted sum

**Status: OPEN.** Preset `overcoord-inner` exists (task 13.3) but was not
folded into `baseline` (task 13.10): T9 regresses (HF=1 < 2) and T5 gets worse
(oh=0 oo=5 vs oh=3 oo=3).

**Doc spec:** Padé `k_over × Δ² / (1 + c_sat × Δ)` — documented as intentional
simplification of LAMMPS `sum_ovun1` formulation.
**Implemented:** Padé — matches spec.

However the `dbo_dr` gradient is only computed for `r > r₀` (zero for `r ≤ r₀`).
LAMMPS computes the full gradient everywhere. This means overcoordination has no
restoring force when atoms are compressed inside r₀ — the penalty fires but can't
push atoms apart.

**Fix:** Compute `dbo_dr` for all r:

```rust
let s = (r - r0) / r0;
let dbo_dr = -2.0 * ABO * s / r0 * bo;  // correct for all r (negative for r<r0)
```

---

### G8. Hard-core backstop threshold too tight

**Status: OPEN.** Preset `backstop-r0half` exists (task 13.5) but was not
folded into `baseline` (task 13.10): T10 regresses (CH₄ angle σ=26.6° ≥ 25°).

**Doc spec:** `r_min = 0.65 × ½(σ_i + σ_j)` — fires well inside LJ minimum
**Implemented:** `r_min = (sig_i + sig_j) × 0.325` — same formula, correct.

But with G1 fixed (sigma → uffX1), the backstop threshold will change significantly.
O-H backstop: current `r_min = (120+152)×0.325 = 88pm`. With UFF: `r_min =
(288.6+304.0)×0.325 = 192pm`. This is now LARGER than the O-H bond length (96pm)
— the backstop would fire on bonded O-H pairs and break them.

**Fix:** After fixing G1, backstop threshold needs to be `r_min = 0.5 × r0_ij`
(half the bond equilibrium length) rather than a fraction of sigma. This keeps it
inside the Morse inner wall for all bonded pairs.

---

## MEDIUM — Spec features not yet implemented

### G9. Transition zone not rendered

**Status: CLOSED (task 21.11).** `src/sim/rendererTransition.js`
(`transitionOpacity`, `drawTransitions`, called from `renderer.js`) draws
each Transition_Pair from the kernel as a dashed line with opacity
(BO − OFF)/(ON − OFF), clamped to [0, 1]. Test:
`src/sim/rendererTransition.test.js`.

**Doc spec:** transition-zone BO → dashed nascent/breaking bond, opacity from BO
**Before:** Bonds were either solid (latched) or invisible. No dashed transition.

---

### G10. EHT cluster includes reacting molecules during exchange

**Doc spec:** During bond exchange (BO in transition zone), include both molecules
in the same EHT cluster so they share a Hamiltonian.
**Before:** EHT only ran on latched bond clusters.

**Status: CLOSED (task 21.13).** `ehtClusters(reported, transitions)` in
`src/sim/ehtSolver.js` builds clusters from reported bonds plus
Transition_Pair edges (`transitionEdges`), and `physics.js` passes the
kernel's transition frame. Tests: `src/sim/ehtSolver.clusters.test.js`,
`src/sim/ehtLowdin.test.js`.

---

### G11. Coulomb: 1-2 exclusion uses O(N²) bond scan per pair

**Status: CLOSED (task 13.10).** The Coulomb block in `forces.rs` already uses
the O(1) `excl_test` bitset lookup; there is no bond scan. Covered by
`tests/coulomb_exclusion.rs` (Req 10.9). Exclusion over-spread is tracked
separately as G17.

**Implemented:** For each pair (i,j), scans all bonds to check if they're 1-2
bonded. This is O(N_bonds) per pair = O(N² × N_bonds) total.
**Fix:** Use the existing 1-2/1-3 exclusion bitset (already built for LJ) for
Coulomb too. The bitset check is O(1).

---

## LOW — Documentation gaps / minor issues

### G12. `BO_OFF = 0.005` prevents thermal dissociation (T3 onset too low)

**Status: superseded by G2.** `BO_OFF` is gone; `baseline` reports with
OFF = 0.25, and T3 still gives `first_break=1500K` under `baseline`. The
original note below predates the Bond_Reporter.

The very low OFF threshold means bonds persist until r ≈ 2.35×r₀. At 1500K,
thermal fluctuations stretch O-H to ~1.8×r₀ (BO≈0.05) — bond stays latched.
With correct `BO_OFF = 0.25`, dissociation onset would shift to higher temperature.
This is the root cause of T3 passing at 1500K instead of 2000K.

---

### G13. `z_spread_pm` field removed from catalog but still in physics-engine.md

The `z_spread_pm` physics parameter was used to jitter atom z-coordinates at spawn.
Now that `packMixture` handles 3D placement, this field is obsolete. Remove from doc.

---

### G14. `depth_pm` in `apply_boundary` uses centered z-wrap

Z is wrapped as `((z + d/2) mod d) - d/2` — centered on z=0. But x,y wrap as
`x mod w` — not centered. This asymmetry means atoms spawned at z=0 (center) are
fine, but atoms at z=±d/2 (boundary) get wrapped to the opposite face correctly.
Consistent but worth documenting.

---

## Kernel defects found during tasks 10–11

Details and fix notes are in `UPGRADE_TODO.md` (G15–G20). Fixes that change
forces ship as presets (`legacy-40a8639` stays frozen). The Phase B fold
(task 5.27, 2026-11-27) decided G15–G19 and G37 on `--phase B`
Fidelity_Reports of item `polarity` against the then-current `baseline` (now
`baseline-pre-b`, Fidelity_Score 0.2043); dispositions and timings are in
`UPGRADE_TODO.md` ("Phase B presets (task 5.27): dispositions"). `coul-dsf`
was folded into `baseline`, which brings the G16 and G17 fixes (and so G37)
into `baseline`; G16, G17 and G37 are closed. The G15, G18 and G19 fixes
were not folded: each exists only as its preset, so the defect is still
present in `baseline` and the gap stays open there (task 5.28 corrected the
5.27 headings, which had marked them CLOSED).

### G15. LJ force sign inverted — OPEN in `baseline`: fixed in preset `g15-lj`, not folded (T5 fails under it, task 5.27)

`f_lj` in `forces.rs` is −dE/dr but is added to `f_pair` with a sign that makes
the LJ repulsive core attract non-excluded pairs. Kept for golden parity.
**Fixed under preset `g15-lj`** (task 5.1, `lj_sign_fix`). Fold decision:
**keep-baseline**. Realism_Gain (0.2043 → 0.2001: g_OO −1.8 pp, D −2.1 pp)
but T5 fails (`oh=10 oo=3 hh=3` against `oo<=2`, no approved
Threshold_Update). `baseline` keeps the inverted sign; `g15-lj` stays
selectable. Report: [fidelity/polarity-g15-lj-20261127.md](fidelity/polarity-g15-lj-20261127.md).
G1 was re-run on top of it (`uff-geometric-g15`, G1 above). Task 5.28
re-ran T37 and T38 under the folded `baseline` and `polar-1`: the results
are identical to checkpoint 4, as expected while G15 stays in `baseline`.

---

### G16. Coulomb force/energy form differs from doc — CLOSED (tasks 5.27, 5.28): `coul-dsf` folded into `baseline`, DSF form documented

The kernel force is K·qi·qj/((r²+400)·r), falling off as 1/r³ (energy
~K·q·q/(2r²)). `physics-engine.md` documents F = −K·q·q/(r²+400).

**Candidate presets `coul-dsf` and `dsf-long`** (task 5.11,
`wasm-kernel/src/physics/elec.rs`): the damped shifted force (Fennell &
Gezelter 2006, α = 0.0025 pm⁻¹) on the scene's fixed charges with the strict
1-2/1-3 exclusion of `g17-excl`. `coul-dsf` uses R_c = 800 pm on the pair list;
`dsf-long` uses R_c = L_min/2 with an all-pairs minimum-image loop for
N ≤ 128 (`set_config` rejects it above that; the kernel then falls back to
R_c = 800 pm on the pair list). Both pass the 15 gates. Ewald (`coul-ewald`) is task 5.12.
**Folded (task 5.27):** `coul-dsf` is accepted (Fidelity_Score 0.2043 →
0.1931, Baseline_Tests 11/11, T48 1.40×) and is now `baseline`; the softened
term stays in `baseline-pre-b` and `legacy-40a8639`. `coul-ewald` is also
accepted (0.1907) but cannot be `baseline` (it rejects `water_vapor` at load,
kmax 61 > 32). The fixed partial charges and the DSF α = 0.0025 pm⁻¹ are
unchanged by the fold; the α sweep and the charge models are in
[physics-electrostatics.md](physics-electrostatics.md).
**Coulomb form in use (task 5.28):** `baseline` computes
E = K·qᵢqⱼ·v(r) with the DSF kernel v(r) = erfc(αr)/r − erfc(αR_c)/R_c +
(erfc(αR_c)/R_c² + 2α/√π·e^(−α²R_c²)/R_c)(r − R_c) for r < R_c, 0 beyond,
α = 0.0025 pm⁻¹, R_c = 800 pm, on the fixed scene charges with the strict
1-2/1-3 exclusion. `physics-engine.md` ("Electrostatics") now documents this
form and links the electrostatics reference; the doc/code mismatch of this
gap is gone. The softened 1/r³ term remains only in `baseline-pre-b` and
`legacy-40a8639`. The task 5.28 re-run of the Phase A tests deferred on G16
(T30, T31, T32, T18) is in `UPGRADE_TODO.md` ("Phase A checkpoint: approved
deferrals") and [physics-electrostatics-fold.md](physics-electrostatics-fold.md):
none passes yet (G46), but T31's Na⁺ hydration number is now in band on
every seed (r_NaO 277–284 pm, still about 35 pm too far), T32 passes on 4 of
6 seeds, and T30 and T18 are almost unchanged.

---

### G17. Exclusion bitset over-spreads beyond 1-2/1-3 — CLOSED (task 5.27): strict exclusion folded into `baseline` with `coul-dsf`

Pass 2 of the bitset build reads the bitset while writing it, so exclusion
spreads by atom order (hf_water seed 1: H–H across two H-bonded waters). The
bitset uses BO_σ > 0.15, not the reported bond list (design Property 17).
The pass also keeps only the first 8 excluded neighbours per atom in
pair-list order, so the excluded set depends on cell traversal; this is the
cause of G37 (task 5.9, [physics-gaps-t24-fixes.md](physics-gaps-t24-fixes.md)).
Both `tests/rigid_motion.rs` properties (G37) run without `#[ignore]` under
`g17-excl` since task 5.10 and pass (Req 23.8, Property 18).
**Fixed under preset `g17-excl`** (task 5.3, `excl_strict`: 1-3 bits read
from a separate 1-2 bitset, no cap).
`tests/coulomb_exclusion.rs::strict_1_2_and_1_3_exclusion` runs without
`#[ignore]` under `g17-excl` and passes (Req 23.4). Fold decision for
`g17-excl` alone: **keep-baseline**, no Realism_Gain (Fidelity_Score 0.2043 →
0.2043, every metric unchanged; Baseline_Tests 11/11). `excl_strict` is part
of `coul-dsf`, which was folded, so **`baseline` uses the strict exclusion
since task 5.27** (`baseline-pre-b` keeps the old pass). Report:
[fidelity/polarity-g17-excl-20261127.md](fidelity/polarity-g17-excl-20261127.md).

---

### G18. Cell-list pair loss at ≥ 4 cells/axis — OPEN in `baseline`: fixed in preset `g18-cells`, not folded (no Realism_Gain, T5 fails under it, task 5.27)

R_CUT-wide cells with a narrower last cell plus a ±1 neighbour search miss
pairs across the periodic edge (cells n−2 and 0) when the box is not a
multiple of 800 pm. No catalog scene is affected today; volume rescale could be.
**Fixed under preset `g18-cells`** (task 5.5, uniform cells). Fold decision:
**keep-baseline**. No Realism_Gain (0.2043 → 0.2043) and T5 fails
(`knallgas`, `oh` / `oo` counts). No catalog scene loses pairs (above), so
the difference comes from the changed pair-loop order: the force sums round
differently and the chaotic `knallgas` trajectory diverges. `g18-cells` stays selectable. Report:
[fidelity/polarity-g18-cells-20261127.md](fidelity/polarity-g18-cells-20261127.md).

---

### G19. Reported bonds feed the dynamics (Req 9.6) — OPEN in `baseline`: fixed in preset `g19-bo-dyn`, not folded (no Realism_Gain, task 5.27)

`apply_boundary` (backstop skip for reported bonds) and `apply_plasma_break`
(one RNG draw per reported bond) read the reported bond list, so reporter
thresholds change spark trajectories. See G2.
**Fixed under preset `g19-bo-dyn`** (task 5.7, `bo_dynamics`). Fold decision:
**keep-baseline**, no Realism_Gain (0.2043 → 0.2043, every metric unchanged;
Baseline_Tests 11/11): no Realism_Metric scene uses a spark or plasma break,
so the fix is metric-neutral. `baseline` still reads the reported bonds
there; `g19-bo-dyn` stays selectable. Report:
[fidelity/polarity-g19-bo-dyn-20261127.md](fidelity/polarity-g19-bo-dyn-20261127.md).

---

### G20. Spec wording: ideal-gas pressure DOF

Design Property 22 says P = N·R·T/V, but with 3N−3 DOF temperature the
consistent form is (N−1)·R·T/V.

---

## Continued: T24 water formation

The T24 sections moved to separate files for the docs length rule (content unchanged):

- [physics-gaps-t24.md](physics-gaps-t24.md): Water does not form (T24, task 24); T24 diagnosis (task 24.2): G22–G32; Summary — Priority Fix Order; T24 fix presets (task 24.4)
- [physics-gaps-t24-fixes.md](physics-gaps-t24-fixes.md): T24 second fix round (task 24.5); Fold of `water-fix-3` into `baseline` (task 24.8)
---
### G38. Path_Profile barriers sit on PE steps; the LEPS free-atom gate is off at every transition state — OPEN
Found by `--path-profile` (task 1.17) and the O Sato sweep (task 3.3,
`scripts/diag/sato-sweep.js`, `.check/sweeps/sato-o-*.tsv`).
- **PE steps and force/PE mismatch.** The kernel PE has steps up to
  ~23 kJ/mol where a pair crosses BO_σ = BO_ON (1-2 exclusion and the LEPS
  free-atom test switch there), and the kernel force is not −∇PE at the
  steps: H₃ with r_AB = 80 pm, PE rises 12.2 kJ/mol from r_BC = 128 to
  129 pm while the force on C points outward. `path.rs` relaxes on the
  finite-difference gradient for this reason. A barrier read from such a
  surface can be off by a step height.
- **LEPS never acts at the barrier.** The 3D-LEPS term runs only for an
  attacker A with no partner above BO_ON, and only for A within 1.8·r0
  (2.5·r0 for H–H, F–F) of the middle atom B. At each transition state A is
  bonded, so the term is off and the barrier comes from Morse plus
  overcoordination alone. Under `baseline`: `oh_h2` 28.00 (ref 20.50 ±1.87),
  `h_h2` 17.19 (ref 40.17 ±2.09), `o_h2` 44.16 (ref 53.85 ±3.65) kJ/mol.
  - O Sato (`KernelConfig.sato_o`): every profile row of `oh_h2` and `o_h2`
    is bit-identical for k_s0 ∈ [0, 0.5], k_ang ∈ {0.08, 0.25, 1}, cos θ_s ∈
    {−1, −0.2505}. On collinear paths O is never the middle atom B with a
    free A in range (O of OH is bonded; the leaving H is > 1.8·r0(O–H) from O).
  - H Sato (literal in `config::sato`): setting k_s0 = 0 changes `h_h2` rows
    only for r_AB 120–186 pm (pre-barrier) and `oh_h2` rows at ξ 26–30 pm;
    the barrier maxima are unchanged.
- **Consequence.** No Sato parameter can tune these barriers; a barrier
  preset needs the gate changed (e.g. weight the LEPS correction by a smooth
  function of A's free valence instead of the binary free-atom test, which
  also removes the step at BO_ON).
- **Spin–orbit shift on a stepped path (task 3.22).** Under `so-quench` the
  `o_h2` barrier rises by 0.72 kJ/mol over `barrier_nr_kj`, not by
  ε_O = 0.93: the full maximum is at ξ = −54 pm (r_OH 148 pm, S = 0), the
  non-relativistic maximum at ξ = −52 pm, where the relaxation jumps to
  r_OH 121 pm and the OH state is partly on (S_OH 0.43, E_SO −0.36 kJ/mol).
  The cl_h2 and oh_h2 shifts equal ε exactly. Details in
  [physics-spin-orbit.md](physics-spin-orbit.md).
- **Task 5.30 `leps-smooth` (keep-baseline, still OPEN).** Smooth two-arm
  LEPS on the tapered Morse, gated by smooth free-valence functions (on at
  the TS), smooth 1-2/1-3 exclusion of LJ and Coulomb: the force is −∇PE on
  every `oh_h2`/`h_h2` row and the H₃ step above is gone. At the best scale
  λ = 0.05: `oh_h2` 34.11, `h_h2` 27.43, `o_h2` 52.82 kJ/mol. The term is
  ≥ 0, so oh_h2 (T27) moves away from 20.5; the knallgas, H₂ + F₂ and
  H₂ + Cl₂ chemistry stops (T5, T9, T29 fail), because it rests on the old
  3D-LEPS block (removing only that block from `baseline` gives the same
  result). Details: [physics-leps-smooth.md](physics-leps-smooth.md).
- **Task 5.35 `leps-cons` (keep-baseline, still OPEN).** Diagnosis
  (`LepsBlock::Diag`, `qas_sim --leps-block`): the old block's force is the
  force of −V_LEPS − V_M(B–C), not of its energy V_LEPS − V_M. Its
  non-gradient part drives T5, T9 and T29 (the B–C part, an inverted B–C
  Morse while a free atom is within 1.8–2.5·r0, carries all three alone);
  the energy term with its PE step does nothing (`grad` = `off`: T5 0/6,
  T9 0/6, T29 HCl 2–6), and the Path_Profile barriers are the same with or
  without the block. `leps-cons` replaces the block by a conservative
  entrance channel K·W·B_AB·B_BC (force −∇E, no PE step) with K fitted per
  triple: oh_h2 20.45, h_h2 39.96, cl_h2 32.95, h_cl2 7.09 kJ/mol (all on
  their references; o_h2 44.16 unchanged). Fidelity_Score 0.3726 → 0.0625
  with Realism_Gain, but T5 (`oh=2`), T9 (`HF=0`) and T29 (HCl 8–21, 0/6)
  fail: the scene tests measure the block's energy input, which no
  conservative surface gives. Details: [physics-leps-cons.md](physics-leps-cons.md).
---
### G36 diagnosis (task 3.15): `overcoord_linear` removes the hydrogen bond
G36 itself is in [physics-gaps-t24-fixes.md](physics-gaps-t24-fixes.md). Sweep
`scripts/diag/g36-matrix.json` → `.check/sweeps/diag-g36-20261124T033000Z.{csv,jsonl}`
(`water_liquid`, 298 K, seeds 8 and 9, 2000 frames, `traj:50`), summary
`node scripts/diag/g36-analyze.js <jsonl> 1000` → `….summary.tsv` (frames
1000–2000, 42 snapshots per preset; `….summary-1500.tsv` for 1500–2000).
Presets `diag-g36-*` (`config.rs`, diagnostic only) are `baseline` with one
`water-fix-3` component off. Water-dimer O···O scan (rigid monomers, linear
H-bond, scene charges): `wasm-kernel/tests/diag_g36.rs` →
`.check/sweeps/diag-g36-dimer-20261124T033000Z.tsv`; bare `--pair-profile`
H,O and O,O per preset in `.check/g36/pair/`. `g15-lj` and `coul-dsf` do not
exist yet (Phase B, tasks 4.x), so those rows are deferred.

| preset | g_OO peak (5 pm) | dimer U_eff at O···O 280 pm | H···O median | H with H···O < 250 pm |
|---|---|---|---|---|
| `baseline` | 297.5 (1500–2000: 297.5) | +23.5 kJ/mol, no well | 241 pm | 62.5 % |
| `baseline-pre-wf3` | 317.5 (292.5) | +10.9, no well | 244 | 59 % |
| `diag-g36-no-taper` | 302.5 (292.5) | +32.1, no well | 248 | 54 % |
| `diag-g36-no-cons` | 307.5 (297.5) | +37.5, no well | 246 | 56 % |
| **`diag-g36-no-oclin`** | **262.5 (262.5)** | **−4.9, well −9.1 at 262.5** | **212** | **88 %** |
| `diag-g36-no-ooblend` | 297.5 (292.5) | +23.5 | 241 | 63 % |
| `diag-g36-no-hoh` | 307.5 (282.5) | +25.4 | 242 | 62.5 % |
| `diag-g36-no-hode` | 302.5 (297.5) | +23.6 | 241 | 62.5 % |
| `morse-taper` (pre-wf3 + taper) | 292.5 (287.5) | −2.9, well −4.1 at 269.5 | 219 | 82 % |
| `overcoord-linear` (pre-wf3 + oc-lin) | 307.5 (307.5) | — | 246 | 57 % |

Reference: g_OO 280 pm (Skinner 2013); water dimer D_e ≈ 21 kJ/mol at
R_OO ≈ 291 pm (CCSD(T) literature value, not in the Reference_Dataset).

- **Cause.** `overcoord_linear` (G27). The H-bond H···O contact is a partial
  Morse bond (BO_σ ≈ 0.07 at 180 pm), so it adds Δ ≈ 0.07 to the donor H and
  the acceptor O, both already saturated. k·Δ²/(Δ + δ) with δ = 0.05 costs
  ≈ 8× the ReaxFF k·Δ²/(1 + c·Δ) (same k) there, which is the intent of G27 (stop H₃ and
  H₃O sinks) but also cancels every intermolecular H···O attraction. With it
  the dimer is repulsive down to 230 pm and the liquid has no H-bonded first
  shell; switching off the taper, the O–O blend, the H–O–H bonus or the H–O
  D_e leaves the peak at 297–307 pm.
- **Measurement noise in G36.** g_OO has a broad first peak (g 1.6–2.0 over
  270–320 pm) under every preset except `diag-g36-no-oclin` and `morse-taper`.
  The `g1` numbers (272.5 vs 317.5 pm) come from two final snapshots; over 42
  snapshots `baseline-pre-wf3` peaks at 317.5 or 292.5 pm depending on the
  window, so it had no H-bonded shell at 272 pm either.
- **No single removal hits 272–280 pm.** Without `overcoord_linear` the peak
  goes to 262.5 pm (−6 %), because the taper's H···O pair attraction
  (−9.8 kJ/mol at 180 pm, bare pair) is then opposed only by the quadratic
  overcoordination term. A fix is a gate on the overcoordination sum for
  intermolecular contacts (G39), not a parameter of the existing terms.

### G39. Intermolecular H···O contacts feed the overcoordination sum — PARTIAL (task 5.31 fold; T41 passes, T39 still fails on D)

**Task 5.31 (B-HB), folded into `baseline` 2026-11-28.** Preset
`hb-intermol` (`KernelConfig.hb_intermol`, `forces.rs`, `pair::hb_damp`): in
Δ = ΣBO − valence, an H–O pair whose atoms are in different BO_Graph
fragments (union-find over the BO_σ > BO_ON edges of the same force call)
and each have a 1-2 bond counts g(B) = w(x)·B instead of B, with
x = (B − lo)/(BO_ON − lo), w the C² smootherstep and lo = −0.05
(`HB_INTERMOL_LO`). g = B with g′ = 1 at B = BO_ON, where the pair joins the
BO_Graph and counts in full; dg/dB is in the gradient. A lone H or O atom
keeps the full G27 term, so H + H₂O → H₃O stays blocked. This was chosen
over an explicit H-bond term because the diagnosis showed the attraction is
already there (Morse tail + Coulomb) and only the overcoordination penalty
cancels it; an explicit term would have to be deeper than the 23.5 kJ/mol
penalty to give any well. The damping is the mechanism ReaxFF uses (its
bond-order corrections remove partial bonds to saturated atoms), restricted to
intermolecular pairs.

- Dimer (`tests/diag_g36.rs`, rigid linear scan; `water_dimer` `--relax`):
  `baseline-pre-hb` 13.52 kJ/mol at 305.5 pm (rigid), 17.49 at 263.1 pm
  (relaxed); `hb-intermol` 18.74 at 287.5 (rigid), **21.35 at 273.7 pm**
  (relaxed, T44 D_e in band 20.88 ± 1.21). Reference D_e 20.88 kJ/mol
  (`water_dimer.D_e`), R_OO 291.2 ± 0.5 pm (new entry `water_dimer.R_OO`,
  Klopper et al. 2000). The relaxed dimer is bent 26° off linear (no angular
  term favours the linear O–H···O), so R_OO stays 6 % short (out of band,
  reported, not gating).
- Liquid (`hb` Fidelity_Report, [hb-20261128](fidelity/hb-20261128.md),
  seeds 8..13): g_OO peak 279.3–282.9 pm (in band on 6/6, was 3/6 out);
  T41 largest cluster 0.947–0.965 (6/6 pass, was 0.74–0.83), 2.47–2.54
  H-bonds/molecule (T45 2.51–2.55 vs 3.61, was 1.83–1.94 under T41's
  count); D 1.03–1.45e-9 m²/s (T39 fails 6/6 on D, 45–63 % of 2.30e-9);
  T67 g_OO height 3.90–4.16 vs 2.57 (over-structured). The liquid is
  over-bound and too slow, so G39 stays open for the remaining D and
  structure-height misses.
- `knallgas` H₃O + H₃O₂ (`single.rs` test, 12 seeds, 11 snapshots each at
  frames 2510–3010; a molecule that lives through the window counts 11):
  `baseline-pre-hb` 29, `hb-intermol` 34, `diag-g36-no-oclin` 152, so the
  G27 sink does not return (one more persistent H₃O over 12 seeds). T24 `knallgas` H₂O 8,4,6,3,3,3 (was 3,7,5,4,5,6;
  3/6 seeds below 4), `knallgas_3d_ign` 38,28,30,27,35,20 (2/6, was 1/6).
- Task 5.37 `hb-scoped` (`KernelConfig.hb_scoped`): the 5.31 change that
  kept the overcoordination force of every pair with B + B_π < 1e-4 also
  changed 12 `baseline` cells of scenes with no H–O pair
  (`.check/t531/hb-fold-cells.txt`). The preset keeps that force only for
  the damped H–O pairs (force-only skip for the rest, as before 5.31).
  `hb` report [hb-20261129](fidelity/hb-20261129.md): keep-baseline
  (0.0488 → 0.0501); dimer D_e 21.35 kJ/mol and R_OO 273.74 pm, T41 6/6,
  T39, T45, T67 0/6 as under `baseline`. G39 stays partial.

Found by task 3.15 (G36 diagnosis above). The kernel has no separate
hydrogen-bond term: the H···O attraction of a hydrogen bond is the tail of the
H–O Morse bond order, and the same BO_σ enters Δ = ΣBO − valence of the
saturated donor H and acceptor O. Under `baseline` the linear H-bonded water
dimer has no well (U_eff +23.5 kJ/mol at O···O 280 pm, +2.5 at 300 pm);
reference D_e ≈ 21 kJ/mol at 291 pm. The fixed-charge Coulomb (G16) adds
too little to change this. Candidate (Phase B): exclude or damp BO_σ of pairs
in different BO_Graph fragments in the overcoordination sum, or add an
explicit H-bond term, with T24 re-checked since G27 exists to stop H₃O.
T39/T41 under `baseline` (task 3.16, `.check/t316/t39-41.json`, seeds 8..13,
frames 1000–6000): g_OO peak 290.9–305.2 pm (T39 fails on 5/6 seeds),
1.04–1.21 Luzar–Chandler H-bonds per molecule against ≈ 3.6, and the
largest H-bonded cluster holds 0.11–0.17 of the molecules (T41 needs > 0.9,
fails on 6/6). T40 (`water_vapor`, 400 K) passes with no cluster of ≥ 3,
which is expected while the H-bond has no well.

### G40. `water_liquid` pressure is thousands of bar at 997 kg/m³ — OPEN
Found by task 3.15. `p_mean_bar` of the diag-g36 sweep (virial, all 2000
frames, seeds 8/9): `baseline` 6809/7063 bar, `baseline-pre-wf3` 7214/7254,
`diag-g36-no-oclin` 2644/2882, `morse-taper` 3774/3954; liquid water is ≈ 1 bar.
The atomic ideal-gas part alone is ≈ 4130 bar, so the force field lacks the
cohesion (H-bond, G39; Coulomb, G16; LJ, G15) that cancels it. T39 (density)
and any NPT scene inherit this. T39 (task 3.16, `.check/t316/t39-41.json`):
block-averaged P over frames 1000–6000 is 7696–7847 bar on seeds 8..13
(SE 78–125 bar), so T39's density passes only because NVT fixes it at the
scene's 1000.9 kg/m³; it is not the model's 1-bar density. Task 5.28
(folded `baseline` with DSF Coulomb, `.check/t528/baseline.out`): 2318–2702
bar on seeds 8..13; `polar-1` 5068–5519 bar. Task 5.31 (`hb-intermol`,
folded; [hb-20261128](fidelity/hb-20261128.md)): 348–659 bar (SE 137–226);
`hb-intermol-lj` (also the G15 LJ sign fix, not folded;
[hb-hb-intermol-lj-20261128](fidelity/hb-hb-intermol-lj-20261128.md)):
−495…+211 bar. Still open: the folded `baseline` is a few hundred bar
above 1 bar, and the LJ sign (G15) closes most of the rest.

### G41. O₂ and N₂ aggregate into O₄–O₁₆ and N₄/N₆ clusters at 298 K — OPEN (N₂ part fixed, task 5.32)
**Task 5.32 (`val-pi`, folded into `baseline`,
[val-20261129](fidelity/val-20261129.md), [physics-val-pi.md](physics-val-pi.md)):**
Δ now counts BO_π, for O–O weighted by the O–O blend's double-bond
fraction (plain `valence_pi` would break H₂O₂, T11). N₂ no longer
aggregates: `n2_h2` formed N–N 0,0,0,0,0,1 and N4 1 on one seed (was
4–20 and N4 1–5). O₂ still does: `ozone` O4 2–11 per seed, O5–O17 present;
the O–O single-bond well (r0 121 pm, B ≈ 0.5 at 175 pm) binds an O₂···O₂
contact by ≈ 35–45 kJ/mol and the π penalty only moves the contact
outwards. T28 unchanged (CO₂ 0, H₂O 0–1). Still OPEN for O₂.

Found by tasks 3.12 (T34) and 3.13 (T36). Under `baseline` the O₂ of
`ozone` form even O₄–O₁₆ chains and clusters with or without photolysis
(inter-O₂ O–O ≈ 170–181 pm next to 117–126 pm O=O; O4 5–9, O6 2–5 per seed),
and the N₂ of `n2_h2` form N₄/N₆ (formed N–N 4–18 per seed, N4 1–5). T28
(`methane_burn_3d`) and the ThermalPulse candidates of `knallgas_3d_ign` lose
O₂ to O₄–O₈ the same way. The valence count uses the σ bond order only
(`baseline` has no `valence_pi`), so an O=O or N–N at its seeded length looks
under-coordinated (N₂ at 145 pm has π order 0.16, each N two bonds short of
3) and accepts a second partner. G26 closed this for `knallgas` with the O–O
blend; the gas-phase scenes still show it. Evidence: T34/T36 rows in
`UPGRADE_TODO.md` (no saved output; reproduce with
`node scripts/validate.js T34 T36`). Proposed fix: count BO_π in
the over/under-coordination sum (a `valence_pi` preset on today's `baseline`,
re-checked against T5, T11, T24), or a lone-pair/π-saturation term as in
ReaxFF. Priority: High (it removes reactant in every O₂ scene).

### G42. O₃ forms as an equilateral ring, never the bent molecule — OPEN (partly fixed, task 5.32)
**Task 5.32 (`val-pi`, folded):** angle terms are generated for formed
fragments (sp² O_2 120° at a centre with π order, sp³ 104.5° otherwise). T34
still fails on 6/6: open O₃ on seeds +0, +1, +5 (θ 128.5°, 114.9°, 119.5°)
but rings remain on +2, +3 (60°, 72.5°) and seed +4 has no O₃; r_OO
148.5–155.2 pm against 127.17 ± 6.97 on every seed (pooled 151.5 pm, θ
98.0°; `baseline-pre-val` 153.8 pm, 60°). The open O₃ is long because the
O–O blend gives its centre a free valence equal to the σ order of the other
bond, so both bonds lengthen to keep some double-bond weight. Next: an O–O
energy for bond order 1.5, or a free valence that counts the partner's π.

Found by task 3.12 (T34). Every O₃ in `ozone` (1–5 per seed) has three O–O
bonds of 153–155 pm and O–O–O angles of 60.0°; the reference is the open
form, 127.17 pm and 116.8°. With σ-only valence each O can hold two
single-length O–O bonds, and nothing penalises the 60° angle because angle
terms exist only for seeded molecules (G28). Evidence: T34 row. Proposed
fix: the G41 π-valence term (an O=O–O open form needs bond order 1.5 per
bond), plus generated angle terms for formed fragments. Priority: Medium.

### G43. No N≡N triple bond — CLOSED (task 5.32)
**Closed by `val-pi` (folded into `baseline`):** `parse_smiles` reads `#`
(an `N#N` component is seeded with the N≡N row at 109.768 pm), and the N–N
pair energy is the table single bond plus F·(V_T − V_S), V_T the N≡N Morse
(D_e 955.33 kJ/mol = ATcT D_0 941.224 + ω_e/2, r_e 109.768 pm, α 2.6898/Å),
F the product of the N free valences, so an N₂ formed in a run gets the
triple well too. T36 passes 6/6; the `n2_h2` N₂ sits at 109.89 pm (was 145.0,
`n2.r_nn` error 32.1 → 0.11 %). Original finding:

Found by task 3.13 (T36). `parse_smiles` has no `#`, and the pair-table N–N
row is the 163 kJ/mol hydrazine single bond at r0 145 pm. `n2_h2` seeds N₂ as
a single N–N with a per-scene `bond_de` of 941.2 kJ/mol (D₀ from ATcT) at
145 pm; real N≡N is 109.8 pm. T36 passes, but any N₂ formed in a simulation
(no seed) gets the 163 kJ/mol well. Evidence: T36 row, `scenes.rs` `n2_h2`
comment. Proposed fix: `#` in `parse_smiles` and a bond-order-dependent N–N
well (σ + π + π) or a triple-bond pair row. Priority: Medium (blocks
nitrogen chemistry, Haber-type scenes).

### G44. H₂O₂ decomposition chain stops at OH — OPEN
Found by task 3.11 (T33; no saved output, reproduce with
`node scripts/validate.js T33`). In `peroxide_hot_3d` at 2300 K the O–O break rate
passes (k/k_ref 0.74–1.71 on every seed), but 13–20 HO and 1–2 HO₂ are left
after 9 ps and O₂ is 0 on seeds +0, +3, +4. OH + H₂O₂ → H₂O + HO₂ and
HO₂ + OH → H₂O + O₂ are too slow, likely from the same barrier problems as
G38 (no LEPS at the transition state). The rate check itself rests on the
Troe k∞ form extrapolated to 2300 K, beyond its 500–1500 K range (design D5).
Evidence: T33 row. Proposed fix:
Path_Profile reactions for these two steps (new `path/reactions.rs` entries
with HTBH-style references), then the G38 barrier preset. Priority: Medium.
Task 5.30: profiles `oh_h2o2`, `ho2_oh` added (references: IUPAC E_a, ATcT
ΔH₀). `baseline`: OH + H₂O₂ barrier 47.75 kJ/mol against E_a 1.33 ± 0.83
(ΔE −38.2 vs ΔH₀ −131.7); HO₂ + OH barrierless (−4.87 vs E_a −2.08, ΔE
−323.1 vs −291.3). `leps-smooth` raises OH + H₂O₂ to 55.28 and T33 O₂ drops
to 0/6; still OPEN ([physics-leps-smooth.md](physics-leps-smooth.md)).

### G45. H–N–H angle target is the tetrahedral default 109.5° — CLOSED (task 5.32)
**Closed by `val-pi` (folded into `baseline`):** a per-element θ₀ table
(`KernelConfig.theta0`, N 106.7° = UFF N_3, Rappé et al. 1992) replaces the
109.5° default for seeded and generated N terms. T35 passes 6/6 with θ_HNH
108.47–109.01° (was 110.66–111.36°; pooled error 4.11 → 1.92 %), 2.3–2.8°
inside the band edge. The remaining ≈ 2° above θ₀ is the same offset the
109.5° target showed. Original finding:

Found by task 3.13 (T35). `uff_angle` has its own θ₀ only for O (104.5°);
every other centre, N included, gets 109.5°. NH₃ in `ammonia_gas` settles at
110.7–111.3° against 106.67 ± 5.43°, inside the band but 0.8–1.5° from its
upper edge. Evidence: T35 row. Proposed fix: per-element θ₀ (N 106.7°) in
the angle table, judged by a Fidelity_Report. Priority: Low.

### G46. Ions bond through neutral covalent Morse rows — OPEN
Found by tasks 3.8–3.10 (T30, T31, T32). Charges do not change which pairs
bond: the Morse rows are the gas-phase covalent ones, and the 1/r³ Coulomb
(G16) is too short-ranged to compete. Symptoms: OH⁻ + OH⁻ → H₂O₂ in
`neutralization_3d` (seeds +2, +3) and only 0–2 of 4 OH⁻ protonated; the
`nacl_dissolve_3d` sheet contracts into bonded Na–Cl clusters at 230–260 pm
and no water O comes within 273 pm of Na⁺ (ref 243 pm); in `caf2_precipitate`
Ca–F sits at 128–155 pm on the placeholder row (310 kJ/mol, r0 135, α 1.8;
CaF₂ is 236 pm), F⁻ bond to each other (F–F, F₂ products) and to water H
(HF), and the ion scenes also show like-charge Na₂ and Cl₂ fragments, since
the neutral Na–Na and Cl–Cl Morse wells outweigh the 1/r³ repulsion. Evidence: T30–T32 rows,
`.check/re39/t31.json`, `.check/t310/t32.out`. Proposed fix: Phase B
Electrostatics_Solver and Charge_Model (tasks 5.x), plus ionic pair rows
(Ca–F, Na–O) from reference data. Priority: High (all aqueous-ion tests).

### G47. CH₄ does not ignite at 1500–3000 K — OPEN, not diagnosed
Found by task 3.6 (T28). `methane_burn_3d` (24 CH₄ + 48 O₂, ThermalPulse
3000 K for 2000 frames, then 1500 K, 20000 frames) converts no CH₄ on 4 of 6
seeds and 1–2 on seeds +4, +5 (to CH₃O₂, CH₂O₂); CO₂ and H₂O are 0 on all 6. Candidates: the C–H + O₂ abstraction
barrier (no Path_Profile reaction yet), O₂ lost to O₄/O₆ (G41), and the bath
coupling (t_mean ≈ 1660 K). Evidence: `.check/t36/t28-baseline.json`.
Proposed next step: a `ch4_o2`/`ch4_oh` Path_Profile and a run with G41
fixed. Priority: Medium.
---
### G48. Layout seed 0 stacks every molecule on one point — OPEN
Found by task 5.9 (G37 sweep). `layout.rs` draws positions from
`xorshift`, whose state 0 is a fixed point, and every seeded layout starts
from `rng = seed`, so `pack_fill` with seed 0 puts every molecule
at the same corner with the same rotation: on `water_sphere`,
`water_cluster` and `peroxide_decomp` seed 0 has atom pairs at r = 0. PE is
then not a smooth function of position (the r² ≥ 1 pm² clamp and the
zero-length angle vectors), and a rigid translation changes it by up to
7.5·10³ kJ/mol under every preset, `g17-excl` included. The `rigid_motion`
properties drew seeds from 0..1000, so they could hit it; since task 5.10
they draw from 1..1000 until this is fixed. Evidence: the sweep
in the G37 entry ([physics-gaps-t24-fixes.md](physics-gaps-t24-fixes.md)).
Proposed fix: derive the layout state from the seed with a non-zero mix
(e.g. SplitMix64), or reject seed 0 at load; either changes seed-0 layouts
only (no start-hash manifest cell uses seed 0; catalog seeds are ≥ 1).
Priority: Low.

### G49. H₂ + X₂ react without radicals at 1500 K (four-centre H₂O₂ and 2 HCl) — OPEN
Found by task 5.40 ([test-redefinition.md](test-redefinition.md)). With
no ignition at a 1500 K bath, every preset turns reactant molecules into
products that real gas forms only through atoms, so the gating
no-ignition blocks of the proposed T24 (`knallgas_3d_ign`) and T29 fail
everywhere; the reported `knallgas` block of T24 shows the same. Per seed +0..+5 (no
spark, `bath=1500`):
`knallgas` 60 ps: H₂O₂ 1–2 on 5/6 seeds under `leps-cons`, 2/6 under
`baseline` and `baseline+leps-block=off`, HO₂/H₂O on 4/6 under
`baseline-pre-b`; `knallgas_3d_ign` 60 ps: reactants lost on 6/6 seeds
under every preset (H₂O₂ 1–8, HO₂, HO₄, O₄; H₂O 0–7, and 51 and 47 on
single `baseline` and `baseline-pre-b` seeds);
`h2_cl2` 30 ps: HCl in pairs with equal H₂ and Cl₂ loss, 2–18 under
`leps-cons`, 2–8 under `baseline+leps-block=off`, 46–50 under `baseline`
(the old block adds most of it). At a weak bath the same happens at
298 K: `h2_f2` with γ 0.005 and no spark forms HF on 3–5 of 6 seeds under
every preset in 18 ps, and the heat of reaction takes the scene to
350–2500 K. Evidence: `.check/t540/p-k60.tsv`, `p-k3d.tsv`, `p-cl2.tsv`,
`p-f2g0.tsv`. The real thermal channels are radical
initiations far too slow for these windows: H₂ + O₂ → H + HO₂ needs
ΔrH ≈ 230 kJ/mol (≤ 2·10⁻⁴ initiations over the six `knallgas` seeds and
≤ 2·10⁻³ over six `knallgas_3d_ign` seeds, `.check/t540/thermal.out`),
Cl₂ + M → 2 Cl + M has k = 3.85·10⁻¹¹ exp(−196 kJ/RT) cm³ s⁻¹ (Baulch et
al. 1981; ≈ 5·10⁻⁴ over six `h2_cl2` seeds), and the molecular
"bimolecular" H₂ + X₂ path is not the mechanism (Sullivan, J. Chem. Phys.
46, 73 (1967), for H₂ + I₂). Cause not diagnosed: the kernel has no spin
or orbital-symmetry term, so a concerted four-centre exchange (and O₂
addition to H₂) is limited only by the bond-order surface; G41 (O₂ free
valence) is a likely part for oxygen. Proposed next step: `h2_o2` and
`h2_cl2` four-centre Path_Profiles (barrier of the concerted exchange, to
compare with a sourced ab initio barrier), then a preset that raises it.
Priority: High (it fails every proposed task 5.40 no-ignition check).

### G50. `leps-cons` has bound X–H–H complexes after the F + H₂ and Cl + H₂ barriers — OPEN
Found by task 5.40 ([test-redefinition.md](test-redefinition.md)). The
collinear Path_Profiles under `leps-cons` drop after the barrier into a
well below the HX + H products (`.check/t540/wells.mjs` → `wells.out`):

| Profile | Preset | Barrier | Reaction | Well below HX + H | at r_XH, r_HH |
|---|---|---|---|---|---|
| f_h2 | `leps-cons` | 5.91 | −133.0 | **−15.9** kJ/mol | 97, 89 pm |
| f_h2 | `baseline`, `baseline-pre-b` | 19.50 | −133.0 | −0.7 | 92, 154 pm |
| cl_h2 | `leps-cons` | 32.95 | +4.0 | **−45.6** kJ/mol | 145, 87 pm |
| cl_h2 | `baseline`, `baseline-pre-b` | 81.12 | +4.0 | −0.8 | 127, 155 pm |

h_f2, h_cl2, oh_h2 and h_h2 have no well deeper than 0.2 kJ/mol under any
of the three presets. The real F–H–H and Cl–H–H surfaces fall
monotonically from the saddle to HX + H, with only van der Waals wells of
about 1 kJ/mol. This looks like the "Eyring lake" of a LEPS surface whose
Sato parameters are fitted to the barrier height alone, a basin next to
the col. In the dynamics the complexes hold the atoms:
`h2_f2` at 298 K after the 420 kJ/mol photon ends with H₂F on 6 of 6
seeds (2–3 each; bonds F–H–H and H–F–H) and only 3 HF over six seeds
against 34–39 under `baseline` and `baseline-pre-b` (`.check/t540/p-f2c.tsv`,
`prop-t5t9-leps-cons.out`). `h2_cl2` at 1500 K forms H₂Cl and HCl₂, and
photolysis adds about as much HCl as no photolysis (82 against 62 over six
seeds), so the Cl chain does not run (`p-cl2.tsv`). Both proposed task
5.40 definitions fail under `leps-cons` for this reason (T9 HF 3 < 8,
T29 HCl 82 < 155). Proposed fix: fit the F–H–H and Cl–H–H Sato parameters
(or the `--leps-cons` table) to the barrier and to the absence of a well
along the exit channel, checked by the same profile scan, or add a
reference exit-channel energy at the saddle-adjacent geometry. Priority:
High (blocks the conservative fold, task 5.36, on T9 and T29).
