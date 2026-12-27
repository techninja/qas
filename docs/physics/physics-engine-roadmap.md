# Physics Engine Implementation Order

This historical implementation order was split from [the physics engine reference](physics-engine.md) for the docs length rule.

## Implementation Order

Each section is independent. Recommended sequence by impact/risk:

| Step | Change | Files | Risk |
|---|---|---|---|
| **A** | Wiberg bond index in `solveEHT` | `ehtSolver.js` | Low — drop-in, fixes negative bond orders |
| **B** | UFF fields in `elements.js` + analytic `kθ` + cosine angle potential | `elements.js`, `physics.js` | Medium — replaces hand-tuned `kθ=37` |
| **C** | BAOAB thermostat + defined `Δt` | `wasm-kernel/src/lib.rs`, `wasmBridge.js` | High — restructures Wasm kernel |
| **D** | Continuous `BO_ij` + ReaxFF overcoordination + dual-layer bonds | `physicsPairs.js`, `bondManager.js`, `wasmBridge.js` | High — replaces bond formation gate |
| **E** | 3D-LEPS for Na+H₂O, Knallgas, CH₄ combustion | `wasm-kernel/src/lib.rs` | High — adds 3-body surface |
| **F** | PCA plane torque | `physics.js` | Medium — replaces z soft wall |
| **G** | STO-3G splat rendering | `rendererAtoms.js` | Low — visual only |

Steps A and B can be done in JS without touching the Wasm kernel.
Steps C–E are a single Wasm kernel rewrite and should be done together.
