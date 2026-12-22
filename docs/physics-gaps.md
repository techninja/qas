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

## Realism-expansion gaps

Findings G36 and G38–G50 continue in [physics-gaps-realism.md](physics-gaps-realism.md).
