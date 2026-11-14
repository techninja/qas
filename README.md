# @techninja/qas

> Quantum Atomic Sandbox — Gaussian Orbital & Reaction Engine

Built with the [Clearstack](https://github.com/techninja/clearstack) no-build web component specification.

## Quick Start

```bash
npm install
npm run dev       # Dev server with hot reload (Node 24)
npm run watch     # Spec checker + auto reloader
npm test          # Run tests
npm run spec      # Interactive spec compliance checker
```

## Architecture

Zero-build ES modules served directly by Express. No bundler.

```
src/
├── data/
│   ├── elements.js       # ELEMENTS db + BOND_TABLE + Pauling helpers
│   └── molecules.js      # MOLECULE_CATALOG + classifyCluster()
├── store/
│   └── SimState.js       # Mutable simulation state singleton
├── sim/
│   ├── atomManager.js    # createAtom, createBond, breakBond, detectMolecules
│   ├── physics.js        # stepPhysics — Verlet, Morse, Coulomb, thermal
│   ├── reactions.js      # Presets, experiments, activated reactions, proton tunneling
│   ├── renderer.js       # renderSimulation — Gaussian splats, bonds, labels
│   ├── inspectors.js     # Quark QCD + Morse curve canvas renderers
│   └── ui.js             # DOM sync — inspector, log, molecule panels
├── utils/
│   ├── thermalDomain.js  # getThermalDomain + formatTempUnits
│   └── audioSynth.js     # Web Audio procedural quantum sounds
├── pages/
│   └── sandbox/
│       └── sandbox-view.js  # Hybrids page component + event binding + RAF loop
├── router/
│   └── index.js          # app-router → sandbox-view
└── index.html            # Shell: importmap, Tailwind CDN, full QAS markup
```

All `.js` and `.css` source files are ≤ 150 lines (spec enforced via `npm run watch`).

## Simulation Features

- **Gaussian Splat Orbitals** — radial electron probability clouds with 2p dumbbell lobes
- **Morse Potential Bonding** — real BDE values (H–F 565, O–H 459, H–H 432 kJ/mol)
- **Pauling Electronegativity** — ionic character %, dipole vectors, charge transfer
- **Isotope Inertia** — ¹H vs ²D mass-weighted Verlet integration
- **Quark QCD Inspector** — animated uud/udd nucleon triplets with gluon flux lines
- **Classic Experiments** — Knallgas, CH₄ combustion, HCl+NaOH, Na+H₂O, H₂O₂ decomp
- **Thermal Phases** — BEC (~0K) → Cryogenic → Room Temp → Pyrolysis → Super Plasma
- **Proton Tunneling** — quantum H⁺ transfer between acid and water
- **Procedural Audio** — Web Audio API bond/break/tunnel sounds

## Specification

See `docs/clearstack/` for the full Clearstack spec this project follows.

## License

MIT
