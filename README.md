# @techninja/qas

> Quantum Atomic Sandbox — Interactive Chemistry & Physics Engine

An open-source, browser-based atomic simulation built for education. The goal is
to make real chemistry and physics experiments visible, interactive, and intuitive
— from a kid dragging hydrogen atoms together to watch them bond, to a student
exploring orbital theory and reaction energetics without needing a lab or a
textbook.

Built with the [Clearstack](https://github.com/techninja/clearstack) no-build web
component specification. Zero bundler. Runs directly in any modern browser.

---

## Vision

Every classic chemistry demonstration that happens in a classroom should eventually
be reproducible here — with correct physics, not scripted animations. A teacher
should be able to pull this up on a tablet, hand it to a student, and let them
throw sodium into water and watch what actually happens.

**Near-term experiment targets (chemistry class demos):**

- Knallgas — 2H₂ + O₂ → 2H₂O (explosive recombination)
- Combustion — CH₄ + 2O₂ → CO₂ + 2H₂O
- Acid-base — HCl + NaOH → NaCl + H₂O
- Single displacement — Na + H₂O → NaOH + ½H₂
- Decomposition — H₂O₂ → H₂O + ½O₂
- Noble gas van der Waals clustering (Ar at cryo temps)
- Ionic vs covalent bonding comparison (NaCl vs HF)
- Isotope inertia — ¹H vs ²D vibrational mass difference

**Medium-term (needs 3D + more elements):**

- Molecular geometry — H₂O 104.5°, CH₄ tetrahedral, NH₃ pyramidal
- Ozone O₃ formation and UV photolysis
- CO₂ greenhouse IR absorption
- Crystal lattice formation — NaCl, diamond cubic
- Hydrogen bonding networks in liquid water
- DNA base pairing (A-T, G-C hydrogen bonds)

**Long-term (needs quantum solver + WebGPU):**

- Emission spectra — electron orbital transitions, Bohr model
- Photoelectric effect — photon energy threshold for electron ejection
- Radioactive decay — α emission, β⁻, γ radiation
- Quantum tunneling — proton transfer, scanning tunneling microscope analogy
- Enzyme active site binding (simplified)

---

## Quick Start

```bash
npm install
npm run dev       # Dev server with hot reload (Node 24)
npm run watch     # Spec checker + auto reloader
npm test          # Run tests
npm run spec      # Interactive spec compliance checker
```

---

## Architecture

Zero-build ES modules served directly by Express. No bundler.

```
src/
├── data/
│   ├── elements.js         # ELEMENTS db — 16 elements, full EHT + LJ + bond params
│   ├── bondHelpers.js      # getBondParams, computeMorseAlpha, Pauling ionic %
│   ├── moleculeClassifier.js  # classifyCluster — Hill formula, known molecule lookup
│   └── molecules.js        # MOLECULE_CATALOG + spawn recipes
├── store/
│   └── SimState.js         # Mutable simulation state singleton
├── sim/
│   ├── atomManager.js      # createAtom, getAtomById, getAtomBonds, canAtomBond
│   ├── bondManager.js      # createBond, breakBond, addReactionLog
│   ├── physics.js          # stepPhysics — Verlet, Morse gradient, EHT every 5 steps
│   ├── physicsPairs.js     # Lennard-Jones vdW, Coulomb, bond formation threshold
│   ├── ehtSolver.js        # solveEHT — S matrix, Löwdin, Jacobi, Aufbau, density
│   ├── reactions.js        # Experiment presets, activated reactions, proton tunneling
│   ├── renderer.js         # renderSimulation — grid, bonds, EHT-driven splats, labels
│   ├── rendererAtoms.js    # Per-atom Gaussian splat driven by EHT atomDensity
│   ├── rendererEffects.js  # Phase effects, wavefronts
│   ├── rendererOverlay.js  # Molecule selection convex hull outline
│   ├── elementPicker.js    # Periodic table overlay with search
│   ├── inspectors.js       # Quark QCD + Morse curve canvas renderers
│   └── ui.js               # DOM sync — inspector, log, molecule panels
├── utils/
│   ├── matrixMath.js       # Jacobi diagonalization + Löwdin S^{-1/2}
│   ├── thermalDomain.js    # getThermalDomain + formatTempUnits
│   └── audioSynth.js       # Web Audio procedural quantum sounds
├── pages/
│   └── sandbox/
│       ├── sandbox-view.js       # Page component + RAF loop
│       └── sandboxEventsField.js # Pointer events, tap/drag, throw, molecule selection
├── router/
│   └── index.js            # app-router → sandbox-view
└── index.html              # Shell: importmap, Tailwind CDN, full QAS markup
wasm-kernel/src/
├── lib.rs              # Wasm API — thin wasm_bindgen wrappers
├── layout.rs           # Seed-deterministic scene packing from SMILES recipes
├── scenes.rs           # All 11 scene definitions — SMILES + ratios, no xyz
├── pair_table.inc      # Generated Morse/BO pair parameters (16×16×7)
├── physics/
│   ├── types.rs        # State, constants, xorshift RNG, bond_order_*
│   ├── forces.rs       # Morse, LJ, Coulomb, overcoordination, angle forces
│   ├── integrator.rs   # BAOAB Langevin, thermostat, PBC
│   └── bonds.rs        # Bond list, inject_energy, spark
└── bin/
    └── qas_sim.rs      # CLI harness — single run, sweeps, --bath override
```

---

## Current Physics & Features

| Feature | Status | Notes |
|---|---|---|
| Verlet integration | ✅ | Mass-weighted, isotope-aware |
| Morse potential bonds | ✅ | Real α, De, r₀ per bond type |
| Pauling electronegativity | ✅ | Ionic %, charge transfer, dipoles |
| Lennard-Jones vdW | ✅ | ε, σ per element, Lorentz-Berthelot mixing |
| Coulomb ion forces | ✅ | Charged pair attraction/repulsion |
| Thermal bath | ✅ | BEC → Cryo → Room → Pyrolysis → Plasma |
| EHT orbital solver | ✅ | Jacobi + Löwdin, runs every 5 steps on bonded cluster |
| EHT-driven splats | ✅ | Splat radius + dot count from atomDensity |
| Bond midpoint glow | ✅ | Opacity from EHT bond order magnitude |
| Molecule selection | ✅ | Tap=cluster, double-tap=atom, convex hull outline |
| Throw on release | ✅ | Pointer velocity impulse, mass-weighted |
| Element picker | ✅ | Periodic table overlay with search, 16 elements |
| Wasm physics kernel | ✅ | Rust/Wasm, CLI + browser identical physics |
| Rust scene catalog | ✅ | All 11 scenes as SMILES recipes in scenes.rs, no xyz |
| Seed-deterministic layout | ✅ | grid_fill + pack_fill, same output CLI and browser |
| Validation suite | ✅ | 11/11 passing, `npm run validate` |
| Scripted reactions | ⚠️ | Cutscenes, not emergent — Step 8 |
| Emergent bonding | ⚠️ | Distance threshold — EHT energy surface in Step 5 |
| 3D coordinates | ❌ | Step 9 |
| Rust/Wasm kernel | ✅ | Done |
| WebGPU renderer | ❌ | Step 7 |

---

## Elements

16 elements currently in simulation:

| Symbol | Name | Unlocks |
|---|---|---|
| H, ²D | Hydrogen / Deuterium | H₂, HF, H₂O, acids, isotope inertia |
| C | Carbon | CH₄, CO₂, organic chemistry |
| N | Nitrogen | N₂, NH₃, Haber process |
| O | Oxygen | H₂O, O₂, combustion, rust |
| F | Fluorine | HF, NaF, strongest covalent bond |
| Na | Sodium | NaCl, Na+H₂O displacement |
| Mg | Magnesium | MgO bright combustion |
| P | Phosphorus | ATP, DNA backbone |
| S | Sulfur | SO₂ acid rain, H₂S |
| Cl | Chlorine | HCl, NaCl, Cl₂ |
| Ar | Argon | Noble gas vdW clustering |
| K | Potassium | K+H₂O (more violent than Na) |
| Ca | Calcium | CaCO₃ decomposition |
| Fe | Iron | Rust, Haber catalyst |
| Br | Bromine | HBr, flame retardants |
| I | Iodine | I₂ sublimation, iodine clock |

---

## Interaction

- **＋ Spawn Atom** — periodic table picker with search
- **Tap** a bonded molecule → selects whole cluster (dashed convex hull), drag throws it
- **Double-tap** an atom in a molecule → selects individual atom, drag stretches bonds
- **Tap** a lone atom → direct drag and throw
- **Bond Force slider** — tune Morse scale factor
- **Thermal Bath slider** — continuous temperature from BEC to Super Plasma

---

## Specification

See `docs/clearstack/` for the full Clearstack spec this project follows.

---

## License

Copyright (C) 2024 techninja

This program is free software: you can redistribute it and/or modify it under
the terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version.

This program is distributed in the hope that it will be useful, but WITHOUT ANY
WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A
PARTICULAR PURPOSE. See the GNU General Public License for more details.

You should have received a copy of the GNU General Public License along with
this program. If not, see <https://www.gnu.org/licenses/>.
