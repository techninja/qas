<p align="center"><img src="src/img/psilab-logo-512.png" width="180" alt="PsiLab logo" /></p>

# PsiLab

> Named for Ψ² — the Born rule probability density behind every orbital cloud.
> Interactive chemistry and physics, built for education.

An open-source, browser-based atomic simulation. Real chemistry, no scripted
animations — from a kid dragging hydrogen atoms together to watch them bond, to
a student exploring orbital theory and reaction energetics without needing a lab
or a textbook. Live at **[psilab.science](https://psilab.science)**.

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

### Live reload

The dev server streams `/_reload` (server-sent events) to every open page
(`src/utils/liveReload.js`). It sends a `hello` with its start time on each
connect, a `reload` when a file under `src/` changes, and a `: ping` every 25 s
so a proxy never cuts the stream as idle.

- On `localhost`, `127.0.0.1`, or `::1`, a change or a server restart reloads the page.
- On any other origin (a tablet over the LAN or a proxy), the page shows an
  "Updated · tap to reload" pill and reloads only when you tap it.
- A dropped stream never reloads the page; it reconnects with a 1–15 s backoff.
- `?live=auto` reloads by itself on any origin; `?live=off` opens no stream.

---

## Toolchain, Checks & Sweeps

### Toolchain

```bash
sh scripts/bootstrap.sh          # install every Required_Tool (add --ci for Playwright --with-deps)
npm run toolchain:doctor         # read-only: report each tool, its version, and its install command
npm run toolchain:install        # same installer as bootstrap.sh, without the Node check
```

`bootstrap.sh` needs Node.js ≥ 24 and exits 2 with an install hint if it is
missing or older. It then installs rustup, the pinned Rust toolchain, the wasm
target, `wasm-pack`, and Playwright Chromium. Doctor and bootstrap exit
1 when any tool is still missing.

Two Rust notes:

- rustup installs into `~/.cargo/bin`. Bootstrap and doctor print the line to
  add to your shell profile: `export PATH="$HOME/.cargo/bin:$PATH"`.
- `wasm-kernel/rust-toolchain.toml` pins the toolchain and there is no default
  toolchain, so run `cargo` commands from inside `wasm-kernel/`. rustup reads
  the file from the working directory, not from `--manifest-path`.

```bash
cd wasm-kernel
cargo build --release --features cli --bin qas_sim
./target/release/qas_sim knallgas 300 --spark     # one run
```

### Check_Command

```bash
npm run check                      # every stage
npm run check -- doctor node       # named stages plus the stages they depend on
npm run check -- --quick           # validate stage runs Gate_Tests only
npm run check -- --timeout 600     # per-stage timeout in seconds (default 2700)
```

Stages, in order: `doctor`, `wasm`, `cli`, `rust-test`, `spec`, `node`,
`browser`, `sweep` (Matrix_Sweep smoke run), `validate`. If `doctor` fails,
every other stage is skipped. The command exits non-zero when any stage fails
or is skipped.

Outputs (all under the gitignored `.check/`):

| File                   | Contents                                                    |
| ---------------------- | ----------------------------------------------------------- |
| `.check/report.json`   | Check_Report: per-stage status, duration, and output        |
| `.check/validate.json` | Validation_Suite results from the `validate` stage          |
| `.check/history.json`  | Target_Test results appended per run (promotion candidates) |

### Final checkpoint groups

`npm run check:final` is the exhaustive local final check. It sets the same
non-interactive deterministic environment as CI, then runs the toolchain
probe and every group below. The group commands are also useful on their own:

```bash
npm run check:static    # lint, format, types, audit, imports, generated tables
npm run check:size      # Size_Record and checkpoint File_Size_Gate
npm run check:node      # every Node test; add -- --shard 1/3 in CI only
npm run check:browser   # reproducible Wasm build and browser tests
npm run check:rust      # all non-hash Rust targets
npm run check:gates     # all 15 gates, sweep smoke, and every parity group
npm run check:hashes    # Golden_Test, Start_Hash_Test, Property 1, manifest
npm run check:final     # all groups, exhaustive and sequential
```

The `Spec Check` workflow calls these wrappers in bounded parallel jobs. Its
Rust integration, parity, and hash matrices replace the obsolete hour-long
`Full Spec Compliance` job. CI does not run either sequential aggregate. The
existing `npm run check` remains the local all-Target_Test command;
`npm run check:final` adds the final size, parity, and hash groups without
repeating that multi-hour target sweep. The machine-readable final size and
file-gate record is written to `.check/final/size-file-gate.json` and uploaded
by its CI job.

Every wrapper sets `CI=1`, `FORCE_COLOR=0`, `CARGO_TERM_COLOR=never`,
`CARGO_INCREMENTAL=0`, `TZ=UTC`, `LANG=C`, and `LC_ALL=C`. It clears ambient
QAS debug, binary, shard, seed, and golden-config selectors before applying an
explicit `--shard`. The isolated clearstack type child removes `CI` and
`FORCE_COLOR`, because clearstack otherwise relocates its jsconfig or parses
the colour setting as a diagnostic.

### Fidelity reports

```bash
npm run fidelity -- --item <item> --baseline baseline --candidate <preset>
# e.g. npm run fidelity -- --item bond_table --candidate bt-cl-na
```

Runs the baseline and candidate presets over the item's Realism_Metrics and
Baseline_Tests, then writes `docs/fidelity/<item>-<yyyymmdd>.md` plus a `.json`
sidecar. `--baseline` defaults to `baseline`.

Presets (from `wasm-kernel/src/physics/config.rs`): `baseline`,
`legacy-40a8639`, `report-055-025`, `lj-smooth`, `overcoord-inner`,
`backstop-r0half`, `conservative-bo`, `noble-wall`, `uff-geometric`, and the
bond-table candidates `bt-h-h`, `bt-o-p`, `bt-o-s`, `bt-f-f`, `bt-cl-na`,
`bt-cl-k`, `bt-cl-mg`, `bt-cl-ca`, `bt-br-br`, `bt-i-i`.

### Matrix sweeps

`npm run sweep` builds `qas_sim` once, runs one Matrix_Sweep over the cartesian
product of the given axes, and writes the rows to `.check/sweeps/`:

```bash
npm run sweep -- --matrix preset=baseline,conservative-bo,noble-wall \
  --matrix seed=+0..+5 --matrix bath=77,298,1000 \
  --matrix scene=knallgas --matrix frames=300
```

```
matrix cells=54 cap=512 blocks=1 threads=12
sweep: 54 cells, 54 rows, exit 0
  csv   .check/sweeps/matrix-20261122T181948Z.csv
  jsonl .check/sweeps/matrix-20261122T181948Z.jsonl
```

One `--matrix` also accepts several `axis=values` tokens:
`--matrix scene=knallgas seed=+0,+1 frames=50`.

Axes (an axis left out uses the scene's or preset's default):

| Axis     | Values                                                       |
| -------- | ------------------------------------------------------------ |
| `scene`  | Scene_Catalog id (`knallgas`, `h2_f2`, `methane_burn`, ...)  |
| `preset` | preset name (default `baseline`)                             |
| `seed`   | integer, `+k` offset from the catalog seed, `a..b`, `+a..+b` |
| `bath`   | K, ≥ 0                                                       |
| `gamma`  | fs⁻¹, ≥ 0                                                    |
| `morse`  | Morse scale, > 0                                             |
| `spark`  | ignition frame, `a..b`, or `off`                             |
| `photon` | kJ/mol, > 0                                                  |
| `frames` | integer ≥ 1, or `a..b`                                       |

Values are comma-separated; `a..b` ranges are inclusive integer ranges.

Sweep options:

| Option                            | Effect                                                                       |
| --------------------------------- | ---------------------------------------------------------------------------- |
| `--name <n>`                      | output name prefix (default: matrix file stem, else `matrix`)                |
| `--matrix-file <f>`               | read a Matrix_Spec JSON file instead of `--matrix`                           |
| `--max-cells <n>`                 | cell cap (default 512); a larger matrix exits 1 and names the count to pass  |
| `--dry-run`                       | print each cell (block, index, coordinates, resolved values) and run nothing |
| `--threads <n>`                   | worker threads (default: all cores)                                          |
| `--no-timing`                     | leave `frame_ms_*` empty so reruns compare byte-for-byte                     |
| `--detail output,atoms,bond_list` | add per-cell detail to the JSONL rows (JSONL only)                           |

Output paths are `.check/sweeps/<name>-<YYYYMMDDTHHMMSSZ>.csv` and `.jsonl`,
one row per cell. The CSV has the Cell_Coordinates (`i_block`, `i_scene`, ...),
the resolved axis values, and the metrics (`ke_ratio_*`, `t_*`, `etot_*`,
`state_hash`, `status`, and `bonds.*`/`formed.*`/`broken.*` counts). Sweeps run
from a spec object by other scripts (for example `npm run fidelity`) also write
the spec next to the rows as `<name>-<timestamp>.matrix.json`.

Matrix file format: a `name` and a list of `blocks`. Each block has an `id`,
an `axes` object mapping axis names to value arrays (numbers or strings such as
`"+0..+1"` or `"off"`), and optional `output` (qas_sim output flags such as
`events`, `bonds`, `molecules`), `detail`, and `obs_window: [from, to]`. The
cells of all blocks run in one sweep.

```json
{
  "name": "demo",
  "blocks": [
    {
      "id": "spark",
      "axes": {
        "scene": ["knallgas"],
        "seed": ["+0..+1"],
        "spark": ["off", 50],
        "frames": [200]
      },
      "output": ["events"],
      "detail": ["output"]
    },
    {
      "id": "cold",
      "axes": {
        "scene": ["knallgas"],
        "preset": ["baseline", "noble-wall"],
        "bath": [77],
        "frames": [100]
      }
    }
  ]
}
```

```bash
npm run sweep -- --matrix-file demo.json --dry-run   # 6 cells listed, nothing run
npm run sweep -- --matrix-file demo.json             # .check/sweeps/demo-<timestamp>.{csv,jsonl}
```

The Legacy_Sweeps flags still work unchanged. They take a JSON scene file and
print a TSV table to stdout:

```bash
cd wasm-kernel
./target/release/qas_sim tests/fixtures/legacy_water.json 200 --sweep
./target/release/qas_sim tests/fixtures/legacy_knallgas.json 200 --sweep-spark   # also --sweep-morse, --sweep-photon
```

### Performance budgets

With the dev server running on port 6342 (the harness never starts or stops
it), measure the canvas-first UI Performance_Budgets in headless Chromium:

```bash
node scripts/perf/simFps.js                     # all budgets, ~75 s
node scripts/perf/simFps.js --trials=20 --seconds=10 --headed
```

It reports render fps for the ~200-atom (`knallgas_3d`, ≥ 60 fps) and
~400-atom (`water_liquid`, ≥ 30 fps) reference scenes, Sim_Worker steps/s
with and without a slowed renderer (`--slow-render=50` ms busy-wait per
frame), and tap, drag and long-press latency. It prints the Reference_Device
(machine, OS, CPU, GPU, browser, viewport) and a budget table, writes the JSON
result to `.check/perf/simFps-<timestamp>.json` (or `--out=path`), and exits 1
when a budget fails. The Reference_Device, scenes, and pass rules are defined
in the canvas-first-ui design (`.kiro/specs/canvas-first-ui/design.md`,
"Performance budgets").

### Orbital_Gallery

A review contact sheet of the orbital clouds, drawn by the served sandbox
page (dev server on port 6342; it is never started or stopped):

```bash
node scripts/diag/orbitalGallery.js                       # ~35 s
node scripts/diag/orbitalGallery.js --renderers=canvas    # Canvas fallback only
```

It draws the single atoms H, C, N, O, F, Na, Cl, Ar and the molecules H₂,
H₂O, NH₃, CH₄, HF, NaCl, O₂, N₂ in all three Cloud_Modes (Combined, the
default, then Orbitals and Density) at 0.6 and 1.5 px/pm, with WebGPU
(`--enable-unsafe-webgpu --use-angle=metal`) and with the Canvas fallback
(`navigator.gpu` hidden). The sim is paused and each molecule is turned by a
fixed tilt so its lobes do not hide each other. Each sheet ends with a
size-comparison row: the eight atoms side by side at 0.38 px/pm, so diffuse
clouds (Na's 3s) and compact ones (F's 2p) compare at one zoom under the
per-atom display mapping. The row is drawn twice: with only the clouds, and
with the Size_Reference rings at ⟨r⟩ (with the grid, nucleus markers and
element labels of the canvas layer). It writes one labelled grid per mode and
renderer (`combined-webgpu.png`, `orbitals-webgpu.png`, …), the tiles,
`index.html` and `gallery.json` to `.check/orbital-gallery/` (or
`--out=path`). The tiles and sheets carry no run time, so a second run
writes byte-identical PNGs; the run time is in `index.html` and
`gallery.json`. It exits 1 when a renderer or tile is not what was asked for,
and 2 when the server is not reachable.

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
│   ├── atomSpawn.js        # spawnAtWorld — one atom at a world point (the Place tool)
│   ├── inspectorAtom.js    # Quark QCD canvas, atom partial + formal charge
│   ├── inspectorMolecule.js # Morse curve canvas, molecule net charge + |μ|
│   └── ui.js               # DOM sync — inspector, log, molecule panels
├── utils/
│   ├── matrixMath.js       # Jacobi diagonalization + Löwdin S^{-1/2}
│   ├── thermalDomain.js    # getThermalDomain + formatTempUnits
│   ├── bootStages.js       # Boot_Stage model of the Startup_Loader (order, timeout, Page_Ready)
│   └── audioSynth.js       # Web Audio procedural quantum sounds
├── pages/
│   └── sandbox/
│       ├── sandbox-view.js       # Page component + RAF loop
│       ├── sandboxBoot.js        # Startup_Loader controller: stages, Page_Ready, fade, Retry
│       ├── sandboxBootView.js    # Renders the stages, stage line and alert into the loader
│       ├── sandboxBootStyles.js  # The `styles` stage: stylesheets, Tailwind, fonts (3 s cap)
│       ├── sandboxBootReport.js  # The page's app/scene/frame reports and the initWasm hooks
│       └── sandboxEventsField.js # Pointer events, tap/drag, throw, molecule selection
├── router/
│   └── index.js            # app-router → sandbox-view
└── index.html              # Shell: importmap, Startup_Loader + its inline CSS, Tailwind, full QAS markup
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

| Feature                   | Status | Notes                                                                   |
| ------------------------- | ------ | ----------------------------------------------------------------------- |
| Verlet integration        | ✅     | Mass-weighted, isotope-aware                                            |
| Morse potential bonds     | ✅     | Real α, De, r₀ per bond type                                            |
| Pauling electronegativity | ✅     | Ionic %, charge transfer, dipoles                                       |
| Lennard-Jones vdW         | ✅     | ε, σ per element, Lorentz-Berthelot mixing                              |
| Coulomb ion forces        | ✅     | Charged pair attraction/repulsion                                       |
| Thermal bath              | ✅     | BEC → Cryo → Room → Pyrolysis → Plasma                                  |
| EHT orbital solver        | ✅     | Jacobi + Löwdin, runs every 5 steps on bonded cluster                   |
| EHT-driven splats         | ✅     | Splat radius + dot count from atomDensity                               |
| Bond midpoint glow        | ✅     | Opacity from EHT bond order magnitude                                   |
| Molecule selection        | ✅     | Tap=cluster, double-tap=atom, convex hull outline                       |
| Throw on release          | ✅     | Pointer velocity impulse, mass-weighted                                 |
| Element palette           | ✅     | The Place tool's palette: 16 elements, charge, a place-at-centre button |
| Wasm physics kernel       | ✅     | Rust/Wasm, CLI + browser identical physics                              |
| Rust scene catalog        | ✅     | All 11 scenes as SMILES recipes in scenes.rs, no xyz                    |
| Seed-deterministic layout | ✅     | grid_fill + pack_fill, same output CLI and browser                      |
| Validation suite          | ✅     | 11/11 passing, `npm run validate`                                       |
| Scripted reactions        | ⚠️     | Cutscenes, not emergent — Step 8                                        |
| Emergent bonding          | ⚠️     | Distance threshold — EHT energy surface in Step 5                       |
| 3D coordinates            | ❌     | Step 9                                                                  |
| Rust/Wasm kernel          | ✅     | Done                                                                    |
| WebGPU renderer           | ❌     | Step 7                                                                  |

---

## Elements

16 elements currently in simulation:

| Symbol | Name                 | Unlocks                             |
| ------ | -------------------- | ----------------------------------- |
| H, ²D  | Hydrogen / Deuterium | H₂, HF, H₂O, acids, isotope inertia |
| C      | Carbon               | CH₄, CO₂, organic chemistry         |
| N      | Nitrogen             | N₂, NH₃, Haber process              |
| O      | Oxygen               | H₂O, O₂, combustion, rust           |
| F      | Fluorine             | HF, NaF, strongest covalent bond    |
| Na     | Sodium               | NaCl, Na+H₂O displacement           |
| Mg     | Magnesium            | MgO bright combustion               |
| P      | Phosphorus           | ATP, DNA backbone                   |
| S      | Sulfur               | SO₂ acid rain, H₂S                  |
| Cl     | Chlorine             | HCl, NaCl, Cl₂                      |
| Ar     | Argon                | Noble gas vdW clustering            |
| K      | Potassium            | K+H₂O (more violent than Na)        |
| Ca     | Calcium              | CaCO₃ decomposition                 |
| Fe     | Iron                 | Rust, Haber catalyst                |
| Br     | Bromine              | HBr, flame retardants               |
| I      | Iodine               | I₂ sublimation, iodine clock        |

---

## Interaction

- **Place** — pick an element and charge in the palette, then tap empty space, Shift+click (mouse), or press "Place O at centre" (it names the chosen element)
- **Tap** a bonded molecule → selects whole cluster (dashed convex hull), drag throws it
- **Double-tap** an atom in a molecule → selects individual atom, drag stretches bonds
- **Tap** a lone atom → direct drag and throw
- **Bond Force slider** — tune Morse scale factor
- **Thermal Bath slider** — continuous temperature from BEC to Super Plasma

---

## Specification

See `docs/clearstack/` for the full Clearstack spec this project follows.

The application spec and design principles are in [docs/app-spec/APP_SPEC.md](docs/app-spec/APP_SPEC.md). The curriculum and audience map are in [docs/curriculum/README.md](docs/curriculum/README.md).

The physics references are in `docs/physics/`. Start with [physics-engine.md](docs/physics/physics-engine.md) for the force field and the integrator. [physics-subatomic-composition.md](docs/physics/physics-subatomic-composition.md) covers each atom's protons, neutrons and electrons, the nuclide tables and the composition clouds. [physics-subatomic-decay.md](docs/physics/physics-subatomic-decay.md) covers radioactive decay, the Decay_Clock, the particle transport and the energy ledger, and [physics-subatomic-capture.md](docs/physics/physics-subatomic-capture.md) covers neutron and proton capture, the Coulomb barrier and the particle tracks. [physics-subatomic-analysis.md](docs/physics/physics-subatomic-analysis.md) covers placing any element by its proton count, the Decay_Speed_Control, the superheavy α chain and the Radiation_Analysis panel, and [physics-subatomic-sound.md](docs/physics/physics-subatomic-sound.md) covers the radiation, decay and transmutation sounds and their review clips. [physics-subatomic-spectra.md](docs/physics/physics-subatomic-spectra.md) covers electronic spectra and photon interactions, and [physics-subatomic-xray.md](docs/physics/physics-subatomic-xray.md) covers electron stopping, characteristic lines, bremsstrahlung and the X-ray tube.

---

## License

Copyright (C) 2026–2027 techninja

This program is free software: you can redistribute it and/or modify it under
the terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version.

This program is distributed in the hope that it will be useful, but WITHOUT ANY
WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A
PARTICULAR PURPOSE. See the GNU General Public License for more details.

You should have received a copy of the GNU General Public License along with
this program. If not, see <https://www.gnu.org/licenses/>.
