# QAS Physics Roadmap — Scenes and Renderer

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

Moved to [docs/roadmap/physics-priorities.md](docs/roadmap/physics-priorities.md)
(kept separate for the docs length rule; content unchanged).

## Remaining Experiment Targets

### E1 — Knallgas (T5 ✗ known failure, T21 ✗)

oh=3 oo=3 hh=0 at 3000 frames under `baseline` (the earlier table at 40a8639
recorded oh=4 oo=2). T21 (knallgas-complete, oh_bonds == 8) is the full-reaction target.
The 0.55/0.25 reporter did not change T5 (task 10.5).

T5's thresholds (oh ≥ 4, oo ≤ 2) are loose: they count H–O bonds, and four
H–O bonds can be four OH radicals with no water at all. T5 is not evidence
that water forms: the current `baseline` run passes T5 with oh=4 oo=1
while H2O = 0 on every seed. T24 (water-formation, task 24.1) is the strict check: the
`products` count of `H2O` (the `molecules.rs` formula used by `--molecules`)
3000 frames after the spark (frames 2500–3000, read at the end) must be
≥ 50% of the stoichiometric maximum, min(H/2, O) = 8 for the 24-atom scene,
on every seed +0..+5. Baseline (3010 frames, spark at 10, `baseline`):

| Seed | H2O | Products |
|---|---|---|
| +0 (11) | 0 | H:12 HO:4 O:2 O2:1 |
| +1 (12) | 0 | H:15 HO2:1 O:1 O2:1 O3:1 |
| +2 (13) | 0 | H:15 HO2:1 O:1 O2:1 O3:1 |
| +3 (14) | 0 | H:16 O2:2 O4:1 |
| +4 (15) | 0 | H:15 HO:1 O:4 O3:1 |
| +5 (16) | 0 | H:14 HO:1 HO2:1 O:1 O2:2 |

The browser path (`node scripts/parity/knallgas.js knallgas 3010 --button
--molecules`, real `src/sim/*.js` modules in node) gives the same products
as the CLI for seed +0 (`scripts/parity/parity.test.js`). T24 is a
Target_Test and does not gate `npm run check`. Cause diagnosis (task 24.2):
G22–G32 under "Next Physics Priorities"; primary cause G22 (non-conservative
fixed-BO Morse force, H–H unbound), then G23 (Pauli tail barrier).

### E2 — H₂ + F₂ → 2HF (T9 ✓)

HF=2 FF=0 at 500 frames with catalog seed 11. SEEDS shows 2/6 seeds pass.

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

## Renderer: 3D Projection (G6, closed)

The physics is fully 3D. The renderer projects x,y only — molecules tumble
freely and can appear edge-on. This is a UX issue, not a physics issue.

**Done (task 15):** Plane_Alignment in `physics/align.rs` applies the PCA
plane torque per `docs/physics-engine.md` §3D Projection to each bonded
cluster of 3+ atoms, scaled by η = 1 − 2λ_min/(λ₁ + λ₂) (η≈0 for CH₄, 1 for
H₂O). Toggle: sandbox `physics-controls` checkbox (`setAlign` in
`src/sim/wasmBridgeControls.js`) and CLI `--align`; off by default, so
validation runs without it. Tests: `tests/align_geometry.rs`,
`tests/align_normal.rs`, `tests/align_tetra.rs`.

## Renderer: transition bonds and EHT clusters (G9, G10, closed)

**G9 (task 21.11):** `src/sim/rendererTransition.js` draws each
Transition_Pair as a dashed line with opacity (BO − OFF)/(ON − OFF), clamped
to [0, 1]; `renderer.js` calls `drawTransitions`. Test:
`src/sim/rendererTransition.test.js`.

**G10 (task 21.13):** `ehtClusters(reported, transitions)` in
`src/sim/ehtSolver.js` adds Transition_Pair edges, so reacting molecules
share one Hamiltonian; `physics.js` feeds it `transitionEdges(...)`. Tests:
`src/sim/ehtSolver.clusters.test.js`, `src/sim/ehtLowdin.test.js`.

**Task 24.9:** the dashes were drawn before the atoms. At BO 0.25–0.55 a pair
is about 1–1.5 r0 apart, which at the default zoom (0.23 px/pm in
`knallgas_3d`) is shorter than the two atom discs, so the atoms covered them:
knallgas_3d frames 31 and 39 (spark at 10) had 12 pairs, 4 with ≥ 3 dash
pixels. `drawTransitions` now runs after the atoms and depth fog, 2.5 px wide
with round caps: 10 of 12 visible (the other two are BO 0.286, opacity 0.12,
and a 4 px pair seen end-on). Transition_Pairs are rare under the folded
baseline (0.55/0.25): knallgas 0.04 per frame after the spark (96% of frames
none, max 3), knallgas_3d 0.28 per frame (about 1 per frame in frames
10–300, 0.08 in 2500–3000). Evidence: `.check/t249/trans-{before,after}.out`,
`.check/t249/transitions-per-frame.txt`.

## UI follow-ups

Reported by the user in manual testing after 24.7/24.8; for a later UI spec,
not fixed in 24.9:

- The 2D/3D view toggle and the locality slider feel odd without a zoom
  control: the locality radius and perspective change what is drawn but the
  scale stays fixed, so the effect is hard to read. Add zoom (wheel / pinch)
  and maybe fit-to-locality.
- Plane alignment had no visible effect for the user. Check what it changes
  per scene (it only acts on in-plane molecules) and show feedback, or hide
  it where it does nothing.
- Single atom vs single molecule selection is unclear: which click selects
  an atom, which selects a molecule, and what the selection drives (inspector,
  locality focus, drag).

---
