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

**3D first:** The simulation is fully 3D. The renderer projects to 2D. No z-traps,
no z-springs, no 2D approximations in the physics kernel. PBC wraps all three axes.

**CLI parity:** Every experiment in the browser catalog has a `scenes/*.json`
generated from `experimentCatalog.js` via `gen_scene.js`. The CLI harness runs
the same scene JSON. Browser is for exploration; CLI is for validation.

**SMILES as source:** Molecule geometry is derived from SMILES strings via
`smilesLayout.js`. Hand-authored coordinate arrays are gone. Scene JSON is a
build artifact, not a source file.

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
| E1c | BO-gated angle forces (ANGLE_STRIDE 6→8, r0_ba/r0_bc, MIC fix) | `f66bce2` |
| SMILES | smiles.js parser + smilesLayout.js UFF geometry + 33/33 tests | `f66bce2` |
| 3D pack | packMixture: 3D volumetric placement, rotateMol3D, interleaved | `c224491` |
| trap | Remove Trap struct → k_iso isotropic confinement (default 0=PBC) | `c224491` |
| validate | Parallel validate (Promise.all, 4s vs 13s), T9–T11 added | `c224491` |
| gaps | docs/physics-gaps.md — systematic G1–G14 gap analysis | `c224491` |

---

## Ground-Truth Test Suite — Current Status

10/11 passing as of `c224491`.

```
T1  water-stable-298K   ✓  bonds=30 ke=1.50 break=false  (target: bonds=30 ke<2)
T2  water-stable-600K   ✓  bonds=30 ke=1.53               (target: bonds>=25 ke<4)
T3  water-dissoc-onset  ✓  first_break=1500K              (target: 1500–3500K)
T4  knallgas-prespark   ✓  bonds=12 break=false           (target: bonds=12 break=false)
T5  knallgas-reaction   ✓  oh=7 oo=0 hh=0                 (target: oh>=4 oo=0)
T6  ar-inertness        ✓  ar_bond=false ke=2.40×         (target: no bonds, ke<8)
T7  water-angle         ✓  mean=107.1° σ=2.9°             (target: 100–109° σ<15°)
T8  ke-equipartition    ✓  H=1.10× O=1.04×               (target: 0.7–1.5× each)
T9  h2f2-reaction       ✗  HF=1 FF=3                      (target: HF>=2 FF=0)
T10 ch4-geometry        ✓  mean=108.5° σ=15.1°            (target: 105–114° σ<18°)
T11 peroxide-stable     ✓  OO=6 HO=9                      (target: OO=6 HO>=9)
```

**T9 failure root cause:** F radicals re-bond as F-F after spark instead of
finding H₂. This is the σ-only BO gap (G5) — F-F BO is overestimated because
there's no π component to correctly represent the bond order. The LEPS exchange
surface doesn't cover H-F-F triplets (F is not in the sato() table). Fix: add F
to LEPS sato parameters, or fix G5 (π BO) which will correctly lower F-F BO_sum
and allow overcoordination to destabilize re-formed F-F bonds.

---

## The One Fix That Unblocks Everything: π Bond Order (G5)

This is the single most impactful change remaining. Everything else is incremental.

**The problem in one sentence:** O=O has BO≈1.0 in our model (σ-only Gaussian)
but BO≈2.0 in LAMMPS (σ+π). O is always "at valency" from its own double bond,
so the overcoordination penalty fires the moment an O radical approaches H₂ —
blocking the reaction before it can start.

**The same problem affects:** F₂ (T9), C=O in combustion, C=C in organics,
N≡N in Haber process. Every double or triple bond is wrong.

**The fix — ~20 lines of Rust in `forces.rs`:**

Add a π BO component for double-bond-capable pairs. Parameters from ReaxFF ffield:

| Pair | p_bo3 | p_bo4 | r_pi (pm) | BO_pi at r0 |
|---|---|---|---|---|
| O-O | -0.1000 | 7.0 | 121 | 0.90 |
| C-C | -0.1000 | 7.0 | 134 | 0.90 |
| C-O | -0.1200 | 7.0 | 128 | 0.88 |
| C-N | -0.1100 | 7.0 | 130 | 0.89 |
| N-N | -0.0900 | 7.0 | 125 | 0.91 |
| N-O | -0.1000 | 7.0 | 122 | 0.90 |

```
BO_pi(r) = exp(p_bo3 * (r / r_pi)^p_bo4)
BO_total = BO_sigma + BO_pi
```

Store `r_pi` and `p_bo3/p_bo4` in the pair table (PAIR_STRIDE: 4→7).
Update `bo_sum[]` accumulation to use `BO_total`.
Update overcoordination to use `BO_total`.
Schmitt trigger uses `BO_total` for latch on/off.

**Expected result after fix:**
- O=O: BO_total ≈ 1.9 → O valency used = 1.9, leaving 0.1 headroom for O-H approach
- Overcoordination fires only when O actually over-bonds (BO_sum > 2.0 + ε)
- Knallgas: COMPLETE (oh=8, oo=0, hh=0)
- T9 H₂+F₂: HF=2, FF=0 (F-F BO_total ≈ 1.0, correct single bond)

**Where:** `wasm-kernel/src/physics/types.rs` (PAIR_STRIDE, pair_params),
`wasm-kernel/src/physics/forces.rs` (bo_sum accumulation, pair loop),
`scripts/gen_scene.js` (pair table serialization),
`src/sim/wasmBridge.js` (pair table construction).

---

## Secondary Fixes (do after G5, each ~10 lines)

### G2 — Schmitt trigger thresholds

**Spec:** latch ON at BO > 0.55, latch OFF at BO < 0.25
**Current:** BO_ON = 0.15, BO_OFF = 0.005

The current thresholds were set conservatively to prevent premature dissociation
with σ-only BO. After G5, BO values are higher and more physically correct —
the spec thresholds will work correctly.

**Note:** Do NOT change these before G5. With σ-only BO, BO_OFF=0.25 causes
water bonds to break at 1500K instead of 2000K (T3 regression confirmed).

### G3 — Morse force split

**Spec:** Pauli repulsion always active, covalent attraction BO-weighted
**Current:** Single Morse term `eu*(eu-bo)` — mathematically equivalent but
doesn't cleanly separate the two contributions.

```rust
// Split form (cleaner, same result for bonded pairs):
let f_pauli    =  2.0 * al_pm * de * morse_scale * eu * eu;
let f_covalent = -2.0 * al_pm * de * morse_scale * bo * eu;
```

### G4 — LJ smooth BO weighting

**Spec:** `F_LJ = (1 - BO_ij) × F_LJ(r)` continuously
**Current:** Hard cutoff `if bo >= BO_ON { lj_w = 0 }` — discontinuous at latch

Remove the `bo >= BO_ON` hard cutoff. Use `lj_w = (1.0 - bo).max(0.0)` directly.

### G7 — dbo_dr for all r

**Current:** `dbo_dr = 0` for `r ≤ r0` — overcoordination has no restoring force
when atoms are compressed inside equilibrium distance.

```rust
// Full gradient (one line change):
let dbo_dr = -2.0 * ABO * (r - r0) / (r0 * r0) * bo;  // correct for all r
```

### G11 — Coulomb exclusion O(N³) → O(1)

**Current:** For each pair (i,j), scans all bonds to check 1-2 exclusion.
**Fix:** Use the existing 1-2/1-3 exclusion bitset (already built for LJ).
Replace the `is_12` bond scan with `excl_test(&excl, i, j)`.

---

## Remaining Experiment Targets

### E1 — Knallgas COMPLETE
**Blocked by:** G5 (π BO). After G5: expect oh=8, oo=0, hh=0.

### E2 — H₂ + F₂ → 2HF (T9)
**Blocked by:** G5 (π BO) + LEPS sato table missing F.
After G5: F-F BO_total ≈ 1.0, overcoordination correctly destabilizes re-formed F-F.
Also add F to sato() in forces.rs: `4 => (0.15, 0.08, -1.0)` (same as H, back-attack).

### E3 — H₂O₂ thermal decomposition
**Status:** Peroxide is stable at 220K (T11 ✓). Thermal decomposition at 420K
not yet working — overcoordination penalty too weak for O-O in H₂O₂.
After G5: O-O BO_total ≈ 1.0 (single bond, correct), O valency = 2.0 exactly
at equilibrium → any thermal stretch triggers overcoordination → bond breaks.

### E4 — NaCl solvation
**Blocked by:** Fixed charges (no QEq). Acceptable approximation for now.
Scene exists (`nacl_water.json`). Test: Na⁺ and Cl⁻ separate within 500 frames.

### E5 — CH₄ tetrahedral geometry
**Status:** T10 passing (mean=108.5° σ=15.1°). ✓

### E6 — Ar vdW clustering at 77K
**Status:** T6 confirms inertness. Clustering test not yet added.

---

## Renderer: 3D Projection (G6)

The physics is now fully 3D. The renderer projects x,y only — molecules tumble
freely and can appear edge-on. This is a UX issue, not a physics issue.

**Fix:** PCA plane torque per `docs/physics-engine.md` §3D Projection.
For each bonded cluster: compute mass-weighted covariance, find smallest
eigenvector (normal to molecular plane), apply torque toward ẑ.
Planarity factor η=0 for tetrahedral CH₄ (no torque), η=1 for planar H₂O.
This is purely a rendering aid — zero effect on bond lengths or angles.

**Where:** New function in `forces.rs` or a JS post-process on positions.
JS post-process is simpler: apply after `get_positions()` in `wasmBridge.js`,
rotate each cluster's positions to align its principal plane with xy.

---

## What NOT to change

- `BOND_TABLE` BDE/r₀/alpha values — correct literature values
- `bondHelpers.js` Pauling ionic % formula — correct
- `moleculeDetector.js` connected-component graph — correct
- BAOAB integrator structure — correct, verified against literature
- All Clearstack spec constraints (≤150 lines, `#` aliases, no bundler)
- `R_GAS = 0.0083144626`, `K_COUL = 138935.458` — exact physical constants
- `BO_OFF = 0.005`, `BO_ON = 0.15` — do NOT change until G5 (π BO) is done
- `epsilon`/`sigma` in `elements.js` — empirically tuned for current LJ form;
  UFF X1/D1 are NOT drop-in replacements (different LJ form, different mixing rule)
- `packMixture` seed=42 — deterministic scene generation, do not randomize

---

## Reference: docs/physics-gaps.md

Full gap analysis with G1–G14, impact ratings, and fix descriptions.
The gaps in priority order: G5 > G2 > G3 = G4 = G7 = G11 > G6 > G8 > rest.
G1 (LJ mixing rule) is documented but NOT a priority — the current epsilon/sigma
values are empirically correct for our hybrid Morse+LJ force field. Switching to
UFF X1/D1 requires also switching the LJ form (r_min vs sigma) and retuning all
non-bonded interactions. High risk, low reward until G5 is done.
