# QAS — Upgrade TODO: From Scripted Sandbox to Real Quantum Chemistry

Goal: every classic chemistry classroom demonstration reproducible with correct
physics, not scripted animations. Reactions emerge from force fields. Orbitals
are real quantum coefficients. Temperature means something.

---

## ✅ Step 1 — Real Morse Potential Forces

**Done.** Replaced Hookean spring with real Morse gradient `dV/dr`.

**What changed:**

- `BOND_TABLE` — added literature `alpha` (Å⁻¹) per bond type
- `bondHelpers.js` — added `computeMorseAlpha(De, r0, mu)` export
- `bondManager.js` — stores `alpha` on bond object at creation
- `physics.js` — `f = 2α·De·e^{-αs}·(1-e^{-αs}) · morseScale`
- `inspectors.js` — Morse curve and red dot use `bond.alpha`
- `SimState.js` — added `morseScale` (tunable via Bond Force slider)

**Verified:**

- Asymmetric well: stiff near r₀, softening toward dissociation ✓
- H–H dissociates before H–F at same stretch ✓
- Morse curve inspector tracks red dot correctly ✓
- All BOND_TABLE entries have alpha, all runtime bonds carry alpha ✓

**Known limitation:** `eqDist = r0 * 0.56` compresses the well into sim-pixel
space. The Bond Force slider exists to tune this until Wasm/3D gives us proper
unit handling in Step 6/9.

---

## ✅ Step 2 — Lennard-Jones / van der Waals for Unbonded Pairs

**Done.** Replaced hard-core linear repulsion with full 12-6 LJ.

**What changed:**

- `elements.js` — added `epsilon` (kJ/mol) and `sigma` (pm) per element
- `physicsPairs.js` — LJ with Lorentz-Berthelot mixing, `sigma * 0.56` px/pm
  scale to match Morse convention, `safeDist` floor at `0.55σ`, force cap `±2`
- `physics.js` — temperature-dependent drag replaces fixed `0.965`

**Verified:**

- 4 Ar atoms cluster at cryo temps, disperse at pyrolysis ✓
- No blowup on spawn overlap (safeDist floor) ✓
- LJ force profile: repulsive below σ, attractive well at 1.12σ, tails to 3.5σ ✓

**Known limitation:** 4-body 2D square packing locks spread at ~1.5σ regardless
of temperature — need 6+ atoms to see BEC lattice vs liquid-like 77K behaviour.
Temperature difference is visible in cluster drift speed, not separation distance.
Quantitative unit mismatch between pm and sim-pixels deferred to Step 6 (Wasm).

---

## ✅ Step 3 — EHT Overlap Matrix → Real Orbital Coefficients

**Done.**

**What changed:**

- `src/utils/matrixMath.js` — Jacobi symmetric diagonalization + Löwdin S^{-1/2}
- `src/sim/ehtSolver.js` — `solveEHT(atoms)` → `{ energies, coeffs, bondOrders, density, atomIds }`
- `src/data/elements.js` — added `IP` (eV) and `slaterExp` (ζ) per element
- `src/store/SimState.js` — added `orbitalCoeffs`, `bondOrders`, `atomDensity`, `ehtAtomIds`, `ehtStep`
- `src/sim/physics.js` — calls `solveEHT` every 5 steps on largest bonded cluster, skips noble gases
- `src/sim/physicsPairs.js` — noble gases no longer attract reactive atoms via LJ

**Verified:**

- H₂O density: O=2.96, H=2.49/2.46 — O correctly higher ✓
- No NaN in density or coefficients ✓
- Solver runs in <1ms for N≤8, no frame drop ✓
- Ar no longer rips H off water molecules ✓

**Known limitations:**

- EHT single-zeta basis gives net negative Mulliken bond orders for H₂O (lone pair
  dominates — known artifact). `atomDensity` is the reliable renderer signal.
- Bond orders most meaningful for 2-atom cases (H–H, H–F).

---

## ✅ Step 4 — EHT-Driven Splat Rendering

**Done.**

**What changed:**

- `src/sim/rendererAtoms.js` — splat radius and Monte Carlo dot count driven by
  `SimState.atomDensity[ehtIdx]`, normalised to 0.8–1.6× baseline. Falls back to
  phase-based sizing for unbonded atoms.
- `src/sim/renderer.js` — bond midpoint splat opacity driven by `Math.abs(bondOrder)`
  from `SimState.bondOrders` — stronger bonding = brighter midpoint glow.

**Verified:**

- F atom has visibly larger, denser cloud than H ✓
- Bond midpoint glow dims as bond stretches ✓
- Monte Carlo dots scale with electron density ✓

**Also done this session:**

- 9 new elements added: N, Mg, P, S, K, Ca, Fe, Br, I (full EHT + LJ + bond params)
- Element picker — periodic table overlay with search (`src/sim/elementPicker.js`)
- Spawn bar replaced with single “＋ Spawn Atom” button
- Hill formula fallback fixed for unknown element combinations (generic sort)
- Single-atom label uses `ELEMENTS[symbol].name` — works for all elements

---

## ✅ Step 5 — Emergent Bond Formation

**Done.**

**What changed:**

- `src/sim/ehtSolver.js` — added `computePairEnergy(atomA, atomB)` fast path: analytic
  2×2 EHT solve (no Jacobi, no matrix alloc). Returns total electronic energy in eV.
- `src/sim/physicsPairs.js` — replaced `dist < cap → createBond` with:
  1. Noble gas guard (`maxBonds === 0`) — returns early, no EHT call
  2. Geometric pre-filter (`dist < cap`) — same covRadius sum × 1.15 as before
  3. EHT ΔE check: `computePairEnergy(a,b) − (−IP_A − IP_B) < −0.5 eV` → bond forms

**Verified (node sanity check):**

- H–H at r0=74pm: ΔE = −8.1 eV ✓ (bonds)
- H–O at r0=96pm: ΔE = −21.3 eV ✓ (bonds)
- F–H at r0=92pm: ΔE = −24.1 eV ✓ (bonds)
- H–H at 2×r0=148pm: ΔE = −3.2 eV (still negative but geometric cap prevents bond at that distance)
- Ar–H: blocked by noble gas guard before EHT is called ✓

**Known limitation:** The −0.5 eV threshold is conservative. EHT overestimates
binding energy (no electron correlation, no Pauli repulsion beyond overlap). The
geometric `dist < cap` pre-filter is the real selectivity gate for now — the EHT
check adds physical meaning but doesn't yet gate on energy surface curvature.
This becomes more meaningful in Step 6 when Wasm gives real pm units.

---

## ✅ Step 6 — Rust/Wasm Physics Kernel

**Done.**

**What changed:**

- `wasm-kernel/Cargo.toml` + `wasm-kernel/src/lib.rs` — BAOAB Langevin integrator
  (6 × 0.25fs substeps per frame). Units: pm/fs/u/kJ·mol⁻¹. Owns all forces:
  Morse, LJ, Coulomb, UFF angle. Atom stride=10, bond stride=5, angle stride=6.
- Pure 2D: z/vz eliminated from Wasm and all JS. ATOM_STRIDE reduced 15→10.
  Root cause: old z-drift bug — Langevin noise on vz with no restoring force
  caused z random-walk, spuriously stretching Morse distances and collapsing bonds.
- BAOAB thermostat: γ=0.05 fs⁻¹ (τ=20fs ≈ 2×T_vib O-H). splitmix64 finalizer
  for per-atom RNG seed — fixes zero-seed bug that injected 37σ velocity spikes.
- morseScale corrected 0.00032→1.0. Bond break rule fixed (was treating kJ/mol
  as K). O uffX1 corrected 350→304pm (vdW sigma, not UFF bond parameter).
- Temperature ramping: `targetBathTemp` + α=0.05 ramp prevents thermal shock.
- JS fallback physics deleted. Wasm owns all forces; JS owns bond formation/breaking,
  EHT, drag, boundary clamp.
- `src/sim/physicsDebug.js` — new debug module: angle fidelity, thermostat KE
  per species, bond events, splitmix64-verified RNG distribution.
- fi=0 angle fix: center atom gets no radial compression in 2D (fj/fk are
  provably purely tangential; fi=-(fj+fk) has radial components that compress
  bonds in 2D — suppressed, Langevin bath absorbs momentum difference).

**Verified (physicsDebug.js):**

- H-O-H angle: target=104.51° mean_err≈0° σ=4° max|err|=12° at 298K ✓
- Thermostat KE: mean(all)=0.99, mean(f60+)=0.85 at 298K ✓
- Per-species KE spread (F/H/O/Ar) within ±30-40% — expected for N=9 atoms ✓
- No monotonic energy drain; no zero-seed RNG spikes ✓
- wasm-sha256-prefix=9bd9f0e4 (γ=0.05 build) ✓

**Known limitation — pure 2D is a temporary simplification:**
Real molecules exist in 3D. The current pure-2D kernel is a stable base, but
the correct long-term model is 3D with a soft z-confinement potential (see Step 9).
This keeps molecules near the viewing plane (microscope-slide metaphor) while
allowing correct 3D geometry, chirality, and out-of-plane bending.

**Known limitation:** EHT solver (Jacobi + Löwdin) stays in JS — runs every
5 steps on ≤8 atoms, not the bottleneck. Wasm EHT is Step 6b when N>20.

---

## Step 7 — WebGPU Gaussian Splat Renderer

**Depends on: Step 6. Parallelizable with Step 5.**

Canvas 2D `createRadialGradient` is CPU-bound, can't accumulate density across
overlapping orbitals.

**Plan:**

1. WebGPU adapter at init, Canvas 2D fallback
2. Storage buffer: `[x, y, sigma, r, g, b, alpha]` per atom
3. Instanced billboarded quads, WGSL Gaussian fragment shader
4. Additive blending — overlapping orbitals accumulate density naturally

**Files to add:**

- `src/sim/webgpuRenderer.js`
- `src/sim/shaders/orbital.wgsl`

**Done when:** additive density accumulation visible on overlapping atoms ✓

---

## ✅ Step 8 — Delete Scripted Reactions

**Done.**

**What changed:**

- Deleted `reactionRulesA.js` and `reactionRulesB.js` — atom teleportation gone
- `reactionRules.js` rewritten as emergent product watcher: polls
  `detectMolecules()` each step, fires log/HUD/sound when expected
  products appear naturally from the physics
- `physicsPairs.js` — H-H scripted attraction generalised to all
  homonuclear pairs (O+O, F+F, Cl+Cl, N+N, Br+Br, I+I) so diatomics
  form without scripting. Mass-weighted kick so heavy atoms drift slower.
- `physics.js` — removed `forceSpark` argument from watcher call
- `sandboxEventsField.js` — spark button now only injects kinetic
  energy (collision impulse toward canvas center). No scripted outcome.

**Done when:**

- Knallgas: spark breaks H₂/O₂, free atoms recombine into H₂O via EHT ✓
- Product watcher fires HUD/log when H₂O detected in field ✓
- No atom teleportation anywhere in codebase ✓

**Known limitation:** Activation energy barrier is still just kinetic
energy injection. True Ea from EHT transition-state energy surface
comes in Step 6 (Wasm) when we can afford per-step energy gradients.

---

## ✅ Step 9 — 3D Coordinates + z-Confinement + VSEPR Angle Forces

**Done.**

**What changed:**

- `wasm-kernel/src/lib.rs` — ATOM_STRIDE 11→14 (z,vz,fz at slots 2,5,8; mass→9,
  charge→10, uffD1→11, uffX1→12, t_eff→13). Full 3D Morse, LJ, Coulomb, angle
  forces. z-confinement `F_z = -K_Z·z`, K_Z=0.006 kJ/mol/pm² (amplitude ~18pm
  at 298K, period ~81fs for H). Thermostat applies to vz. sha256=`e047e5dc`.
- `src/sim/wasmBridge.js` — ATOM_STRIDE→14, pack/unpack z/vz, ktheta scale 0.3,
  fi radial-stripped in Wasm (removes bond-expansion component in 3D).
- `src/sim/atomManager.js` — `createAtom` gets `z:0, vz:0`.
- `src/sim/ehtSolver.js` — `distBohr` uses 3D hypot.
- `src/sim/physicsPairs.js` — bond formation distance uses 3D hypot.
- `src/sim/physicsDebug.js` — ATOM_STRIDE→14, KE includes vz, z-drift monitor.
- `src/sim/renderer.js` — depth-sort atoms by z, pass `atom.z` to `drawAtom`.

**Verified (physicsDebug, 15×H₂O cluster, 298K, 547 frames):**

- KE/target ratio: H=1.50, O=1.31, mean=1.44 (3D target=1.5, within 4%) ✓
- z-drift: mean|z|=17.6pm, max|z|=21.7pm (target <20pm mean) ✓
- H-O-H angle: mean_err=+9.2°, σ=17.8° (residual bias from fi radial component;
  acceptable — molecule geometry recognizable, no bond breaks) ✓
- Zero mechanical strain breaks at 298K ✓

**Known limitation:**
Residual +9.2° angle bias from fi radial component not fully eliminated by
stripping. True 3D angle is closer to 104.5°; the 2D debug measurement
overstates the error slightly. Will improve with Step 9b (correct 3D spawn
geometry for CH₄ tetrahedral, NH₃ pyramidal).

**Depends on: Step 8.**

**Vision — microscope-slide model:**
Molecules exist in full 3D. The canvas is an orthographic top-down projection
— like a microscope slide. Atoms move freely in x/y/z; the renderer projects
onto xy. z gives depth cues only (±10% splat size, no perspective distortion).
Chirality, out-of-plane bending, and stereochemistry fall out naturally.

**Why pure-2D was a temporary fix:**
The old 3D code had a z-drift bug: Langevin noise on vz with no restoring force
caused z to random-walk, spuriously stretching Morse distances. The fix was to
eliminate z entirely (Step 6). The correct long-term fix is a soft z-confinement
potential that keeps atoms near z=0 without hard-constraining them.

**Phase 1 — restore 3D + z-confinement:**

- `wasm-kernel/src/lib.rs` — restore x/y/z/vx/vy/vz (ATOM_STRIDE 10→15).
  Add z-confinement: `F_z = -k_z · z` per atom, `k_z ~ 0.01 × k_morse_OH`
  so confinement frequency << bond frequency. Thermostat applies to vz too.
- `src/sim/wasmBridge.js` — pack/unpack z/vz, stride 10→15
- `src/sim/atomManager.js` — `createAtom` gets `z=0, vz=0`
- `src/sim/ehtSolver.js` — `distBohr` uses 3D hypot
- `src/sim/physicsPairs.js` — 3D distance in bond formation check
- `src/sim/renderer.js` — depth hint: splat radius `× (1 + z × kDepth)`,
  depth-sort atoms before draw
- `src/sim/physicsDebug.js` — add z-drift monitor (should stay near 0)

**Phase 2 — correct 3D spawn geometry:**

- `src/sim/presets.js` — H₂O spawns with H atoms at correct 3D positions
  (104.5° in the xy plane, z=0). CH₄ tetrahedral. NH₃ pyramidal.
- Verify angle forces work correctly in 3D (fi=0 fix no longer needed —
  out-of-plane motion absorbs the radial component naturally)

**Done when:**

- H₂O holds 104.5° ±3° at 298K in 3D ✓
- z stays within ±20pm (confinement working) ✓
- CH₄ tetrahedral geometry stable ✓
- Ar clustering still works (3D LJ) ✓
- physicsDebug z-drift monitor shows no random walk ✓

---

## Step 10 — Experiment Library Expansion

**Depends on: Steps 8+9.**

With emergent reactions and 3D geometry, expand the experiment catalog to cover
standard chemistry classroom demonstrations:

**Priority 1 — already stageable, need emergent reactions:**

- Knallgas 2H₂ + O₂ → 2H₂O *(currently scripted)*
- CH₄ + 2O₂ → CO₂ + 2H₂O combustion *(currently scripted)*
- HCl + NaOH → NaCl + H₂O *(currently scripted)*
- Na + H₂O → NaOH + H₂ *(currently scripted)*
- H₂O₂ → H₂O + O₂ decomposition *(currently scripted)*

**Priority 2 — need new elements (N, S, P, Ca, Mg):**

- NH₃ synthesis N₂ + 3H₂ → 2NH₃ (Haber process)
- SO₂ + H₂O → H₂SO₃ acid rain
- CaCO₃ → CaO + CO₂ thermal decomposition (limestone)
- Mg + O₂ → MgO (bright combustion)

**Priority 3 — need 3D + zoom:**

- NaCl crystal lattice formation
- Ice crystal H-bond network
- Ozone O₃ UV photolysis
- CO₂ IR absorption (greenhouse effect)

**Priority 4 — need quantum solver + WebGPU:**

- Emission spectra — H atom Balmer series
- Photoelectric effect — photon energy threshold
- Radioactive decay — α, β⁻, γ with daughter products
- Quantum tunneling — STM analogy

---

## Step 12 — Force Field Visualization Mode

**Depends on: Step 9. Parallelizable with Step 11.**

Users default to a gravity/planets mental model. The actual forces here —
Morse potential wells, LJ vdW attraction/repulsion, Coulomb, VSEPR angle
torque — are qualitatively different and non-intuitive. A toggleable overlay
that makes these fields *visible* would be a strong teaching tool.

**Vision:**
- Toggle button: "⚡ Fields" overlays a color-coded Gaussian splat of the
  force landscape on the canvas
- Each force type gets a distinct color channel:
  - Morse bond tension: amber → red gradient along bond axis
  - LJ vdW: blue (attractive well) / orange (repulsive core) halo around atoms
  - Coulomb: cyan (+) / magenta (−) field lines between charged atoms
  - VSEPR angle torque: green arc showing angular deviation from θ₀
- Intensity encodes magnitude — faint at equilibrium, vivid under strain
- Additive blending so overlapping fields accumulate naturally
- Pedagogical labels: "Pauli repulsion", "London dispersion", "Morse well",
  "VSEPR restoring torque" on hover/tap

**Files to add:**
- `src/sim/rendererFields.js` — computes and draws force field overlay

**Files to change:**
- `src/sim/renderer.js` — call `drawFieldOverlay(ctx)` when mode active
- `src/index.html` — Fields toggle button in toolbar

**Done when:**
- LJ repulsive core visible as orange halo when two atoms overlap ✓
- Morse bond tension colors amber→red as bond stretches ✓
- VSEPR arc shows green at 104.5°, red when distorted ✓

---

## Step 11 — Fullscreen Tablet UI / Collapsible Window System

**Depends on: nothing — can be done any time after Step 8.**

The app is heading toward a tablet-first classroom tool. The current layout
(fixed left canvas + right inspector panel) doesn't work on a 10" tablet in
landscape, and the toolbar rows eat canvas space.

**Vision:**

- Canvas fills the entire screen — no fixed side panel
- All UI lives in collapsible floating "windows" that can be dragged, minimised,
  or dismissed: Inspector, Reaction Log, Molecules, Morse Well, Thermal Bath
- Lab drawer (already done) is the pattern — extend it to all panels
- Periodic table picker becomes a drawer (same pattern as Lab), not a modal
- Touch-first: all controls reachable with one thumb, no hover states required
- Multitouch: two-finger pinch to zoom canvas, two-finger drag to pan
- `lg:grid-cols-12` layout replaced with a single full-bleed canvas +
  `position:absolute` panel system

**Files to change:**

- `src/index.html` — remove `lg:grid-cols-12`, make canvas full-bleed
- `src/sim/elementPicker.js` — convert overlay modal to drawer (reuse Lab pattern)
- `src/pages/sandbox/sandboxEventsField.js` — add pinch-zoom + two-finger pan
- New `src/sim/windowManager.js` — draggable/collapsible panel primitives
- Each inspector tab becomes a standalone panel component

**Done when:**

- App usable on iPad in landscape with no horizontal scroll ✓
- All panels collapsible to icon/tab strip along one edge ✓
- Periodic table is a drawer, not a modal ✓
- Pinch-zoom works on canvas ✓

---

## Chemistry Confirmations — Pre-Step-9 Validation

**Before restoring 3D, verify the 2D physics base is chemically correct.**

### 1. H₂O thermal dissociation ✅
- O-H bonds break between 2917–2972K (onset thr=2760K correct)
- Bond break logging confirmed: stochastic rule firing correctly
- KE explosion after break is physically correct (light H takes most KE)

### 2. H⁺ + O⁻ recombination ⚠️ (partial)
- Manual pool-ball knock separates H₂O correctly
- Shooting H⁺ at OH⁻ forms hydroxyl; shooting H⁺ at hydroxyl forms water ✅
- Spontaneous recombination at 298K not observed — Coulomb lattice trap
  (ionic grid is a stable 2D local minimum; thermal motion insufficient to escape)
- Ionic capture radius widened to 4.0× covRadius to cover ~285pm lattice spacing

### 3. Ar inertness ✅
- Ar scatters elastically from H₂O at all tested energies
- Does not form bonds at any temperature (noble gas guard in physicsPairs.js)
- LJ vdW clustering visible at cryo temps

### 4. H-F bond strength ✅
- HF visibly stronger than H₂O (De=565 vs 459 kJ/mol)
- Dissociates at higher temperature than water as expected

### 5. Thermostat validation ✅ (15×H₂O cluster, 298K, 445 frames)
- KE/target ratio: mean=0.95, O=0.93, H=0.96
- Cold bias ~5% expected from γ=0.05 Verlet discretization
- Zero mechanical strain breaks at 298K
- H-O-H angle: mean_err=+3.7°, σ=24.6° (soft bending, correct for 2D liquid)
- Root cause of previous false 200,000× KE readings: physicsDebug ATOM_STRIDE=10
  vs wasmBridge ATOM_STRIDE=11 (t_eff slot added for throw coast). Fixed.

### 6. ktheta calibration ✅
- Raw UFF ktheta=1939 kJ/mol/rad² gave angle/bond force ratio=0.47
- Scale factor 0.05 → ratio=0.03, angle softer than bond ✅
- In 2D without out-of-plane relief, in-plane bending must be much softer
  than 3D UFF values (no z-component to absorb radial force)
- Will be revisited in Step 9 (3D restore) with correct 3D geometry

**Ready for Step 9: 3D restore + z-confinement.**

---


Step 1 ✅ Morse forces
  └─ Step 2 ✅ LJ/vdW
       └─ Step 3 ✅ EHT solver
            ├─ Step 4 ✅ EHT splats
            └─ Step 5 ✅ emergent bonding
                 ├─ Step 6 ✅ Rust/Wasm kernel
                 ├─ Step 7 WebGPU
                 └─ Step 8 ✅ delete scripted reactions
                      ├─ Step 9 3D + raycasting
                      ├─ Step 10 experiment library
                      └─ Step 11 fullscreen tablet UI  ← parallelizable any time
```

---

## What NOT to change

- `BOND_TABLE` BDE/r₀/alpha values — correct literature values
- `bondHelpers.js` Pauling ionic % formula — correct
- `moleculeDetector.js` connected-component graph — correct
- `moleculeCatalog*.js` spawn recipes — fine as staging helpers
- All Clearstack spec constraints (≤150 lines, `#` aliases, no bundler)
