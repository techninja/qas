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
test suite (see below) before merging. A feature that breaks water stability is
not a feature.

**Slow-motion fallback:** The RAF loop already has `timeScale < 1` support.
When `step_frame()` takes >12ms, the JS scheduler drops `timeScale` to keep
the UI responsive. Physics correctness at slow speed beats incorrect physics
at 60fps.

**CLI parity:** Every experiment in the browser catalog has a corresponding
`scenes/*.json` that the CLI harness can run. Sweep results are the ground truth
for parameter tuning. Browser is for exploration; CLI is for validation.

---

## Ground-Truth Test Suite

These are the baseline tests. All must pass (CLI) before any kernel change ships.
Run with: `npm run validate` (to be wired — see Step V0).

### T1 — Water stability (298K, 600 frames)
```
scene: scenes/water_cluster.json
pass: bonds=30/30, ke_ratio < 2.0, zero bond events
fail: any bond break, ke_ratio > 3.0
```
**What it proves:** BAOAB thermostat correct, Morse + overcoordination stable,
no Newton's 3rd law violations, cooldown long enough to prevent re-latch cascade.

### T2 — Water stability (600K, 300 frames)
```
scene: scenes/water_cluster.json  (bath_temp override: 600K)
pass: bonds >= 25/30, ke_ratio < 4.0
fail: bonds < 20/30 (premature dissociation)
```
**What it proves:** Thermal dissociation onset is above 298K. Bonds don't break
from thermostat noise alone at 2× room temperature.

### T3 — Water dissociation onset (sweep 500–3500K)
```
scene: scenes/water_cluster.json
pass: first bond break between 2500K–3200K
fail: breaks below 2000K (too weak) or never breaks at 3500K (too strong)
```
**What it proves:** O-H De=459 kJ/mol gives correct thermal dissociation window.
Literature: O-H homolysis ~2800K in gas phase.

### T4 — Knallgas pre-spark stability (298K, 30 frames, no spark)
```
scene: scenes/knallgas.json
pass: bonds=12/12, ke_ratio < 2.0 at frame 30
fail: any bond break before frame 30, ke_ratio > 3.0 at frame 1
```
**What it proves:** LEPS does not fire spuriously on H₂ neighbors at 120pm.
The scene is metastable — it should sit quietly until sparked.

### T5 — Knallgas reaction (spark at frame 10, 3000 frames)
```
scene: scenes/knallgas.json  --spark
pass: oh >= 4, oo == 0 at frame 3000  (PARTIAL or COMPLETE)
fail: oh == 0 (no reaction), oo > 0 (O-O re-bonding), ke_ratio > 50× sustained
```
**What it proves:** LEPS chain propagation works. O-O guard works. Thermostat
damps post-spark KE fast enough for O-H bonds to survive.

### T6 — Ar inertness (298K, 300 frames, mixed with H₂O)
```
scene: scenes/water_cluster.json  (add 4 Ar atoms)
pass: zero Ar-X bonds formed, Ar KE within 0.5–2.0× target
fail: any Ar bond, Ar KE > 5× target (orbiting artifact)
```
**What it proves:** Noble gas guard correct. LJ well depth for Ar-H (~0.3 kT)
doesn't cause orbiting.

### T7 — H₂O angle fidelity (298K, 300 frames)
```
scene: scenes/water_cluster.json
pass: mean H-O-H angle 100–109°, σ < 15°
fail: mean < 95° or > 115° (angle force wrong), σ > 25° (too floppy)
```
**What it proves:** UFF cosine angle potential with analytic kθ gives correct
104.5° geometry. Not hand-tuned.

### T8 — KE equipartition (298K, 300 frames, water_cluster)
```
pass: per-species KE/target within 0.7–1.5× for H, O separately
fail: any species > 2× or < 0.5× (thermostat not reaching all modes)
```
**What it proves:** BAOAB O-step distributes energy correctly across mass species.
H (mass 1) and O (mass 16) should both equilibrate to the same temperature.

---

## Step V0 — Validation Harness (NEXT — do before any other work)

Wire the test suite so it runs automatically.

**`scripts/validate.js`** — Node script that:
1. Runs each test scene via `cargo run --bin qas_sim` with appropriate flags
2. Parses TSV output, checks pass/fail criteria
3. Prints a summary table: test name | result | key metric | expected
4. Exits non-zero if any test fails

**`package.json`** — add `"validate": "node scripts/validate.js"` script

**`wasm-kernel/src/bin/qas_sim.rs`** — add `--temp-override <K>` flag for T2/T3,
add `--add-ar <n>` flag for T6, add `--angle-stats` flag for T7/T8

**Done when:** `npm run validate` runs all 8 tests in <60s and prints pass/fail.
Any kernel change that breaks a test is immediately visible.

---

## Step V1 — Fix LEPS Distance Pre-filter (unblocks T4/T5)

**Root cause of knallgas explosion:** LEPS fires on O···H pairs at 120pm
(H₂_DIST in the scene geometry) because the cutoff is `2.4 × r0_AB = 230pm`
for O-H. The H₂ molecules are placed 120pm from O — inside the LEPS range.
This pulls H atoms out of their H-H bonds before the spark fires.

**Fix:** Tighten the LEPS distance cutoff from `2.4 × r0_AB` to `1.8 × r0_AB`
(~173pm for O-H). This keeps LEPS inside the Morse well where it belongs —
the exchange surface only matters when A is already close enough to form a bond,
not at the outer vdW range.

**`wasm-kernel/src/physics.rs`** — in the LEPS block, change:
```rust
if r_ab >= 2.4 * r0_ab { continue; }
```
to:
```rust
if r_ab >= 1.8 * r0_ab { continue; }
```

**Verification:** T4 passes (knallgas stable at rest). T5 still passes (LEPS
still fires when O· is close enough to attack H-H after spark).

---

## Step V2 — UFF Cosine Angle Potential (fixes T7)

**Current state:** Angle forces use `½kθ(cosθ - cos θ₀)²/sin²θ₀` with a
hand-tuned global scale factor 0.3 applied in `wasmBridge.js`. This is
numerically close but physically unjustified and breaks when bond lengths
change (kθ should scale with r_BA × r_BC).

**Fix:** Implement analytic kθ from UFF Eq. 13 (fully specified in
`docs/physics-engine.md` VSEPR section). Computed once at angle creation,
stored in the angle buffer. Remove the 0.3 scale factor.

**`wasm-kernel/src/physics.rs`** — angle force loop already uses cosine form.
Change: read kθ directly from `angles[a*ANGLE_STRIDE+5]` (already stored).
Remove any global scale.

**`src/sim/wasmBridge.js`** — `syncAngles()`: replace `ktheta * 0.3` with
the UFF Eq. 13 formula using `uffR1`, `uffZStar` from `elements.js`.

**Verification:** T7 passes (mean H-O-H angle 100–109°). Water cluster still
passes T1 (stability not broken by stronger angle forces).

---

## Step V3 — Rayon Parallel Sweep (CLI only, unblocks fast tuning)

The CLI sweep (`--sweep-spark`, `--sweep-morse`) runs 98 independent simulations
sequentially. Each is a completely separate `State` — embarrassingly parallel.

**`wasm-kernel/Cargo.toml`** — add `rayon` under `[features] cli`:
```toml
[features]
cli = ["serde", "serde_json", "rayon"]
```

**`wasm-kernel/src/bin/qas_sim.rs`** — replace sequential sweep loops with
`rayon::par_iter`. Each iteration owns its own `State`, no shared mutable state.

**Expected speedup:** 8–16× on a modern CPU. A 3000-frame sweep that takes
4 minutes becomes 15–30 seconds. Makes the validation harness fast enough to
run on every commit.

**Zero Wasm changes** — this is CLI-only. The browser stays single-threaded.

---

## Step V4 — Commit + Tag v0.1-physics-baseline

Once V0–V2 pass all 8 tests:

```bash
git add -A
git commit -m "physics: LEPS pre-filter fix, UFF angle potential, validation harness"
git tag v0.1-physics-baseline
```

This is the first commit where the physics is **demonstrably correct** against
ground truth. Everything before this was exploratory. Everything after builds
on a verified foundation.

---

## Step V5 — Cell List + Neighbor List (N=500 target)

**Current:** O(N²) pair loop. At N=100: 4950 pairs × 6 substeps = 29,700
force evaluations per frame. At N=500: 124,750 pairs — ~25ms per frame,
below 60fps.

**Fix:** Verlet neighbor list with cell decomposition.

**Algorithm:**
1. Divide domain into cells of size `r_cut = max(2.4×r0_max, 3.5×σ_max) ≈ 600pm`
2. Each atom assigned to one cell. Neighbor list = atoms in same + 26 adjacent cells.
3. Rebuild neighbor list every 10 frames (atoms move <50pm between rebuilds at 298K).
4. Force loop iterates neighbor list only — O(N) for uniform density.

**`wasm-kernel/src/physics.rs`:**
- Add `cell_list: Vec<Vec<usize>>` to `State` (rebuilt on demand)
- `rebuild_cell_list(st)` — O(N), called every 10 frames or on atom add/remove
- `accumulate_forces` — replace `for si in 0..n { for sj in (si+1)..n` with
  neighbor list iteration

**Expected:** N=500 at 60fps. N=2000 at ~15fps (slow-motion mode kicks in).

**Depends on:** V4 (must pass baseline tests before changing the force loop).

---

## Step V6 — Slow-Motion Scheduler (realtime-scalable)

**Current:** `if Math.random() < SimState.timeScale` in `physics.js` — stochastic
frame skipping. Wrong: skipped frames mean the thermostat runs less often,
biasing temperature.

**Fix:** Measure actual `step_frame()` wall time each frame. If >12ms, reduce
`timeScale` so the sim runs at `12ms / actual_ms` of real speed. Display the
current time ratio in the UI ("0.3× speed").

**`src/sim/physics.js`:**
```js
const t0 = performance.now();
stepPhysicsWasm();
const dt = performance.now() - t0;
SimState.timeScale = Math.min(1.0, 12.0 / dt);  // EMA-smoothed
```

**`src/index.html`** — add a small "⏱ 0.3×" badge near the canvas when
timeScale < 0.95. Users see the sim slow down gracefully rather than stutter.

**This is the answer to "realtime/scaled realtime"** — the sim always runs as
fast as the physics allows, and tells you when it can't keep up.

---

## Step V7 — WebGPU Renderer (visual parity with the physics)

**Depends on: V4 (stable physics baseline).**

Canvas 2D `createRadialGradient` is CPU-bound and can't accumulate density
across overlapping orbitals. At N=100+ atoms the render loop becomes the
bottleneck, not the physics.

**Plan:**
1. WebGPU adapter at init, Canvas 2D fallback if unavailable
2. Storage buffer: `[x, y, z, sigma, r, g, b, alpha]` per atom — written from
   Wasm position output each frame (zero-copy via SharedArrayBuffer when available)
3. Instanced billboarded quads, WGSL Gaussian fragment shader
4. Additive blending — overlapping orbitals accumulate density naturally
5. Depth buffer for correct 3D occlusion (replaces current sort+fog hack)
6. Bond pass: line segments with depth-correct opacity

**Files to add:**
- `src/sim/webgpuRenderer.js` — adapter init, pipeline, per-frame draw
- `src/sim/shaders/orbital.wgsl` — Gaussian splat fragment shader
- `src/sim/shaders/bond.wgsl` — bond line shader

**Done when:** additive density accumulation visible on overlapping atoms,
depth-correct occlusion, 60fps at N=200 ✓

---

## Step V8 — Wasm Threads (N=2000 target, optional)

**Depends on: V5 (cell list), V7 (WebGPU).**

Wasm threads require `SharedArrayBuffer` + COOP/COEP HTTP headers. The Express
dev server already serves locally; production needs the headers added.

**Architecture:** Split the neighbor list into N_thread chunks. Each thread
computes forces for its chunk into a thread-local force buffer. Main thread
merges. No shared mutable state during force computation — only the merge step
needs synchronization.

**`wasm-kernel/src/lib.rs`** — add `wasm_step_frame_threaded(n_threads: u32)`
using `wasm_bindgen_rayon` or manual `SharedArrayBuffer` + `Atomics`.

**Expected:** N=2000 at 60fps with 4 threads. N=10,000 at ~15fps (slow-motion).

**This is the LAMMPS scale target.** Not needed for classroom demos (N<200)
but required for crystal lattice, liquid water, protein folding demos.

---

## Experiment Validation Targets (post-V4)

Once the baseline tests pass, these are the next chemistry milestones in order:

### E1 — Knallgas COMPLETE (oh=8, oo=0, hh=0)
Requires: V1 (LEPS fix). Currently stuck at PARTIAL(4OH).
Key diagnostic: O-O guard must fire before any O-H bond exists.

### E2 — H₂ + F₂ → 2HF (spontaneous at 298K)
Requires: V1. F-F De=155 kJ/mol is weak enough that thermal motion should
break it without spark. Verify with T-sweep 200–500K.

### E3 — H₂O₂ → H₂O + O₂ (thermal, >420K)
Requires: V2 (angle forces). O-O single bond De=146 kJ/mol should break
thermally. Verify onset temperature 400–500K.

### E4 — NaCl ionic dissociation in water
Requires: Coulomb charges on water (done). Verify Na⁺ and Cl⁻ separate
and become solvated by water dipoles within 500 frames at 298K.

### E5 — CH₄ tetrahedral geometry stability
Requires: V2 (UFF angle). Verify 109.47° ±5° at 298K, 300 frames.

### E6 — Ar vdW clustering at 77K
Requires: nothing new. Verify Ar atoms cluster within 500 frames at 77K,
disperse at 298K. LJ well depth 0.774 kJ/mol ≈ 1.2 kT at 77K — marginal
clustering expected.

---

## What the renderer needs to show the physics

The renderer is currently a 2D projection with depth hints. For the physics
to be "directly explorable" it needs:

**Force field overlay (Step 12):** Color-coded force magnitude per atom pair.
Morse tension amber→red. LJ repulsion orange halo. Coulomb field lines.
VSEPR torque arc. This makes the invisible forces visible — the core
pedagogical value.

**Nascent bond rendering:** When BO_ij is in the transition zone (0.05–0.55),
draw a dashed line with opacity proportional to BO. Users see bonds forming
and breaking in real time, not snapping discretely.

**Bond order readout:** Tap a bond → show current BO_ij, De, r, strain %.
This is the single most useful inspector for understanding why a reaction
did or didn't happen.

**Temperature field:** Color atoms by local KE deviation from bath temp.
Blue = cold (below bath), red = hot (above bath). Makes the thermostat
visible and shows where energy is concentrating.

---

## Completed Steps (archive)

Steps 1–9c, 15, 16 are complete. See git log for details.
Key sha256 milestones:
- `fdb322ff` — continuous BO_ij + ReaxFF overcoordination
- `d0c422cd` — persistent Wasm state
- `a32a64b9` — LEPS exchange surface
- `44cfb4f0` — 3D harmonic trap + PBC
- Current — unified experiment catalog, PBC rendering, 3D depth cues

---

## What NOT to change

- `BOND_TABLE` BDE/r₀/alpha values — correct literature values
- `bondHelpers.js` Pauling ionic % formula — correct
- `moleculeDetector.js` connected-component graph — correct
- BAOAB integrator structure — correct, verified against literature
- All Clearstack spec constraints (≤150 lines, `#` aliases, no bundler)
- `R_GAS = 0.0083144626`, `K_COUL = 138935.458` — exact physical constants
