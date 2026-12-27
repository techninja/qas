# QAS — Application Specification

## What This Is

Quantum Atomic Sandbox is a browser-based atomic and molecular simulation engine
built for everyone. The goal is to give any person — a six-year-old dragging two
hydrogen atoms together on a tablet, a high school student exploring orbital
theory, a teacher running a classroom demo, or a researcher validating a reaction
pathway — a direct, tactile, intuitive sense for how atoms and molecules actually
behave.

The physics is real. Not scripted animations, not approximations dressed up as
science. Every interaction the engine simulates is grounded in published force
fields and integrators, with parameters traceable to peer-reviewed sources. The
simulation runs identically in the browser and on the command line, and every
scene's output is hash-verified in CI. If the physics changes, the hashes change,
and the change is visible in the git history.

---

## Core Principles

### One engine, every audience

There are no per-audience physics overrides. Difficulty and accessibility are
controlled entirely through initial conditions (temperature, scene composition,
box size), UI scaffolding (which tools are visible, which controls are exposed),
and environment configuration. The same Rust/Wasm kernel that runs a knallgas
explosion for a curious child runs a transition-state sweep for a graduate
student. The science does not change based on who is watching.

### Verifiable by design

Every experiment the engine can run is also runnable headlessly via `qas_sim`.
The CLI produces deterministic, hash-stable output for a given scene, preset,
seed, and frame count. Those hashes are committed to the repository and checked
in CI on every push. This means:

- A teacher can point to a specific git commit and say "this is the physics
  that produced this result."
- A student can reproduce any in-browser experiment on the command line.
- A researcher can diff two presets and see exactly what changed in the physics.

The fidelity reports in `docs/fidelity/` are the paper trail — dated, versioned
records of how the engine performs against known chemical benchmarks.

### Emergent, not scripted

Reactions happen because the physics produces them, not because a script fires
at a predetermined frame. The long-term goal is that every classic chemistry
classroom demonstration — knallgas, sodium in water, combustion, acid-base
neutralisation — emerges naturally from the force field without any special-case
code. The current engine is partway there; the roadmap tracks what still needs
scripted assistance and why.

### Accessible to the full spectrum

The 10-tier curriculum (`docs/curriculum/`) maps 100 user stories from age 6 to
PhD researcher. Every story is tagged with its current readiness against the
engine. The UI scaffolding system (`docs/app-spec/EMBED_ENV_CONFIG.md`) lets a
teacher or content author configure exactly which controls are visible for their
audience without touching the physics.

---

## License — GPL v3

QAS is released under the GNU General Public License v3.

The choice is deliberate. GPL requires that anyone who distributes a modified
version of QAS — rebranded, embedded in a product, or extended with new physics
— must release their modifications under the same license. This keeps the
scientific work in the commons. A school, a publisher, or a company can use QAS
freely; they cannot take the engine, improve it, and keep those improvements
proprietary.

MIT or Apache would allow that. GPL does not.

The license does not restrict use. A teacher can run it in a classroom. A
researcher can use it for published work. A developer can build on it. The
restriction is only on distribution of closed derivatives.

---

## Architecture in One Paragraph

Zero-build ES modules served directly by Express. No bundler, no transpilation.
The physics runs in a Rust/Wasm kernel (`wasm-kernel/`) compiled with
`wasm-pack`. The same kernel ships as a CLI binary (`qas_sim`) used for
headless testing, matrix sweeps, and fidelity benchmarks. The browser loads the
Wasm module at boot and calls into it every animation frame. The JS layer handles
rendering, UI, and user interaction; the Rust layer handles all force evaluation
and integration. The two layers share no mutable state — the Wasm module owns
the simulation state and the JS layer reads it out each frame.

---

## What the Engine Simulates Today

The current force field covers:

- Morse potential bonds with real α, De, r₀ per bond type from UFF/ReaxFF
- Lennard-Jones van der Waals with Lorentz-Berthelot mixing
- Damped shifted-force Coulomb electrostatics (Fennell & Gezelter 2006)
- ReaxFF-style overcoordination penalty
- VSEPR angle forces (UFF cosine potential, analytic kθ)
- BAOAB Langevin thermostat (Leimkuhler & Matthews 2013)
- Extended Hückel Theory orbital solver for electron density visualisation
- Continuous bond order with Schmitt-trigger hysteresis for bond detection
- Radioactive decay, particle transport, neutron/proton capture, X-ray emission

16 elements are currently parameterised: H, ²D, C, N, O, F, Na, Mg, P, S, Cl,
Ar, K, Ca, Fe, Br, I.

The detailed physics reference is in `docs/physics/physics-engine.md`.

---

## What It Does Not Simulate Yet

- Emergent bonding from an energy surface (current bonding uses a distance
  threshold; EHT energy surface is on the roadmap)
- 3D coordinates (the engine is 2D with a z-restraint; full 3D is a later step)
- WebGPU renderer (Canvas 2D today; WebGPU for large atom counts is planned)
- Quantum tunnelling, emission spectra, photoelectric effect (long-term, needs
  a quantum solver)

The roadmap is in `docs/roadmap/` and the physics gap analysis is in
`docs/physics/physics-gaps.md`.

---

## The Paper Trail Goal

The CI hash suite (`npm run check:hashes`) runs every scene against every
physics preset and verifies the output byte-for-byte against committed golden
values. This is the foundation of the paper trail.

The longer-term goal is a human-readable experiment result format — a structured
report that captures the scene, the physics preset, the key observables (bonds
formed/broken, energy budget, temperature trajectory), and the state hash — that
can be committed to the repository and cited. A student or teacher should be able
to run an experiment, get a result document, and point to it in a git commit as
evidence that the simulation produced that outcome under those conditions, with
that version of the physics.

This runs entirely on GitHub's free tier. The CI suite already does the
deterministic replay; the result document format is the next step.

---

## Related Documents

| Document | What it covers |
| --- | --- |
| `docs/app-spec/EMBED_ENV_CONFIG.md` | URL scheme, toolbar presets, iframe postMessage API |
| `docs/curriculum/README.md` | 10-tier audience map, 100 user stories, readiness tags |
| `docs/physics/physics-engine.md` | Force field, integrator, parameter derivations |
| `docs/physics/physics-engine-roadmap.md` | Historical implementation sequence |
| `docs/physics/physics-gaps.md` | Known gaps between current engine and target chemistry |
| `docs/roadmap/physics-priorities.md` | Prioritised next steps |
| `docs/fidelity/` | Dated benchmark reports per physics preset |
| `.kiro/specs/` | Feature-level implementation specs (guided-labs, canvas-first-ui, etc.) |
