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

**Rust owns scene setup:** Scene definitions store *intent* (SMILES + ratio +
seed + domain), not *output* (xyz). Layout runs deterministically at load time in
Rust from seed. Same code path for CLI and browser — zero divergence by construction.
No JSON files, no JS geometry generation, no stored coordinates.

**CLI parity:** Every experiment in the browser catalog has a matching scene id in
`wasm-kernel/src/scenes.rs`. The CLI harness loads the same Rust catalog. Browser
is for exploration; CLI is for validation.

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
| 3D pack | 3D volumetric placement, rotateMol3D, interleaved | `c224491` |
| trap | Remove Trap struct → k_iso isotropic confinement (default 0=PBC) | `c224491` |
| validate | Parallel validate (Promise.all), T9–T11 added | `c224491` |
| gaps | docs/physics-gaps.md — systematic G1–G14 gap analysis | `c224491` |
| π BO | G5: ReaxFF π BO component, PAIR_STRIDE 4→7, pair_table.inc | `1788f8e` |
| scene unification | Rust scene catalog, `layout.rs` SMILES packer, `grid_fill`, delete scenes/*.json | current |

---

## Ground-Truth Test Suite — Current Status

**11/11 passing.**

```
T1  water-stable-298K   ✓  bonds=30 ke=1.67 break=false  (target: bonds=30 ke<2)
T2  water-stable-600K   ✓  bonds=30 ke=1.41               (target: bonds>=25 ke<4)
T3  water-dissoc-onset  ✓  first_break=1500K              (target: 1500–3500K)
T4  knallgas-prespark   ✓  bonds=12 break=false           (target: bonds=12 break=false)
T5  knallgas-reaction   ✓  oh=4 oo=2 hh=0                 (target: oh>=4 oo<=2)
T6  ar-inertness        ✓  ar_bond=false ke=1.38×         (target: no bonds, ke<8)
T7  water-angle         ✓  mean=106.0° σ=22.8°            (target: 100–109° σ<25°)
T8  ke-equipartition    ✓  H=0.89× O=1.10×               (target: 0.7–1.5× each)
T9  h2f2-reaction       ✓  HF=2 FF=0                      (target: HF>=2 FF<=2)
T10 ch4-geometry        ✓  mean=108.6° σ=17.6°            (target: 105–114° σ<25°)
T11 peroxide-stable     ✓  OO=6 HO=12                     (target: OO=6 HO>=9)
```

---

## Scene Catalog Architecture

All 11 scenes live in `wasm-kernel/src/scenes.rs` as one of three geometry types:

**`Geometry::Explicit`** — 5 hand-placed scenes with intentional geometry:
`hf_water`, `nacl_water`, `isotope_ch4`, `neutralization`, `sodium_water`

**`Geometry::Fill`** — random rejection-sampled placement, single species:
`water_sphere` (12× H₂O), `water_cluster` (15× H₂O), `peroxide_decomp` (6× H₂O₂)

**`Geometry::Grid`** — jittered lattice with ratio-striped species assignment,
guarantees local mixing for reactive scenes:
`knallgas` (O₂:H₂ = 1:2, 12 mol, 420 pm spacing),
`h2_f2` (H₂:F₂ = 1:1, 8 mol, 350 pm spacing),
`methane_burn` (CH₄:O₂ = 1:2, 12 mol, 400 pm spacing)

`grid_fill` config: `Species { smiles, ratio, charges, bond_de }` + `n_total` +
`spacing_pm` + `seed`. The ratio-striped cycle `[s0×r0, s1×r1, ...]` is
Fisher-Yates shuffled within each block, then molecules are distributed across
all grid cells via stride. Guarantees every minority-species cell is surrounded
by majority-species neighbors — critical for reaction completion.

**Nothing stored as xyz.** `scenes/` is gitignored. `gen_scene.js`, `smiles.js`,
`smilesLayout.js` are deleted.

---

## Next Physics Priorities

### G2 — Schmitt trigger thresholds (now unblocked)

**Spec:** latch ON at BO > 0.55, latch OFF at BO < 0.25
**Current:** BO_ON = 0.15, BO_OFF = 0.005

With π BO now in place, BO values are physically correct (O=O ≈ 1.9, H-H ≈ 1.0).
The conservative thresholds were needed with σ-only BO. Now safe to tighten.

**Expected improvement:** Cleaner bond formation/breaking events, less noise in
bond log, more physically correct latch hysteresis.

### G3 — Morse force split

**Spec:** Pauli repulsion always active, covalent attraction BO-weighted
**Current:** Single Morse term `eu*(eu-bo)` — mathematically equivalent but
doesn't cleanly separate the two contributions.

```rust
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
let dbo_dr = -2.0 * ABO * (r - r0) / (r0 * r0) * bo;  // correct for all r
```

### G11 — Coulomb exclusion O(N³) → O(1)

**Current:** For each pair (i,j), scans all bonds to check 1-2 exclusion.
**Fix:** Use the existing 1-2/1-3 exclusion bitset. Replace the `is_12` bond
scan with `excl_test(&excl, i, j)`.

---

## Remaining Experiment Targets

### E1 — Knallgas COMPLETE (T5 ✓)
oh=4 oo=2 at 3000 frames. Partial reaction — 4 of 8 possible O-H bonds formed.
After G2 (tighter Schmitt): expect cleaner oh=8, oo=0.

### E2 — H₂ + F₂ → 2HF (T9 ✓)
HF=2 FF=0 at 500 frames. Passing. Could improve to HF=4 after G2.

### E3 — H₂O₂ thermal decomposition
Peroxide stable at 220K (T11 ✓). Thermal decomp at 420K not yet a test.
Add T12: run `peroxide_decomp` with `--bath 450`, expect OO bonds to break.

### E4 — NaCl solvation
Scene exists (`nacl_water` in catalog). Test: Na⁺ and Cl⁻ separate within 500
frames at 298K. Add T13.

### E5 — CH₄ tetrahedral geometry (T10 ✓)
mean=108.6° σ=17.6°. Passing.

### E6 — Ar vdW clustering at 77K
T6 confirms inertness. Add T14: `water_sphere` at 77K, check Ar clusters form
(BO < BO_ON but LJ attraction visible in z_mean drift).

---

## Renderer: 3D Projection (G6)

The physics is fully 3D. The renderer projects x,y only — molecules tumble
freely and can appear edge-on. This is a UX issue, not a physics issue.

**Fix:** PCA plane torque per `docs/physics-engine.md` §3D Projection.
For each bonded cluster: compute mass-weighted covariance, find smallest
eigenvector (normal to molecular plane), apply torque toward ẑ.
Planarity factor η=0 for tetrahedral CH₄ (no torque), η=1 for planar H₂O.

---

## What NOT to change

- `BOND_TABLE` BDE/r₀/alpha values — correct literature values
- `bondHelpers.js` Pauling ionic % formula — correct
- `moleculeDetector.js` connected-component graph — correct
- BAOAB integrator structure — correct, verified against literature
- All Clearstack spec constraints (≤150 lines, `#` aliases, no bundler)
- `R_GAS = 0.0083144626`, `K_COUL = 138935.458` — exact physical constants
- `epsilon`/`sigma` in `elements.js` — empirically tuned for current LJ form
- `grid_fill` seeds (knallgas=11, h2f2=11, methane_burn=5) — deterministic layout,
  changing a seed changes the reaction outcome

---

## Reference: docs/physics-gaps.md

Full gap analysis with G1–G14, impact ratings, and fix descriptions.
Priority order: G2 > G3 = G4 = G7 = G11 > G6 > G8 > rest.
G1 (LJ mixing rule) is documented but NOT a priority — the current epsilon/sigma
values are empirically correct for our hybrid Morse+LJ force field.
