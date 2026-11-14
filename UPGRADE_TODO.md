# QAS — Upgrade TODO: From Scripted Sandbox to Real Quantum Chemistry

Current state is a working, spec-compliant ES module sandbox with correct Verlet
integration, real BDE/r₀ data, and Pauling electronegativity — but fake orbital
rendering, scripted reactions, and no Wasm/WebGPU. This doc walks each upgrade
step in dependency order with explicit done criteria.

---

## Step 1 — Real Morse Potential Forces (JS, no Wasm yet)

**What's wrong now:**
`physics.js` bond forces use a linear Hookean spring:
```js
const f = stretch * 0.085 * (bond.De / 400);
```
This is not Morse. The real Morse force is the negative gradient of V(r):
```
V(r)  = De · (1 − e^{−α(r−r₀)})²  − De
dV/dr = 2α·De · e^{−α(r−r₀)} · (1 − e^{−α(r−r₀)})
```
where `α = ω_e · √(μ / 2De)`. We have De and r₀ in BOND_TABLE. We need to add
`alpha` per bond type (or derive it from a reduced-mass approximation).

**Files to change:**
- `src/data/elements.js` — add `omega_e` (harmonic frequency, cm⁻¹) per element
  pair, or add `alpha` directly to BOND_TABLE entries
- `src/data/bondHelpers.js` — export `computeMorseAlpha(De, r0, mu)` helper
- `src/sim/physics.js` — replace linear spring with `dV/dr` in the bond force loop
- `src/sim/bondManager.js` — store `alpha` on the bond object at creation time

**Done when:**
- Dragging H away from F shows the correct asymmetric well: stiff near r₀,
  softening as r → 2r₀, flat beyond dissociation
- The Morse curve inspector (`renderMorseCurve`) uses the same α to draw V(r),
  and the red dot tracks the actual current r correctly
- H–H bonds (De=432) dissociate at lower stretch than H–F (De=565) — currently
  they behave identically scaled only by De/400

---

## Step 2 — Lennard-Jones / van der Waals for Unbonded Pairs

**What's wrong now:**
Unbonded atoms only have hard-core repulsion below `covRadius * 0.78`. There is
no long-range attraction between neutral atoms, so Ar just bounces around with
no physical van der Waals clustering, and non-bonding atom pairs have no
potential energy surface.

**The fix:**
Add a 12-6 Lennard-Jones term for unbonded pairs:
```
V_LJ(r) = 4ε · [(σ/r)^12 − (σ/r)^6]
```
ε (well depth) and σ (collision diameter) can be derived from existing covRadius
and a simple combination rule. Only needed for r < 4·σ cutoff to keep O(N²)
manageable at N≤20.

**Files to change:**
- `src/data/elements.js` — add `epsilon` (kJ/mol) and `sigma` (pm) per element
- `src/sim/physicsPairs.js` — replace hard-core block with LJ force for unbonded
  pairs; keep Coulomb term for charged pairs

**Done when:**
- Two Ar atoms placed near each other drift together to a stable ~380pm separation
  then repel if pushed closer — no bond forms, just a shallow well
- Noble gas "bath" behavior is physically plausible at different temperatures

---

## Step 3 — EHT Overlap Matrix → Real Orbital Coefficients (JS)

**What's wrong now:**
The Gaussian splats are purely cosmetic. `atom.phase` is a sine-wave clock.
There are no molecular orbital coefficients driving opacity or shape.

**The plan (JS implementation, no Wasm yet):**
Extended Hückel Theory for N≤8 atoms is tractable in JS with a small matrix
library (`ml-matrix` or hand-rolled for 8×8). Per step:

1. Build overlap matrix S (N×N):
   `S_ij = exp(−ζ · r_ij²)` where ζ is a Slater exponent per element
2. Build Hamiltonian H (N×N):
   - Diagonal: `H_ii = −IP_i` (ionization potential, eV)
   - Off-diagonal: `H_ij = 0.5 · K · (H_ii + H_jj) · S_ij`, K=1.75 (Wolfsberg-Helmholtz)
3. Solve generalized eigenvalue problem `H·C = E·S·C`
   (Löwdin orthogonalization: S^{-1/2}·H·S^{-1/2}, then standard diag)
4. Output: eigenvalues E (orbital energies), eigenvectors C (MO coefficients)
5. Fill electrons into MOs lowest-first (Aufbau), compute bond order and
   per-atom electron density ρ_i = Σ_occ |C_ij|²

**Files to add/change:**
- `src/utils/matrixMath.js` — Löwdin orthogonalization, symmetric diagonalization
  (Jacobi or power iteration for ≤8×8)
- `src/data/elements.js` — add `IP` (ionization potential, eV) and `slaterExp`
  (Slater ζ exponent) per element
- `src/sim/ehtSolver.js` — `solveEHT(atoms)` → `{ energies, coeffs, bondOrders, density }`
- `src/sim/physics.js` — call `solveEHT` every N steps (not every frame), store
  result in SimState
- `src/store/SimState.js` — add `orbitalCoeffs`, `bondOrders`, `atomDensity` fields

**Done when:**
- H₂ at equilibrium r₀=74pm shows bonding MO (σ) lower in energy than antibonding (σ*)
- Bond order for H–F ≈ 1.0, H–H ≈ 1.0, computed not hardcoded
- `atomDensity[i]` varies meaningfully as you drag atoms apart (density drops as
  bond stretches toward dissociation)

---

## Step 4 — EHT-Driven Splat Rendering (Canvas 2D first, WebGPU later)

**What's wrong now:**
`rendererAtoms.js` draws a fixed radial gradient with hardcoded colors. The
Monte Carlo dots are scattered by a deterministic trig function, not by any
wavefunction. The 2p dumbbell lobes are always drawn for Z≥6 regardless of
bonding state.

**The fix (Canvas 2D, using Step 3 output):**
- Replace `atom.phase`-based pulse with `atomDensity[i]` from EHT as the splat
  radius scale: denser = larger cloud
- Monte Carlo dot positions should sample from `|ψ|² ∝ exp(−2ζ·r²)` using the
  actual Slater exponent, not a trig clock
- Bond midpoint splat opacity should scale with `bondOrder` from EHT
- 2p lobes should only appear when the atom has a p-orbital contribution in the
  occupied MOs (check C matrix for p-type basis functions)

**Files to change:**
- `src/sim/rendererAtoms.js` — accept `density` and `coeffs` params, drive splat
  from EHT output
- `src/sim/renderer.js` — pass SimState.atomDensity and bondOrders into draw calls

**Done when:**
- Isolated F atom has a larger, denser cloud than isolated H (higher Z, more electrons)
- H–F bond midpoint splat brightens as atoms approach r₀ and dims as bond stretches
- Pulling H off F visually shows the electron density shifting toward F (ionic character)

---

## Step 5 — Emergent Bond Formation (Replace Distance Threshold)

**What's wrong now:**
`physicsPairs.js` forms bonds when `dist < covRadius * 1.15`. This is a geometry
hack. Real bond formation should emerge from the EHT energy surface: a bond forms
when the total electronic energy of the pair is lower bonded than unbonded.

**The fix:**
- Each frame (or every 5 frames), for candidate pairs within ~2×covRadius, compute
  `ΔE = E_bonded(r) − E_unbonded` using the EHT solver
- If ΔE < −threshold (e.g. −0.5 eV) and valence allows, form the bond
- Bond breaks when ΔE > 0 (endothermic at current geometry + thermal energy)
- This makes reactions emergent: H₂ + F₂ → 2HF happens because the EHT surface
  favors it, not because a scripted rule fires

**Files to change:**
- `src/sim/physicsPairs.js` — replace `dist < cap` bond formation with EHT ΔE check
- `src/sim/reactionRules*.js` — most scripted rules become unnecessary; keep only
  the experiment HUD trigger logic
- `src/sim/ehtSolver.js` — add `computePairEnergy(atomA, atomB, r)` fast path

**Done when:**
- H + H → H₂ forms spontaneously at room temp without any scripted rule
- H₂ + F₂ → 2HF reaction occurs from collision energy alone at 298K
- Removing a scripted reaction from `reactionRulesA.js` doesn't break the experiment

---

## Step 6 — Rust/Wasm Physics Kernel

**What's wrong now:**
The JS physics loop is O(N²) pairwise and runs on the main thread. At N=20 atoms
with EHT (Step 3) running every frame it will drop below 60fps. The architecture
spec calls for Rust/Wasm with SharedArrayBuffer.

**The plan:**
1. `wasm-kernel/` Rust crate using `wasm-pack --target web`
2. Expose: `step_physics(ptr, n_atoms, dt)`, `solve_eht(ptr, n_atoms)` via `wasm-bindgen`
3. SharedArrayBuffer layout (Float32, per atom):
   `[x, y, vx, vy, mass, charge, density, coeff_0..coeff_N]`
4. JS writes pointer once at init, calls Wasm each frame, reads back updated buffer
5. No serialization — Wasm writes directly into the SAB that the renderer reads

**Files to add:**
- `wasm-kernel/src/lib.rs` — Verlet + Morse + LJ + EHT in Rust with nalgebra
- `wasm-kernel/Cargo.toml`
- `scripts/build-wasm.js` — runs `wasm-pack build`, copies to `src/vendor/wasm/`
- `src/sim/wasmBridge.js` — init SAB, instantiate Wasm, expose `stepPhysics()` and
  `solveEHT()` that delegate to Wasm
- `src/sim/physics.js` — swap JS implementation for `wasmBridge.stepPhysics()`

**Done when:**
- `npm run build:wasm` produces `src/vendor/wasm/qas_kernel_bg.wasm`
- 20 atoms with full EHT runs at 60fps (check with `performance.now()` delta)
- Removing `src/sim/physics.js` JS implementation doesn't break anything

---

## Step 7 — WebGPU Gaussian Splat Renderer

**What's wrong now:**
Canvas 2D `createRadialGradient` is CPU-bound and can't accumulate density across
overlapping orbitals. The architecture spec calls for instanced billboarded quads
with a WGSL fragment shader doing Gaussian falloff and alpha accumulation.

**The plan:**
1. Request WebGPU adapter at init, fall back to Canvas 2D if unavailable
2. Storage buffer: one entry per atom `[x, y, sigma, r, g, b, alpha]` written
   from the SAB each frame
3. Vertex shader: instanced quads, one per atom, sized to 3σ
4. Fragment shader: `alpha = exp(−(dx²+dy²) / (2σ²))` × density coefficient
5. Additive blending: overlapping orbitals accumulate density naturally
6. Bond splats: additional instances at bond midpoints, elongated along bond axis

**Files to add:**
- `src/sim/webgpuRenderer.js` — adapter init, pipeline, buffer upload, draw call
- `src/sim/shaders/orbital.wgsl` — vertex + fragment shader
- `src/sim/renderer.js` — detect WebGPU, delegate to `webgpuRenderer` or fall back
  to existing Canvas 2D path

**Done when:**
- Two overlapping H atoms show additive density accumulation (brighter center)
- H–F bond shows electron density shifted toward F (higher opacity on F side)
- Falls back to Canvas 2D gracefully on browsers without WebGPU
- Runs at 60fps with 20 atoms + 19 bonds

---

## Step 8 — Replace Scripted Reactions with Emergent Chemistry

**What's wrong now:**
`reactionRulesA.js` and `reactionRulesB.js` are cutscenes: they check molecule
keys by string, then teleport atoms to hardcoded positions. This is the biggest
scientific lie in the codebase.

**The fix (depends on Steps 3 + 5):**
- Delete `reactionRules*.js` entirely
- The experiment loader (`experiments.js`) still stages the initial geometry
- Reactions happen because EHT + Morse forces drive atoms to lower-energy configs
- The experiment HUD watches `SimState.detectedClusters` for the product molecule
  key and fires `updateExperimentHud(true)` when it appears naturally
- `checkAndRunActivatedReactions` becomes `checkExperimentCompletion` — purely
  observational, no atom teleportation

**Files to change:**
- `src/sim/reactionRules.js`, `reactionRulesA.js`, `reactionRulesB.js` — delete
- `src/sim/experiments.js` — `loadClassicExperiment` keeps staging geometry;
  add `watchForCompletion(expectedProductKey)` that polls `detectedClusters`
- `src/sim/physics.js` — remove `checkAndRunActivatedReactions` call

**Done when:**
- Loading knallgas experiment and clicking Spark causes H₂ and O₂ to actually
  collide and rearrange into H₂O via force field, not teleportation
- The reaction log entry fires when the molecule detector sees H₂O appear,
  not when a scripted function decides to fire

---

## Step 9 — 3D Coordinates + Raycasting

**What's wrong now:**
Everything is 2D (x, y). The architecture spec calls for 3D with raycasting for
mouse interaction. Molecular geometry (bond angles, VSEPR) is meaningless in 2D.

**The plan:**
- Add `z`, `vz` to atom struct
- Orthographic or weak perspective projection for Canvas/WebGPU
- Mouse raycasting: unproject click to a ray, find nearest atom by ray-sphere
  intersection
- Bond angles become real: H₂O 104.5°, CH₄ 109.5° tetrahedral

**Files to change:**
- `src/store/SimState.js` — add z, vz to atom typedef
- `src/sim/atomManager.js` — createAtom gets optional z param
- `src/sim/physics.js` / `wasmBridge.js` — 3D Verlet, 3D Morse/LJ
- `src/sim/renderer.js` — project (x,y,z) → screen (sx,sy) with depth sort
- `src/pages/sandbox/sandboxEventsField.js` — replace 2D hit test with raycasting

**Done when:**
- H₂O spawns with correct 104.5° bond angle and maintains it under thermal jitter
- Dragging an atom in 3D feels natural (moves in the screen plane, depth unchanged)
- Molecule labels appear at projected centroid

---

## Dependency Order

```
Step 1 (Morse forces)
  └─ Step 2 (LJ/vdW)
       └─ Step 3 (EHT solver)
            ├─ Step 4 (EHT-driven splats)
            └─ Step 5 (emergent bonding)
                 ├─ Step 6 (Rust/Wasm kernel)  ← parallelizable with 4
                 ├─ Step 7 (WebGPU renderer)   ← parallelizable with 5,6
                 └─ Step 8 (delete scripted reactions)
                      └─ Step 9 (3D + raycasting)
```

Steps 1–2 are pure JS changes to existing files, no new dependencies.
Step 3 needs a matrix library decision (vendor `ml-matrix` or write 8×8 Jacobi).
Steps 6–7 need toolchain setup (wasm-pack, WebGPU availability check).
Step 8 is the payoff — it's only safe after Steps 3+5 make chemistry emergent.

---

## What NOT to change

- `src/data/elements.js` BOND_TABLE BDE/r₀ values — these are correct literature values
- `src/data/bondHelpers.js` Pauling ionic % formula — correct
- `src/sim/moleculeDetector.js` connected-component graph — correct, keep as-is
- `src/sim/inspectors.js` Morse curve display — update α in Step 1 but keep structure
- All clearstack spec constraints (≤150 lines, `#` aliases, no bundler)
- `src/data/moleculeCatalog*.js` spawn recipes — these are fine as staging helpers
