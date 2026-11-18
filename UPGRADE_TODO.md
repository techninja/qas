# QAS — Physics Roadmap: Toward LAMMPS ReaxFF Parity

Goal: every classic chemistry classroom demonstration reproducible with correct
emergent physics. Reactions arise from force fields, not scripts. Temperature,
pressure, and geometry mean something. The renderer makes the math directly
explorable.

LAMMPS ReaxFF is the feature-parity target. Not the codebase — the *behavior*:
stable molecules at correct geometry, correct bond dissociation energies, correct
reaction pathways, correct thermal properties. We get there by fixing the physics
in order of impact, with a CLI validation suite that runs on every kernel change.

---

## Architecture Principles (non-negotiable)

**Physics sovereignty:** Wasm owns all forces, integration, bond events, and
boundary conditions. JS owns rendering, audio, UI, and EHT (orbital display only).
No physics logic in JS. No per-frame buffer allocations.

**Validation before features:** Every kernel change must pass the ground-truth
test suite before merging. A feature that breaks water stability is not a feature.

**Slow-motion fallback:** The RAF loop has `timeScale < 1` support. When
`step_frame()` takes >12ms, the JS scheduler drops `timeScale` to keep the UI
responsive. Physics correctness at slow speed beats incorrect physics at 60fps.

**CLI parity:** Every experiment in the browser catalog has a corresponding
`scenes/*.json` that the CLI harness can run. Sweep results are the ground truth
for parameter tuning. Browser is for exploration; CLI is for validation.

---

## Completed Steps

| Step | Description | Commit |
|---|---|---|
| V0 | Validation harness — `npm run validate`, 8 tests | `e3c4a08` |
| V1 | LEPS pre-filter 2.4→1.8×r0 | `a32a64b9` |
| V2 | UFF cosine angle potential, analytic kθ | `c58fe309` |
| V3 | Rayon parallel sweep — 3.5× speedup (2m51s→48s) | `8da33c5` |
| V4 | Tag `v0.1-physics-baseline` — 8/8 tests passing | `8da33c5` |
| V5 | Cell list + neighbor list, O(N) pair search | `c58fe309` |
| V6 | Slow-motion EMA scheduler, ⏱ badge | `807bc07` |
| refactor | Decompose physics.rs → physics/{types,forces,integrator,bonds}.rs | `8da33c5` |

---

## Ground-Truth Test Suite — Current Status

All 8/8 passing as of `v0.1-physics-baseline`.

```
T1 water-stable-298K  ✓  bonds=30 ke=1.58  (target: bonds=30 ke<2)
T2 water-stable-600K  ✓  bonds=30 ke=1.45  (target: bonds>=25 ke<4)
T3 water-dissoc-onset ✓  first_break=2000K (target: 2000–3500K)
T4 knallgas-prespark  ✓  bonds=12 ke=0.03  (target: bonds=12 ke<3)
T5 knallgas-reaction  ✓  oh=9 oo=0 hh=2    (target: oh>=4 oo=0)
T6 ar-inertness       ✓  ar_bond=false ke=2.36× (target: no bonds, ke<8)
T7 water-angle        ✓  mean=107.2° σ=4.5° (target: 100–109° σ<15°)
T8 ke-equipartition   ✓  H=1.27× O=0.97×  (target: 0.7–1.5× each)
```

---

## Experiment Validation — Current Status

### E1 — Knallgas COMPLETE (oh=8, oo=0, hh=0)

**Status: PARTIAL — best result oh=9 at γ=0.005, spark@3–10**

Sweep results (γ × spark_frame, 3000 frames):
- γ=0.005 (τ=200fs): PARTIAL(9OH) at spark@3,5; PARTIAL(8OH) at spark@10
- γ=0.010 (τ=100fs): PARTIAL(9OH) at spark@10
- γ≥0.030: mostly TRACE — O-O re-bonding dominates

**Root cause analysis:**
The sweep shows a sharp cliff at γ≈0.020. Below that, LEPS chain propagation
works but leaves 2–3 H-H bonds unreacted (hh>0). Above γ=0.020, the thermostat
damps KE so fast that O radicals lose momentum before reaching H₂ molecules.

The hh>0 residual at low γ is a **geometry problem**: the 2D scene places H₂
molecules in a ring around O₂. After the first O-H bonds form, the remaining H₂
molecules are on the far side of the domain and the O radicals have already
thermalized. This is a scene layout issue, not a physics issue.

**LAMMPS comparison:**
LAMMPS ReaxFF uses a continuous BO(r) with σ+π+π² components (BOp function in
`reaxff_bond_orders.cpp`), plus BOC corrections (f1–f5 overcoordination factors).
Our BO is σ-only: `exp(-ABO*(s²))`. This means:
- We have no π bond contribution → C=C, O=O double bonds are underrepresented
- We have no BOC correction → overcoordination penalty fires too early on O
  (O sees BO_sum > 2.0 during the O-H approach, triggering penalty before bond forms)

The O-O guard (`spark_cooldown`) is working correctly — oo=0 in the best cases.
The hh residual is scene geometry + no π BO.

**Fix needed:** Scene geometry improvement (scatter H₂ molecules more uniformly).
π BO is a larger refactor (Step E1b below).

---

### E2 — H₂ + F₂ → 2HF (spontaneous at 298K)

**Status: NOT TESTED**

F-F De=155 kJ/mol is the weakest homonuclear bond in our table. At 298K,
thermal KE for F (mass 19) is ~0.12 pm/fs rms velocity → relative KE ~0.5 kJ/mol
per collision. F-F should break thermally within ~500 frames.

**LAMMPS comparison:** F-F in ReaxFF ffield has p_bo1=-0.1225, p_bo2=5.5 — a
very shallow BO well that gives near-zero BO at r > 1.5×r0. Our Morse α for F-F
is 2.3 Å⁻¹ (from BOND_TABLE), which is correct. The issue is our BO cutoff at
2.4×r0 — for F-F (r0=142pm) that's 341pm, which is fine.

**Action:** Add T9 test: `scenes/h2_f2.json`, 500 frames, no spark.
Pass: hf>=2, ff=0. Fail: ff>0 at frame 500.

---

### E3 — H₂O₂ → H₂O + O₂ (thermal, >420K)

**Status: NOT TESTED**

O-O single bond De=146 kJ/mol. At 420K, thermal KE for O is ~0.18 pm/fs →
relative KE ~1.5 kJ/mol. The O-O bond should break thermally above ~400K via
overcoordination: each O in H₂O₂ has BO_sum ≈ 2.0 (one O-H + one O-O), which
is exactly at the valency limit. Any thermal fluctuation pushes BO_sum > 2.0,
triggering the overcoordination penalty.

**LAMMPS comparison:** ReaxFF handles this via the lone-pair energy term
(`e_lp` in `reaxff_multi_body.cpp`) — O has 2 lone pairs, and the lp energy
destabilizes O-O when both O atoms are already bonded to H. We don't have lone-
pair energy. Our overcoordination Padé should approximate this for O-O cleavage
but may fire too weakly.

**Action:** Add T10 test: `scenes/peroxide_decomp.json`, sweep 300–600K.
Pass: first O-O break between 380–500K. Fail: breaks below 300K or never at 600K.

---

### E4 — NaCl ionic dissociation in water

**Status: NOT TESTED**

Requires Coulomb charges on water dipoles. Water O has partial charge -0.66e,
H has +0.33e (TIP3P-like). Na⁺ (+1e) and Cl⁻ (-1e) should be solvated within
~500 frames at 298K.

**LAMMPS comparison:** ReaxFF uses QEq charge equilibration (`fix_qeq_reaxff`)
— charges are dynamic, not fixed. Our charges are fixed at spawn time. For NaCl
in water this is acceptable as a first approximation since Na⁺/Cl⁻ are fully
ionized and water dipoles are approximately fixed.

**Blocker:** Water molecules in the scene need partial charges set. Currently
`experiments.js` sets charge from spec, but `water_cluster.json` has charge=0
on all atoms. Need to add partial charges to the scene spec.

---

### E5 — CH₄ tetrahedral geometry stability

**Status: NOT TESTED**

Requires UFF angle forces at 109.47°. T7 already proves H-O-H at 107.2° works.
CH₄ has 6 H-C-H angle triplets. The UFF kθ for C_3 (sp³) should give ~109.47°.

**Action:** Add T11: `scenes/isotope_ch4.json`, 300 frames, 298K.
Pass: mean H-C-H angle 105–114°, σ<12°. Fail: mean outside range.

---

### E6 — Ar vdW clustering at 77K

**Status: PASSING (T6 covers inertness; clustering not yet tested)**

T6 confirms Ar doesn't bond. Clustering at 77K requires LJ well depth
ε_Ar = 0.774 kJ/mol ≈ 1.2 kT at 77K — marginal. Need a dedicated scene with
~8 Ar atoms at 77K and 500 frames.

**Action:** Add T12: `scenes/water_sphere.json` (has Ar), bath_temp=77K override.
Pass: Ar-Ar mean distance < 420pm (inside LJ minimum). Fail: Ar dispersed.

---

## Key Divergences from LAMMPS ReaxFF

### 1. Bond Order: σ-only vs σ+π+π²

LAMMPS `BOp()` in `reaxff_bond_orders.cpp`:
```cpp
BO_s  = (1 + bo_cut) * exp(p_bo1 * (r/r_s)^p_bo2)   // σ
BO_pi = exp(p_bo3 * (r/r_p)^p_bo4)                   // π
BO_pi2= exp(p_bo5 * (r/r_pp)^p_bo6)                  // π*
BO    = BO_s + BO_pi + BO_pi2
```

Our BO: `exp(-ABO * ((r-r0)/r0)²)` — σ-only, Gaussian decay.

**Impact:** O=O double bond has BO≈1.0 in our model (σ only). In ReaxFF it's
BO≈2.0 (σ+π). This means our O=O is treated as a single bond for overcoordination
purposes — O sees BO_sum=2.0 from O=O alone, leaving no room for O-H approach
without triggering overcoordination penalty. This is the primary reason knallgas
stays at PARTIAL: the O radical can't approach H₂ without being penalized.

**Fix (E1b):** Add π BO component for double-bond-capable pairs (O-O, C-O, C-C,
N-N, N-O). Store as separate field. Update overcoordination to use total BO.
This is a significant kernel change — defer to after E2/E3/E5 are validated.

### 2. Overcoordination: Padé vs LAMMPS sum_ovun formulation

LAMMPS `Atom_Energy()` in `reaxff_multi_body.cpp`:
```cpp
sum_ovun1 += p_ovun1 * De_s * bo_ij->BO;   // bond-weighted sum
Delta_lpcorr = Delta[i] - Delta_lp_temp[i] * inv_exp_ovun1;
e_ov = sum_ovun1 * Delta_lpcorr / (Delta_lpcorr + val_i + 1e-8) / (1 + exp(p_ovun2 * Delta_lpcorr));
```

Our formulation: `k_over * Δ² / (1 + c_sat * Δ)` — Padé approximant.

**Impact:** LAMMPS overcoordination is bond-weighted (stronger bonds penalize
more) and includes a lone-pair correction. Ours is a simple Padé with fixed
k_over/c_sat per element. For H and O in water this is close enough (T1/T7 pass).
For reactions involving C, N, S the difference will matter more.

**Fix:** Not urgent for E1–E5. Revisit when tackling combustion (E_combustion).

### 3. Valence Angles: UFF cosine vs ReaxFF SBO2 modulated

LAMMPS `Valence_Angles()` in `reaxff_valence_angles.cpp` uses:
- SBO2: hybridization-dependent equilibrium angle (sp→sp²→sp³ transition)
- f7, f8: BO-dependent switching functions that turn off angle forces when bonds break
- Penalty energy for allyl-type systems (p_pen terms)
- Coalition energy for conjugated systems (p_coa terms)

Our UFF cosine: `kθ/sin²θ₀ * (cosθ - cosθ₀)²` — fixed θ₀, no BO modulation.

**Impact:** Our angle forces don't turn off when a bond breaks. If an O-H bond
breaks during knallgas, the H-O-H angle force still tries to maintain 104.5°
on the now-free H atom, pulling it back toward O. This is a ghost force that
partially explains the hh residual — H atoms that should escape are being
pulled back by stale angle triplets.

**Fix (E1c):** Multiply angle force by `BO_BA * BO_BC` (already in the physics-
engine.md spec but not implemented in the Rust kernel — only in the JS syncAngles
kθ formula). Add BO gating to the angle loop in `forces.rs`.

### 4. vdW: LJ 12-6 vs ReaxFF shielded Morse

LAMMPS uses a shielded Morse for vdW (`reaxff_nonbonded.cpp`):
```cpp
fn13 = (r^p_vdW1 + (1/γ_w)^p_vdW1)^(1/p_vdW1)   // shielded distance
e_vdW = D * (exp(α*(1 - fn13/r_vdW)) - 2*exp(0.5*α*(1 - fn13/r_vdW)))
```
with a 7th-order taper function to zero at the cutoff.

Our vdW: standard LJ 12-6 with Lorentz-Berthelot mixing. No taper.

**Impact:** LJ 12-6 has a steeper repulsive wall (r⁻¹²) than the ReaxFF shielded
Morse (exponential). At high KE (post-spark), LJ over-repels, injecting more KE
than the shielded Morse would. This contributes to the post-spark KE spike.
The hard-core backstop in `apply_boundary` partially compensates.

**Fix:** Not urgent. The taper function matters more for energy conservation in
long runs. For classroom demos (N<50, <10000 frames) LJ is acceptable.

### 5. Charge: Fixed vs QEq dynamic

LAMMPS uses `fix_qeq_reaxff` — charges equilibrate every step via a conjugate
gradient solve. Our charges are fixed at spawn time.

**Impact:** During reactions, charge transfer is instantaneous in LAMMPS (QEq
converges in ~10 iterations). In our model, Na⁺ stays +1e even after bonding to
OH⁻. For NaCl dissociation (E4) this is fine. For proton transfer reactions
(acid-base, E_neutralization) it will give wrong energetics.

**Fix:** Defer. QEq requires a linear solve per frame — significant complexity.
For E1–E5 fixed charges are sufficient.

---

## Next Steps (priority order)

### E1c — BO-gated angle forces (unblocks knallgas COMPLETE)

**What:** Multiply angle force by `BO_BA * BO_BC` in the angle loop in
`forces.rs`. When a bond breaks (BO→0), the angle force on the departing atom
goes to zero — no ghost forces.

**Where:** `wasm-kernel/src/physics/forces.rs`, angle loop (~line 200):
```rust
let bo_ba = bond_order(rj, /* r0 for B-A bond */);
let bo_bc = bond_order(rk, /* r0 for B-C bond */);
let k_eff = bo_ba * bo_bc * (if sin2 < 1e-6 { kth } else { kth / sin2 * (cos_t - cos0) });
```
The r0 values need to be stored in the angle buffer (add 2 fields: r0_BA, r0_BC).
ANGLE_STRIDE: 6 → 8.

**Expected:** hh residual drops from 2 to 0 in knallgas at γ=0.005, spark@3.
T7 (water angle) should still pass — BO_BA * BO_BC ≈ 1.0 for stable O-H bonds.

**Validation:** T4/T5 must still pass. T7 must still pass.

---

### E2 test — H₂ + F₂ → 2HF

**What:** Add T9 to `scripts/validate.js`. Run `scenes/h2_f2.json` for 500
frames at 298K, no spark. Check hf>=2, ff=0.

**Expected to pass without kernel changes** — F-F De=155 kJ/mol is weak enough
for thermal dissociation at 298K. If it fails, the issue is F-F α (too large →
too stiff → won't break thermally).

---

### E5 test — CH₄ tetrahedral geometry

**What:** Add T11 to `scripts/validate.js`. Run `scenes/isotope_ch4.json` for
300 frames at 298K. Check mean H-C-H angle 105–114°, σ<12°.

**Expected to pass** — UFF kθ for C_3 at 109.47° is already implemented.
If it fails, the issue is the kθ magnitude (C has uffZStar=1.912, larger than O's
2.300 — kθ should be larger, not smaller).

---

### E3 test — H₂O₂ thermal decomposition

**What:** Add T10 to `scripts/validate.js`. Sweep bath_temp 300–600K on
`scenes/peroxide_decomp.json`. Check first O-O break between 380–500K.

**May need kernel fix:** If overcoordination penalty is too weak for O-O in
H₂O₂, the bond won't break thermally. Diagnostic: run single at 500K and check
BO_sum on O atoms — should be >2.0 triggering penalty.

---

### E1b — π bond order (unblocks knallgas COMPLETE + combustion)

**What:** Add BO_pi component for O-O, C-O, C-C, N-N, N-O pairs. Use separate
p_bo3/p_bo4 parameters (from ReaxFF ffield). Update overcoordination to use
BO_sigma + BO_pi as total BO.

**This is the largest remaining physics gap.** Deferred until E1c + E2 + E5
are validated — those will confirm the rest of the force field is correct before
adding π BO complexity.

---

### V7 — WebGPU Renderer

**Depends on:** Nothing physics-related. Can be done in parallel.

Canvas 2D `createRadialGradient` is CPU-bound. At N=100+ atoms the render loop
becomes the bottleneck. Plan in `docs/physics-engine.md` Step V7.

---

### V8 — Wasm Threads (N=2000 target)

**Depends on:** V5 (cell list ✅), V7 (WebGPU).

Requires `SharedArrayBuffer` + COOP/COEP HTTP headers. Not needed for N<200
classroom demos.

---

## What NOT to change

- `BOND_TABLE` BDE/r₀/alpha values — correct literature values
- `bondHelpers.js` Pauling ionic % formula — correct
- `moleculeDetector.js` connected-component graph — correct
- BAOAB integrator structure — correct, verified against literature
- All Clearstack spec constraints (≤150 lines, `#` aliases, no bundler)
- `R_GAS = 0.0083144626`, `K_COUL = 138935.458` — exact physical constants
- `BO_OFF = 0.005` — prevents premature thermal dissociation (verified T1–T3)
