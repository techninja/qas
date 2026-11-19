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

---

### G2. Schmitt trigger thresholds wrong vs doc spec

**Doc spec:** latch ON at `BO > 0.55`, latch OFF at `BO < 0.25`, transition zone 0.15–0.55
**Implemented:** `BO_ON = 0.15`, `BO_OFF = 0.005`

The ON threshold of 0.15 is far too low — bonds latch at r ≈ 1.9×r₀ (O-H: 182pm),
well before the Morse well minimum. This causes premature bond formation and the
O-O re-bonding seen in T5/T9. The OFF threshold of 0.005 means bonds persist until
r ≈ 2.35×r₀ — nearly at the cutoff, causing ghost bonds.

**Impact:** Spurious bond formation (F-F re-bonding in T9, O-O in T5), ghost bonds
persisting too long after dissociation, incorrect reaction kinetics.

**Fix:** `BO_ON = 0.55`, `BO_OFF = 0.25` per spec. The KE gate in `schmitt_sync`
(`rel_ke <= de * 0.15`) compensates for the lower threshold currently — with the
correct threshold the KE gate may need retuning.

---

### G3. Morse force split not implemented — Pauli repulsion always active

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

### G9. Schmitt trigger transition zone not rendered

**Doc spec:** `0.15 < BO < 0.55` → dashed nascent/breaking bond, opacity from BO
**Implemented:** Bonds are either solid (latched) or invisible. No dashed transition.

**Fix:** In `renderer.js`, for pairs with `0.25 < BO < 0.55` (after fixing G2),
draw dashed line with `opacity = (BO - 0.25) / 0.30`.

---

### G10. EHT cluster includes reacting molecules during exchange

**Doc spec:** During bond exchange (BO in transition zone), include both molecules
in the same EHT cluster so they share a Hamiltonian.
**Implemented:** EHT only runs on latched bond clusters.

**Fix:** In `ehtSolver.js`, extend cluster BFS to include atoms with nascent bonds
(BO > 0.15 but not yet latched).

---

### G11. Coulomb: 1-2 exclusion uses O(N²) bond scan per pair

**Implemented:** For each pair (i,j), scans all bonds to check if they're 1-2
bonded. This is O(N_bonds) per pair = O(N² × N_bonds) total.
**Fix:** Use the existing 1-2/1-3 exclusion bitset (already built for LJ) for
Coulomb too. The bitset check is O(1).

---

## LOW — Documentation gaps / minor issues

### G12. `BO_OFF = 0.005` prevents thermal dissociation (T3 onset too low)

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

## Summary — Priority Fix Order

| # | Gap | Impact | Effort | Blocks |
|---|---|---|---|---|
| G1 | LJ mixing: wrong sigma/epsilon values | High | Medium | T6, T9, all vdW |
| G2 | Schmitt thresholds: 0.15/0.005 vs 0.55/0.25 | High | Low | T5, T9 |
| G3 | Morse split not implemented | Medium | Low | LEPS accuracy |
| G4 | LJ hard cutoff at BO_ON | Medium | Low | Bond formation |
| G7 | dbo_dr zero for r≤r₀ | Medium | Low | Overcoord penalty |
| G8 | Backstop threshold breaks after G1 fix | High | Low | Must fix with G1 |
| G5 | σ-only BO (no π) | High | High | Knallgas COMPLETE |
| G6 | No PCA torque (3D projection) | Medium | Medium | UX |
| G11 | Coulomb O(N³) exclusion scan | Low | Low | Performance |
| G9 | Nascent bond rendering | Low | Low | Visual |
| G10 | EHT transition zone | Low | Medium | Visual |
