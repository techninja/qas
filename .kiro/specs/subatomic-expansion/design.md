# Design Document

## Overview

This design turns a QAS atom into its contents — protons Z, neutrons N, electrons e — and builds the confirmed atomic and subatomic behaviours on top: radioactive decay with emitted particles, electronic excitation and emission spectra, the photoelectric effect, Compton scattering, and characteristic and bremsstrahlung X-rays. Every new process is opt-in per scene behind a Subatomic_Layer flag, deterministic through the existing counter-based Random_Streams, event-driven at frame boundaries, and surfaced through the canvas-first UI. While the flag is off, the kernel is byte-identical to the start of this feature.

The design follows the requirements. It reuses the kernel, parity, golden, and validation tooling of `.kiro/specs/physics-platform-buildout/` and `.kiro/specs/realism-expansion/`, and the UI of `.kiro/specs/canvas-first-ui/`. It supersedes the never-built composition/decay sketch of realism-expansion (that spec's Requirements 27–34 and design Components 11–15, parked at task 5.41 before its Phase C) and reuses the parts of that sketch that are already in the tree.

### Findings from the code that shape the design

Read before writing; these pin the design to what exists.

- **Atom layout.** `wasm-kernel/src/physics/types.rs` stores atoms in a flat `Vec<f64>` with `ATOM_STRIDE = 14`: x, y, z, vx, vy, vz, fx, fy, fz, mass (9), charge (10), epsilon (11), sigma (12), t_eff (13). `el_idx: Vec<usize>` holds the element index per slot; `N_ELEMENTS = 16`; `MAX_ATOMS = 512`. The element identity today is the element index plus the stored mass and charge — exactly the "stored as independent identity" the maintainer wants replaced.
- **Element tables.** `EL_SYMS = ["H","C","N","O","F","Na","Mg","P","S","Cl","Ar","K","Ca","Fe","Br","I"]` in `wasm-kernel/src/layout.rs` and the duplicated list in `wasm-kernel/src/bin/qas_sim/output.rs`; `EL_TABLE` (16 × 8 floats) and `el_mass` (16 masses) in `scenes.rs`/`layout.rs`; `src/data/elements*.js` mirror them with isotopes and `Z`. SMILES already parses isotope and charge brackets (`[2H]`, `[Na+]`) in `layout.rs::parse_smiles`, but the catalog has none today (a start-hash test asserts this).
- **Random_Streams exist.** `wasm-kernel/src/physics/rng.rs` is already built (realism task 1.6): `Stream { Decay = 1, Transfer = 2, Tunnel = 3, Particle = 4, Ignition = 5 }`, with `draw`, `uniform`, `normal`, `isotropic`, all pure functions of (seed, stream, frame, substep, slot, k), libm-only so native and wasm agree, with fixed reference values pinned in tests. `State.rng_seed` is set at scene load. This is the determinism spine; this spec reuses the `Decay` and `Particle` streams and adds `Excite` and `Xray` ids.
- **Frame pipeline.** `wasm-kernel/src/physics/integrator.rs::step_frame_inner` runs: reset counts → `apply_ignition_schedule` → `cell_list.rebuild_from` → `baoab_substeps` (the 6-substep BAOAB loop) → align → `apply_boundary` → `apply_plasma_break` → `compute_bond_list` → `decrement_cooldowns` → `frame_count += 1` → `update_obs` → `update_positions_cache`. Frame-boundary subatomic work slots in after `compute_bond_list` (bond orders available) and before `update_obs`, so the per-substep inner loop is untouched and the rare-event work runs once per frame.
- **Input channels.** `add_impulse(st, slot, dvx, dvy)` in `bonds.rs` applies a velocity impulse and books external work into `st.ext_work` (`OBS_EXT_WORK`). `inject_energy` and `inject_photolysis` (`ignition.rs`) already kick selected atoms and selected bonds. These are the momentum/energy coupling the radiation uses.
- **Ignition kinds.** `scenes.rs::Ignition` has `None`, `Thermal`, `Spark`, `Photolysis { frame, el_a, el_b, count, energy_kj }`, `ThermalPulse { start, frames, temp_k }`, applied through `SceneDef::fire_ignition` and `apply_ignition_schedule`. A radioactive-source and a beam are new ignition-like scene inputs in the same style.
- **State hash.** `wasm-kernel/src/bin/qas_sim/single.rs::state_hash` is FNV-1a over active slots' positions, velocities, then element ids. Backward compatibility (Req 1.2) means this hash is unchanged while the flag is off; the Decay_Log, Composition_Events, and particle buffer are compared separately in parity, not folded into this hash.
- **Snapshot protocol.** `src/sim/simProtocolLayout.js` has a 24-float header `H`, `OBS_LEN = 12`, a per-atom record `ATOM_STRIDE = 11` (id, el, mass, q, x, y, z, vx, vy, vz, formal), and `snapshotLen(nAtoms, nBonds, nTrans, nEvents)`. `simCoreSnapshot.js::snapshot` builds it from `get_atom_kinematics`, `get_atom_props`, `get_atom_formal`, `transitions_ptr`, `obs_ptr`. `simProtocolDecode.js` decodes. This is where composition and particle blocks attach, with a version bump.
- **Worker commands.** `simCoreSceneCmds.js::SCENE_COMMANDS` (init, clear, loadScene, addAtom, removeAtom, seedBond, setAngles, setBounds) and `simCoreControlCmds.js::CONTROL_COMMANDS` (drag, trap, impulse, bath, gamma, volume, config, spark, inject, pause, step, …) are the Command_Channel. New commands (`tickle`, `emitPhoton`, `emitElectron`, `source`, `irradiate`, `decayScale`) attach here. The CLI mirror is `wasm-kernel/src/bin/qas_sim/commands.rs` (`--commands`, with a `--tickle` sketch in the realism design).
- **Inspector already fakes nucleons.** `src/sim/inspectorAtom.js::renderQuarkInspector` draws protons/neutrons from `atom.neutrons`, and `atomManager.js`/`wasmBridgeEntities.js` derive `neutrons = round(mass) − Z` and `electrons = Z − charge` on the JS side today. This spec moves that identity into the kernel and feeds the Inspector from the Snapshot instead of deriving it on the main thread.
- **Toolbar contexts and audio channels.** `src/utils/toolbarContexts.js::CONTEXTS` lists Explore, Push/pull, Build (each with a tint and item list); `src/utils/audioChannels.js::CHANNELS` lists pad, formed, broken, clicks, strum, cue, noise, tool. Adding a Radiation context and a `geiger` channel follows those shapes exactly.
- **Perf, golden, parity.** `scripts/perf/perfBudgets.js::REFERENCE` sets the Reference_Device (headless Chromium, 1024×768, light = `knallgas_3d`, heavy = `water_liquid`, 60/30 fps with 5% tolerance → 57/28.5). `scripts/golden/capture-start.js` writes and `--check`s the Start_Hash_Manifest and already supports `--add-new` for new scenes/presets. `scripts/diag/parity-presets.js` and `scripts/parity/experiments.js` are the parity harness. `scripts/validate.js --gates-only` runs the 15 Gate_Tests.

### Research findings

Constants and sources for the Reference_Tables and the validation targets. Each is cited in the generated JSON and in `docs/`.

- **Nuclear decay.** Tritium ³H → ³He + e⁻ + ν̄, half-life 12.32 y (4500 ± 8 d), β⁻ Q = 18.59 keV, 100% to the ³He ground state ([NNDC ENSDF A = 3](https://www.nndc.bnl.gov/ensnds/3/He/beta_decay.pdf); [NIST, 4500 ± 8 d](https://pmc.ncbi.nlm.nih.gov/articles/PMC4877155/)). Half-lives, decay modes, branching ratios, Q-values, and emitted-particle energies for the committed Nuclides come from NUBASE2020/AME2020 and NNDC/ENSDF, fetched by the table build script. Content was rephrased for compliance with licensing restrictions.
- **X-rays (Moseley's law).** The Kα line energy follows E ≈ 13.6 eV·(Z − 1)²·(1/1² − 1/2²) = 10.2 eV·(Z − 1)², with screening ≈ 1 ([Moseley's law, Wikipedia](https://en.wikipedia.org/wiki/Moseley's_law); [HyperPhysics Moseley plot](https://hyperphysics.phy-astr.gsu.edu/hbasees/quantum/moseley.html)). Characteristic lines are cross-checked against the X-ray Data Booklet; Kβ scales similarly with a different screening. Content was rephrased for compliance with licensing restrictions.
- **Compton scattering.** The wavelength shift is Δλ = (h/m_e c)(1 − cos θ), with the electron Compton wavelength λ_C = h/(m_e c) = 2.42631 pm, independent of the incident wavelength, zero at 0° and 2λ_C at 180° ([Compton wavelength, Wikipedia](https://en.wikipedia.org/wiki/Compton_wavelength)). Content was rephrased for compliance with licensing restrictions.
- **Spectra.** Hydrogen lines come from the Rydberg formula 1/λ = R(1/n₁² − 1/n₂²) with R = 1.0967758×10⁷ m⁻¹; the Balmer series (n₁ = 2) gives Hα at 656 nm. Other elements' strong lines, including the sodium D doublet near 589 nm, come from [NIST ASD](https://physics.nist.gov/PhysRefData/Handbook/Tables/sodiumtable2.htm). Content was rephrased for compliance with licensing restrictions.
- **Photoelectric effect.** Emission occurs only above the threshold: K_max = hf − φ, with threshold frequency f₀ = φ/h; below f₀ no electron is emitted regardless of intensity ([OpenStax University Physics III §6.3](https://phys.libretexts.org/Bookshelves/University_Physics/University_Physics_(OpenStax)/University_Physics_III_-_Optics_and_Modern_Physics_(OpenStax)/06:_Photons_and_Matter_Waves/6.03:_Photoelectric_Effect)). Here φ is the atom's inner-shell binding energy. Content was rephrased for compliance with licensing restrictions.
- **Annihilation.** A stopped positron and an electron annihilate into two photons of 511 keV (the electron rest energy m_e c²) emitted back-to-back, conserving momentum.
- **Stopping power.** Charged-particle energy deposition uses illustrative ESTAR/ASTAR-style stopping tables (NIST) committed small; the magnitudes are labelled illustrative.

### Design decisions

- **D1. Opt-in per scene is the backbone (Req 1).** A `subatomic: bool` field on `SceneDef` and a `subatomic` field on `KernelConfig` gate every new process. `step_frame_inner` reads `st.subatomic` (set at scene load from the scene and preset) and, when false, calls no new code — the `if st.subatomic { subatomic_frame(st) }` block is the only insertion into the hot path. Existing scenes leave `subatomic` false, so `state_hash`, the Golden_Test, and the Start_Hash_Manifest are byte-identical (Property 1). New scenes set it true and get their own golden baselines and manifest cells via `capture-start.js --add-new`.
- **D2. Composition is the atom's identity (Req 2, 3).** `State.comp: Composition` with `z: Vec<u8>`, `n: Vec<i16>` (−1 = Natural), `ne: Vec<u8>`, plus a derived `nuclide: Vec<u16>` index (u16::MAX = stable/none) and an `unsupported: Vec<bool>` marker. `composition::derive(st, slot)` rewrites `el_idx`, the LJ columns `atoms[b+11..13]`, the reax columns, mass, and charge from the tables; it runs at scene load and after every Composition_Event, before the next force evaluation, with no allocation. Natural_Mode (`n = -1`) keeps the atom's start-of-feature mass, so a scene that does not set explicit N is bit-identical to today when the flag is off. This is the realism-expansion `Composition` sketch (its D11), implemented and extended with the `nuclide` and `unsupported` fields and wired to the UI.
- **D3. Element = f(Z), mass from the nuclide table, charge = Z − e (Req 2.2).** The element index is the position of Z in an extended `EL_SYMS`/`Z` map; mass is `mass_u + (e − Z)·m_e` for an explicit Nuclide (m_e = 5.48579909×10⁻⁴ u) and the Element_Table standard weight for Natural_Mode; net integer charge is Z − e, kept alongside the existing partial-charge model (`atoms[b+10]`), which continues to run. Chemistry re-evaluates by the new element because `derive` rewrites the force-field columns and `el_idx` before the next `accumulate_forces`.
- **D4. Unsupported elements get an inert fallback (Req 4).** The element set grows to cover the Nuclides this spec uses (at least He, Li, Be, B, Ne beyond the 16, in the style of realism D23). Any Z without a force-field row sets `unsupported[slot] = true` and uses an inert LJ-only interaction with the noble flag and no Morse bonds, so any Z a decay or a tickle can produce is representable and never panics (Property 5). The marker rides the Snapshot and labels the atom in the Inspector.
- **D5. Decay, particles, excitation, X-rays run once per frame (Req 6.2, 8.1, 21.5).** `subatomic_frame(st)` runs after `compute_bond_list`: drain pending Composition ops → `decay::step` → `particles::transport` and `particles::interact` → `excitation::step` → `xray::step`. Each draws from a Random_Stream keyed by (seed, stream, frame, 0, slot, k). No per-pair-per-substep work is added; rare events cost a per-atom or per-particle scan at the frame boundary, reusing `st.cell_list` for neighbour queries.
- **D6. Radiation is a separate capped SoA (Req 11).** `State.particles: Particles` is a preallocated structure-of-arrays (`kind: Vec<u8>`, `pos: Vec<f64>`, `dir: Vec<f64>`, `ke: Vec<f64>`, `len: Vec<f64>`), `MAX_PARTICLES = 512`, never resized after load. Photons and neutrinos are removed at creation or on escape (energy to the ledger); electrons, positrons, and alphas walk ballistic segments and deposit through the Impulse_Channel. Overflow drops new particles and counts them (Property 13). In v1 charged particles move ballistically (no field); a per-scene flag can enable a simple field later (Req 11.5).
- **D7. Coupling and closure through an energy ledger (Req 13).** An 8-column per-frame `Ledger` (atom KE, PE, particle KE, rest-mass, ionization, escaped, thermostat, external) extends the realism D15/D16 ledger. Every interaction moves energy between columns; a Composition edit is external work. The ledger closes within 1e-6 relative with no thermostat (Property 14), and momentum closes per event (Property 15). This reuses `add_impulse`'s external-work bookkeeping.
- **D8. Reference tables are generated from JSON with sources (Req 7).** `scripts/tables/subatomic/build.js` fetches NUBASE2020/AME2020/NNDC (nuclides), NIST ASD (spectra), and Moseley/X-ray-booklet values (Kα/Kβ), writes `reference/nuclides.subatomic.v1.json`, `reference/spectra.subatomic.v1.json`, `reference/xray.subatomic.v1.json`, `reference/stopping.subatomic.v1.json`, and the Rust includes `wasm-kernel/src/tables/{nuclides,spectra,xray,stopping}.inc`; `check.js` regenerates in memory and fails on any difference and on any entry missing a source or uncertainty. Tables stay small: only the Nuclides, lines, and energies a scene, tool, or target needs, plus decay daughters.
- **D9. Spectra and X-rays emit real photon particles (Req 14, 16).** The Excitation_Engine holds discrete levels (hydrogen exact from Rydberg, others from committed strong lines), absorbs a photon whose energy matches a gap within tolerance, and re-emits after a sampled lifetime; the Xray_Engine emits a characteristic Kα/Kβ photon when an inner-shell vacancy is filled and a bremsstrahlung photon when a free electron decelerates. Emitted photons are Radiation_Particles coloured by wavelength (visible) or by the non-visible palette (UV/X/γ). The Spectrum_Readout accumulates emitted wavelengths.
- **D10. UI follows the canvas-first patterns (Req 17, 18, 19, 5).** A Radiation Interaction_Context is appended to `toolbarContexts.js::CONTEXTS`; its tools (Photon_Source, Electron_Gun, Radioactive_Source, Geiger_Counter, Spectrometer) and the Irradiate action send frame-stamped Commands. Particles render on the Canvas_Renderer from the Snapshot; a `geiger` Mixer_Channel joins `audioChannels.js::CHANNELS`; the Inspector reads composition and stability from the Snapshot v2. Nothing calls the kernel on the main thread.
- **D11. Decay_Clock is a rate multiplier only (Req 9).** `st.decay_scale: f64` multiplies λ in the decay probability and nothing else, so a scene with no decaying atom is unchanged by it (Property 23). The UI and CLI show the factor next to every half-life and count.
- **D12. Coexistence with the parked realism-expansion physics.** Realism is frozen at its current `BASELINE`, parked before its Phase C (open gates G49, G50). This spec adds presets built on the current `BASELINE` (never editing it) with `subatomic: true`, and adds scenes with the flag on. It does not touch `leps_cons.rs`, the `leps`/`so-quench` items, or the parked gates, and it does not depend on folding any parked preset. The realism Random_Stream (`rng.rs`) and ledger sketch are reused as-is. If realism later resumes and folds its Phase C composition work, the two converge on the same `Composition` type; until then this spec owns composition behind its flag.

## Architecture

### Layering

```
                 Sandbox_UI (main thread)
   Inspector · Radiation toolbar · particle render · Spectrum_Readout · Geiger audio
                 │ Commands (frame-stamped)        ▲ Snapshots v2 (read-only)
                 ▼                                 │
                 Sim_Worker  ── steps ──▶  Wasm_Build  ─┐
                                                        │  same Rust source
   CLI_Harness (qas_sim, --commands/--tickle/--decay-scale)  ─┘
                 │
                 ▼
   Physics_Kernel step_frame_inner
     … baoab_substeps … compute_bond_list …
     if st.subatomic {  subatomic_frame(st):
        drain pending Composition ops
        decay::step        (Decay stream)
        particles::transport + interact   (Particle stream)
        excitation::step   (Excite stream)
        xray::step         (Xray stream)
        ledger::update
     }
     … update_obs … update_positions_cache
```

### Phase gating

- **Off (every existing scene).** `st.subatomic == false`. `subatomic_frame` is never called; `composition::derive` runs at load only to fill Natural_Mode metadata from `el_idx` (no change to mass, charge, forces, or the hash). `state_hash`, Golden_Test, Start_Hash_Test unchanged (Req 1).
- **On (new scenes and opted-in presets).** `st.subatomic == true`. The frame-boundary block runs. New scenes get their own golden baselines and manifest cells.

### Frame pipeline (kernel, additions in **bold**)

1. reset per-frame counts (events, qeq, **decay/particle/ledger counters**)
2. `apply_ignition_schedule`
3. `cell_list.rebuild_from`
4. `baoab_substeps` (unchanged inner loop)
5. `apply_alignment` (if `st.align`)
6. `apply_boundary`, `apply_plasma_break`
7. `compute_bond_list`
8. **`if st.subatomic { subatomic_frame(st) }`** — pending ops, decay, particles, excitation, xray, ledger; all at this one boundary, all drawing from Random_Streams keyed by `frame_count`
9. `decrement_cooldowns`
10. `frame_count += 1`
11. `update_obs` (extended Observables: decay counts, particle count, overflow)
12. `update_positions_cache`

## Components and Interfaces

### 1. Subatomic layer flag (Req 1)

- `scenes.rs`: `SceneDef` gains `subatomic: bool` (default false for every existing scene). `config.rs`: `KernelConfig` gains `subatomic: bool`. `State.subatomic` is set at scene load as `scene.subatomic || cfg.subatomic`.
- `step_frame_inner` wraps the new work in `if st.subatomic { … }`. `inactive_models`-style test (`wasm-kernel/tests/subatomic_inactive.rs`) asserts a flag-off run of every existing scene equals the start-of-feature hash and that the new buffers, present but unused, do not change output.
- As built (task 1.1):
  - *Locations.* The design's short names are the real files: `config.rs`, `types.rs` and `integrator.rs` are `wasm-kernel/src/physics/{config,types,integrator}.rs`, and `SceneDef` is in `wasm-kernel/src/scenes.rs`. The stub is the new `wasm-kernel/src/physics/subatomic.rs::subatomic_frame(st)`, empty, re-exported from `physics`. The block sits after `compute_bond_list` and before `decrement_cooldowns` (pipeline step 8).
  - *Fields.* `SceneDef.subatomic` is spelled `subatomic:false` in all 38 catalog literals and in the 8 test scenes under `wasm-kernel/tests/`; Rust has no default for a struct field, so each literal names it. `KernelConfig.subatomic` is `false` in the two fully spelled-out configs, `PRE_WF3` and `LEGACY_40A8639`, and every other preset inherits it through `..BASE`. No preset is added yet; the first `{ name, subatomic: true, ..BASELINE }` preset comes with the first opted-in scene. `State.subatomic` starts from `DEFAULT_CONFIG.subatomic` (false).
  - *When it is set.* At scene load (`load_scene_def_seeded`) it becomes `def.subatomic || cfg.subatomic`. A legacy JSON scene has no flag, so `load_legacy_scene` uses `cfg.subatomic` (Req 1.6). `wasm_init` and the emptied state after a failed `load_scene_checked` use `cfg.subatomic`. `set_config` does not change it: a preset switch takes effect at the next load, the way scenes are reloaded after a preset change today. This differs from `align`, which `set_config` resets.
  - *Switches.* `wasm_set_subatomic(on)` and `wasm_get_subatomic()` are in `lib.rs`. The CLI `--subatomic` (`args.rs`, `RunParams.subatomic`) turns the layer on in `single::build_state` after the load. Without the flag, the load's value stands. Both last until the next load. Matrix cells pass `subatomic: false`, so the scene and preset decide.
  - *Flag off.* The only addition to the frame is one `bool` test. `state_hash` (`bin/qas_sim/single.rs`) reads positions, velocities and `el_idx` only. The Snapshot is built in JS from `get_atom_kinematics`, `get_atom_props`, `get_atom_formal`, `transitions_ptr` and `obs_ptr`. Neither reads `State.subatomic`. No Random_Stream is drawn and nothing is allocated.
  - *Tests.* `wasm-kernel/tests/subatomic_flag.rs` checks that every scene and preset is off and loads off under `baseline` and `legacy-40a8639`, that a scene flag or a `{ subatomic: true, ..baseline }` preset turns the layer on at load, and that a run with the layer on and the stub empty equals the same run with it off. That comparison covers atoms, bonds, events, Observables and the state hash, every frame, on seven runs with a spark, a photolysis, a thermal pulse, a Charge_Model and the plasma break. `tests/alloc.rs` adds `subatomic_layer_on_steps_without_allocating`. `args.rs` tests `--subatomic` parsing, and `single.rs` tests that `--subatomic` sets the flag and leaves stdout, stderr and the probe unchanged. `src/sim/wasmSubatomic.test.js` tests the Wasm exports on the vendored build: every scene loads with its own flag, the setter lasts until the next load or `wasm_init`, and the on and off hashes match each other and `qas_sim` with and without `--subatomic`.
- As built (task 1.3):
  - *What already existed.* `tests/start_hashes.rs` (realism task 1.5) runs every Start_Hash_Manifest cell through the `qas_sim` binary and compares the state hash and the stdout SHA-256. It already runs by default in `cargo test --release --features cli` and takes about 1340 s on 12 cores. `tests/determinism.rs` replays the Golden_Test (34 `single` and 4 `legacy_sweep` entries) through the binary under `legacy-40a8639`. Both run without `--subatomic`, so they already cover Property 1's recorded outputs with the flag off. Three gaps remained: no test asserted that the layer was off in those runs, no recorded run exercised the plasma break (no scene's bath exceeds 3800 K, and no manifest cell or golden entry raises it), and no test pinned the legacy draws.
  - *Files.* `wasm-kernel/tests/subatomic_inactive.rs` holds the tests. `tests/support/layer_off.rs` replays a `qas_sim` single run in-process in the same order as `build_state` and `run_single_state`, with the layer explicitly off. It asserts that the scene and preset load the layer off, sets `st.subatomic = false`, and runs `LAYER_OFF_CHECKS` after the load and after every frame. That list is the extension point where later tasks add "this buffer stays at its load value" checks (composition, pending ops, ledger, Decay_Log, particles, levels, X-rays). `tests/support/legacy_draws.rs` ports the two legacy generators and holds the probes. The Golden_Test loader moved from `determinism.rs` to `tests/support/golden_manifest.rs`, which both files include. `tests/support/start_manifest.rs` gained `Cell.scene`, `Cell.seed_axis`, `Manifest.seeds` and `Manifest.rejected`.
  - *Property 1, default run.* The default run replays a stratified sample of 280 cells. It takes all 76 `legacy-40a8639` cells and all 76 `baseline` cells, plus one cell per seed axis for each of the other 64 presets, with the scene rotating so that every scene meets both seed axes. Any cell outside `allowed_changes` must match its hash, and cells inside it must still run with the layer checks passing. A proptest adds 8 random manifest cells per run. `rejected_cells_stay_rejected` checks that the 8 load rejections still fail with the recorded message. `golden_single_runs_reproduce_with_the_layer_off` replays the 34 `single` golden entries and compares `final_atoms` byte for byte, plus every stdout column except `spike` (which the CLI's spike detector computes) on every frame. `plasma_and_thermostat_heavy_runs_keep_their_start_hashes` pins 9 runs to hashes recorded with a `qas_sim` built from `git archive` of e4df627, the tree before task 1.1; the current tree gives the same hashes. Six of those runs use the plasma break (water_cluster and h2_f2 at 6000 K, knallgas_3d at 5000 K), and three use γ = 1/fs. Each is run under `baseline` and under `legacy-40a8639`, except `argon_liquid`, which runs under `baseline` only. A fold into `baseline` re-records those pins along with the manifest's `allowed_changes`.
  - *Property 1, full run.* `every_manifest_cell_reproduces_with_the_layer_off` is `#[ignore]` and runs with `cargo test --release --features cli --test subatomic_inactive -- --ignored`. It replayed all 5008 cells in 1351 s: 4946 match and 62 `baseline` cells differ as `allowed_changes` permits. The in-process replay costs as much as `start_hashes.rs`, which already runs every cell through the binary by default, so running both by default would add about 22 minutes for the same hashes. The default sample therefore runs in-process, and the full in-process set is opt-in. The in-process replay cannot produce the stdout SHA-256 (the molecules line is CLI output) or the 4 `legacy_sweep` entries (JSON scenes and sweep drivers are CLI-only). Those stay with `start_hashes.rs` and `determinism.rs`, which stay required.
  - *Property 2.* The thermostat and plasma-break draws are not Random_Streams. Each is reseeded on every use from frame counters, with a SplitMix64 finalizer `mix`. The thermostat O step uses `mix(f + 1 + si·6364136223846793005 + sub·1442695040888963407)` followed by three `types::normal` draws. The plasma break uses `mix(f·0x9e3779b97f4a7c15)` followed by one `xorshift64` draw per live bond-list entry, and a pair breaks below 0.35. Neither key reads `rng_seed`, the scene, or `State.subatomic`. The pinned values are the six xorshift states and the three normals (as bits) at three (frame, slot, substep) keys, and the first four plasma states at frames 0, 1, 299 and 1000. The states come from an independent BigInt port. Frame 0 seeds the plasma generator with 0, so every live bond breaks at frame 0 above 3800 K; this is a legacy quirk, pinned as is. Two probes read the draws back out of the running kernel. The thermostat probe uses lone, force-free atoms 3200 pm apart: their velocity after each frame must equal the port's bit for bit. The plasma probe predicts the hit atoms from the bond list before each frame and compares them with the atoms whose cooldown is 7 after the frame. Both probes run with the layer on and off, as unit tests and as 100-case proptests (any start frame, elements, bath and γ; any catalog scene, seed, and bath above 3800 K). The probes check the draws rather than trajectories, so they stay valid when later tasks make flag-on runs differ. They use `baseline` and `legacy-40a8639` because the `bo_dynamics` plasma break draws per BO pair, and those pairs are not visible before the frame.
  - *Runtime.* The default `subatomic_inactive` binary takes about 75 s, mostly the 280-cell sample on 12 cores. The probes and pins take about 3 s.
  - *Deviation.* The Property 1 proptest runs 8 cases, because each case is a full 300-frame run (about 2.7 core-seconds). That is below the Testing Strategy's 100-case minimum for kernel-state properties. The fixed 280-cell sample and the opt-in full set carry the coverage, as `inactive_models.rs` does with its 8-case proptest. The Property 2 proptests run 100 cases.

### 2. Composition model (Req 2, 3, 4)

```rust
// wasm-kernel/src/physics/composition.rs
pub struct Composition {
    pub z:  Vec<u8>,          // protons
    pub n:  Vec<i16>,         // neutrons; N_NATURAL (-1) = natural isotope
    pub ne: Vec<u8>,          // electrons
    pub nuclide:     Vec<u16>,  // index into Nuclide_Table, or NO_NUCLIDE
    pub unsupported: Vec<bool>, // Unsupported_Fallback marker
}
pub const N_NATURAL: i16 = -1;
pub const NO_NUCLIDE: u16 = u16::MAX;

pub fn derive(st: &mut State, slot: usize);          // rewrite el_idx, LJ, reax, mass, charge
pub enum Op { AddE, RemoveE, AddP, RemoveP, AddN, RemoveN }
pub enum CompError { NoNuclide, ZBelowOne, NNegative, NeNegative, BadSlot }
pub enum Cause { User, Ionization, Capture, Decay, Deposition }
pub fn apply_op(st: &mut State, slot: usize, op: Op, cause: Cause) -> Result<CompEvent, CompError>;
```

- **Load.** From `el_idx` and SMILES brackets (`[14C]`, `[Na+]`): Z from the element, N from an isotope label or `N_NATURAL`, e = Z − net charge (D9 formal-charge rule from realism). Mass: Natural keeps `atoms[b+9]`; explicit N uses `mass_u + (e − Z)·m_e`.
- **Derive.** Rewrites `el_idx` (element = f(Z)), LJ columns, reax columns, mass, net charge, `nuclide`, and `unsupported`. Runs at load and after each Composition_Event.
- **Operations.** Validation first; on error the state is unchanged and the code returned (Req 3.6). A mass change keeps momentum (v_new = v·m_old/m_new) and books the KE change as external work (Req 3.4). Each op writes a `CompEvent [frame, slot, z0, n0, ne0, z1, n1, ne1, cause, dE_kj]` into `st.comp_events[MAX_COMP_EVENTS = 128]`; overflow counted.
- **Pending ops.** `st.pending_ops` ring (64) filled by the CLI `--tickle <frame>:<slot>:<op>` and the wasm `wasm_tickle(slot, op)`; drained at step 8 for `frame ≤ frame_count` (Req 3.7, parity Req 6).
- **Unsupported.** `derive` sets `unsupported[slot]` when Z has no force-field row and uses the inert LJ-only fallback (noble flag, no Morse). `--atoms` prints `z n ne q nuclide`.
- As built (task 1.6):
  - *Files.* `wasm-kernel/src/physics/composition.rs` holds the model, `physics::composition` (not glob re-exported, so its names cannot clash with `physics::*`). `State.comp` is in `types.rs`. The SMILES labels are in `layout.rs`. The loaders are `scenes.rs::load_scene_def_seeded`, `bin/qas_sim.rs::load_legacy_scene` and `lib.rs::wasm_add_atom`. The `--atoms` columns are in `bin/qas_sim/output.rs`.
  - *Layout and allocation.* `Composition { z: Vec<u8>, n: Vec<i16>, ne: Vec<u8>, nuclide: Vec<u16>, unsupported: Vec<bool>, net: Vec<i16> }` holds `MAX_ATOMS` entries per field (OD1), about 4.6 KB. `N_NATURAL = -1` and `NO_NUCLIDE = u16::MAX`. `State::new` allocates it with every other per-slot buffer, and every scene load runs `State::new`, so the allocation happens at load whether the layer is on or off. Decision: always allocate, never hash. Req 5.1 puts Z, N and e for every atom in the Snapshot and the Inspector shows them for every scene, so the composition has to exist with the layer off. A layer-only allocation would also need a second code path in each loader. Nothing in the step loop reads `st.comp`. Neither `state_hash` nor the Snapshot reads it in this task; task 1.11 decides the Snapshot block.
  - *Deviations from the D2 sketch.* (1) `net` is a sixth field: the net charge Z − e that the partial-charge model already carries. `derive` shifts `atoms[b+10]` and `formal[slot]` by the difference between Z − e and `net`, so a derive with an unchanged e changes no charge, even after `assign_formal` has moved a fragment's Formal_Charge to its heaviest atom. (2) `nuclide` indexes any tabulated state, stable, radioactive or isomer, not only radioactive ones as "(u16::MAX = stable/none)" suggests, because `--atoms`, the Inspector and the mass lookups all need it. The Decay_Engine (task 3.2) must test `NUCLIDES[k].is_stable()`.
  - *Load (Natural_Mode metadata).* `init_natural(st, slot, net)` sets Z = `Z_OF_EL[el_idx]`, N = `N_NATURAL`, e = Z − net (clamped to 0…255), `unsupported = false`, `net = Z − e`, and `nuclide = natural_nuclide(Z, stored mass)`. That nuclide is the tabulated ground state with A = round(mass), else the most abundant isotope. So isotope_ch4's H stored at 2.0 is ²H (N = 1), Br at 79.904 is ⁷⁹Br, and every catalog atom resolves to a tabulated nuclide. It writes `st.comp` only: no atom column, element index, charge, Formal_Charge or table changes. The net charge depends on the loader:
    - The catalog loader calls `load_compositions` right after `qeq::assign_formal`. That uses `load_nets`, which keeps an integer partial charge on its own atom (Na⁺ +1, Ca²⁺ +2, a neutral atom 0) and gives the rest of each BO_Graph fragment's D9 Formal_Charge total to the fragment's heaviest atom with a fractional charge. Every fragment therefore keeps its D9 total: water 0, the O of hydronium +1, the O of hydroxide −1.
    - Deviation from plain D9: D9 alone puts a bonded rock-salt sheet's total of 0 on one Cl, which would make every nacl_dissolve_3d sheet ion neutral. With `load_nets`, each sheet Na is e = 10 and each Cl is e = 18.
    - The legacy JSON loader (`init_from_charges`) and `wasm_add_atom` run no Formal_Charge pass. They use `ion_charge` alone: an integer partial charge, else 0.
    - `wasm_set_charge` leaves the composition alone. The Composition_API (task 1.9) is the path that changes e.
  - *SMILES.* `parse_smiles` reads `[<A>?<symbol><charge>?]`: isotope digits; a symbol, two letters when that is an element, else one, from all 118 (`composition::SYMBOLS`); then the first `+`/`-` in the rest as `+`, `-`, `+2`, `++`. Hydrogen counts, chirality and classes are ignored. Each atom gets a `layout::Label { z, a, charge }`. `Molecule.labels`, `PackedScene.labels` and `place_molecule` carry it, and a bracket charge is the partial charge when the component gives none. A label *applies* when it has an isotope, a charge, or a Z with no Element_Table row. Such an atom gets its element index (`UNSUPPORTED_EL` for an Unsupported_Element), then `apply_label` (Z, N = A − Z, e = Z − bracket charge, then `derive`) in the atom loop, before the bonds and `assign_formal` see its mass. After `assign_formal`, a labelled atom without a bracket charge takes e from `load_nets` and is derived again if e changed. A bracket that starts with no element symbol keeps the old reading (element 0). Before this task `[Na+]` read as H, `[2H]` as plain H and `[Pb]` as H. `tests/catalog_smiles.rs` now also asserts that every catalog bracket symbol is in `EL_SYMS` and that no catalog atom carries a label that applies, so no catalog layout changes.
  - *Decision on labels and the layer.* Labels apply at load whether the layer is on or off, because a label is part of the scene definition: `[13C]` should not load two different molecules depending on the flag. This is the one place where `derive` runs with the layer off, and it runs only at load for a labelled SMILES atom. No catalog scene has one, and neither the Wasm API nor a legacy JSON scene carries SMILES, so every existing scene keeps its bytes.
  - *Derive rules as built.* `derive(st, slot)` reads `(z, n, ne)` and allocates nothing.
    - *Element.* `el_of_z(z)`. A Z without a row gets `UNSUPPORTED_EL` and the marker.
    - *LJ and reax columns.* `atoms[b+11]` (ε), `atoms[b+12]` (σ) and `reax[3·slot..+3]` come from that element's `st.el_table` row, the cells every loader reads. Verified against `layout.rs` and `scenes.rs`: `atoms[b+13]` is the local temperature, not an LJ column, so it is left alone. The UFF x1/D1 columns are read per element by `forces.rs::el_params`, so they follow `el_idx`.
    - *Mass, Natural_Mode.* The stored mass stays while the element is unchanged and supported. Otherwise the mass is `standard_mass(z)`: the Element_Table weight (`layout::el_mass`), else the most abundant tabulated isotope, else the longest-lived tabulated ground state, else `stability_a(z)`.
    - *Mass, explicit N.* `mass_u + (e − Z)·m_e` with m_e = 5.48579909065×10⁻⁴ u (CODATA 2018). An isomer the slot already holds for this (Z, N) is kept. A (Z, N) that is not tabulated takes Z + N u, labelled Illustrative.
    - *Charge.* Net charge Z − e. `atoms[b+10]` and `formal` shift by its change (D3).
    - *Morse seeds.* An element or marker change drops the slot's per-pair Morse seeds, which belong to the old element's bonds.
    - *Not done here.* `derive` does not touch velocities. The momentum-keeping rescale (Req 3.4) belongs to `apply_op`, and the recoil to the Decay_Engine. Angle terms keep their load-time k and r0 but are bond-order gated. For task 1.9: a Z change on a Natural_Mode atom gets the new element's standard weight. A stored isotope mass such as the 2.0 of isotope_ch4's D therefore does not survive an add-proton/remove-proton round trip, so `apply_op` should probably make N explicit (the nuclide's N) before a Z change.
  - *Unsupported_Fallback (D4).* The host is Ne (`UNSUPPORTED_EL = 20`): noble, maximum valence 0, every pair `PAIR_NONBONDING`, the Noble_Wall de = 0, so the atom gets LJ (and Coulomb when charged) only. Its parameters are Ne's row: lj_eps 0.1757 kJ/mol, lj_sig 154 pm, uffX1 324.3 pm, uffD1 0.1757 kJ/mol, reaxV = reaxKover = reaxCsat = 0.
    - *Why the whole host row.* Taking all of Ne's row keeps the two non-bonded sets consistent. A per-Z van der Waals radius would act only under `LegacyLB`, because `UffGeometric` reads x1/D1 by element index. The LJ size of an Unsupported_Element is therefore an Illustrative_Marker quantity.
    - *Masses.* Pb natural is ²⁰⁶Pb (the only tabulated Pb). Po natural is ²¹⁰Po, since Po has no primordial isotope. A Z with no tabulated nuclide takes A on the β-stability line, A = Z(1.98 + 0.0155·A^{2/3}) by fixed-point iteration (Illustrative; within 4 % of the standard weight for Al, Zn, Sn and Pb).
    - *Side effects.* Under a Charge_Model preset the atom uses Ne's charge parameters. The `--atoms` symbol column shows `Ne` for it, while `z` and `nuclide` name the real element.
    - *Restore (Req 4.4).* A later supported Z restores the element row and the standard weight.
  - *Electron configuration (Req 2.5).* `subshell_occupancy(ne)` fills `SUBSHELLS` in Madelung order to 2(2l + 1). `shell_occupancy(ne)` sums by n, and the Inspector and the Excitation_Engine are to read this one function. It is exact for the neutral ground state of all 21 Element_Table elements, because the first exceptions are Cr and Cu. For transition-metal cations, which really lose ns first, it is illustrative.
  - *`--atoms` decision.* The Golden_Test compares the `A` stderr lines byte for byte (`final_atoms`), and `start_hashes.rs` hashes stdout only. So the new columns appear only while `st.subatomic` is on, which covers `--subatomic` or a flag-on scene or preset. With the layer off the line is byte-identical. With it on, `print_atoms` appends `z n ne q nuclide unsupported`. The sixth column, the 0/1 Unsupported_Element marker, is an addition to the five in the task text (Req 4.2: tests can label the atom). N is the Natural_Mode nuclide's N when N is natural. `nuclide` is `<A>[m]<symbol>` (`2H`, `24mNa`, `206Pb`).
  - *Tests.*
    - `physics::composition` unit tests: the symbol tables agree with `EL_SYMS`, natural nuclides follow the stored mass, the stability line, Madelung shells, and `ion_charge`.
    - `layout::bracket_tests`: isotope, charge and symbol brackets parse, the old reading is kept for an unknown symbol, and a bracket charge is the partial charge.
    - `tests/composition_model.rs`: every catalog scene loads Natural_Mode compositions, the same load with the layer on and off, fragment totals equal D9, and isotopes stored as masses resolve. `derive` equals a direct load (all 21 elements, ¹³C, D⁺, Na⁺, Cl⁻) and the following 40 frames are bit-identical. Natural_Mode keeps the mass, explicit N gives the nuclide mass (²H, ³H, ²⁴ᵐNa, untabulated ¹⁵C), and the charge is Z − e. Unsupported Z (13, 14, 30, 50, 79, 82, 83, 84) is inert, marked and finite for 100 frames, then restorable. An element change drops Morse seeds. SMILES labels load their composition. Stepping leaves the composition at its load value with the layer on and off. A legacy JSON scene gets the `--atoms` columns only with `--subatomic`.
    - `single.rs`: `subatomic_flag_sets_the_layer_and_keeps_the_run` now checks that each layer-on `A` line is the layer-off line plus the six columns, and `atoms_print_the_composition_while_the_layer_is_on` covers isotope_ch4.
    - `tests/support/layer_off.rs` adds the `LAYER_OFF_CHECKS` entry `composition stays the Natural_Mode load`, and `run_layer_off` now also requires the whole composition to keep its load value after every frame.
  - *Wasm.* The kernel binary changed (State grows, and the loaders fill the composition). The rebuild (`node scripts/build-wasm.js`) gives `wasm_kernel_bg.wasm` sha256 `1b04259b…`, up from `57418210…` after task 1.4. It is uncommitted and has no new export; `get_composition` is task 1.11.
  - *Bit identity.* Logs are in `.check/subatomic-1.6/`.
    - `cargo test --release --features cli`: 514 passed, 0 failed, 19 ignored. `start_hashes.rs` took 1388 s, and the `subatomic_inactive` sample passed with the new composition check.
    - `capture-start.js --check`: 4946 cells identical, 62 `baseline` cells within `allowed_changes`, 8 load rejections unchanged.
    - `parity-presets.js baseline`: 38 scenes, 0 mismatched.
    - Gate_Tests: 15/15.
    - `scripts/test.js node`: 1147/1147. `scripts/test.js browser`: 216/216.
    - No golden file or manifest cell changed. No JS file changed.
- As built (task 1.9):
  - *Files.* The API is `wasm-kernel/src/physics/composition_api.rs` (`physics::composition_api`, not glob re-exported). `composition` re-exports `apply_op`, `Op`, `CompError`, `Cause`, `CompEvent` and `Origin`, so `composition::apply_op` is the design's path. `types.rs` adds the `State` fields `pending_ops: [PendingOp; 64]`, `n_pending`, `comp_events` (128 × 10 f64), `n_comp` and `comp_stats: CompStats { overflow, queue_full, stale }`. `Composition` gains `origin`. `subatomic_frame` calls `composition_api::drain`. CLI: `bin/qas_sim/args.rs` (`--tickle`), `commands.rs` (`Command::Tickle`, the `tickle` entry, `add_tickles`), `single.rs` (prints a rejection) and `output.rs` (`CE` lines). Wasm (`lib.rs`): `wasm_tickle` and `wasm_comp_events`; `wasm_set_subatomic` now goes through `composition_api::set_layer`, and `wasm_remove_atom` drops the slot's queued ops. Worker: `src/sim/simCoreCompCmds.js` (`tickle`, merged into the `simCore.js` command table), `simClient.tickle(id, op)` and `wasmBridgeCommands.js::wasmTickle(id, op)`.
  - *Ops and error codes.* `Op` codes 0–5 are +e, −e, +p, −p, +n, −n, spelled `+e -e +p -p +n -n` in the CLI, the Commands_File and the worker. `CompError` codes, which `wasm_tickle` returns (0 = queued):
    - 1 `badSlot`: the slot is out of range or not an active atom.
    - 2 `badOp`: the op code is outside 0–5.
    - 3 `zBelowOne`, 5 `nNegative`, 6 `neNegative`: Req 3.6.
    - 4 `zAboveMax`: Z would exceed `nuclides::max_z()` (84).
    - 7 `neOverflow`: e would exceed 255, the `Composition::ne` range.
    - 8 `noNuclide`: the new (Z, N) is not in the Nuclide_Table.
    - 9 `layerOff` and 10 `queueFull`: from `tickle` only.
    - *Beyond the sketch.* The design sketch listed five codes. The other five name cases it did not cover.
    - *Electron ops (decision).* The Nuclide_Table check applies to nucleon ops only. An electron op keeps (Z, N), so ionising an atom whose nucleus is untabulated (a SMILES `[15C]`) is allowed.
    - *No partial change.* `apply_op` validates before it writes anything, so an error changes nothing. The tests check every atom column, the composition, External_Work, the event log and the queue.
  - *Queue and drain order.* `tickle(st, slot, op)` validates the op against the slot's composition after its already-queued ops, then appends `(frame_count, slot, op)`. So two `+n` on ¹H queue ²H and then ³H, and a third is `noNuclide`. The drain runs first in `subatomic_frame`, at pipeline step 8 (after `compute_bond_list`, before `decrement_cooldowns` and the Observables). It clears the frame's event count and applies the due ops in queue order (FIFO) as `Cause::User`.
    - *Timing.* Every entry point enqueues at the frame boundary the existing Commands use: the CLI after f frames, before frame f+1 is stepped, and the worker in `applyDue`. The op stamped f therefore applies in the step from f to f+1, after that step's substeps, and the next frame's first force evaluation uses the new element. Req 3.7's "at the start of the stated frame" is read this way: the op is due at the start of frame f and applies at that frame's boundary block. That is the D5 placement, and it keeps `if st.subatomic` as the only insertion into the frame.
    - *Within one frame.* The CLI applies the Commands_File entries first, in file order, then the `--tickle` options in option order.
    - *Drops.* An op that is no longer valid when drained (its atom changed in between) is dropped and counted in `comp_stats.stale`. A full queue (64) drops the op and counts `queue_full`.
    - *While paused.* A queued op waits for the next step, so the worker shows it only after the next frame.
  - *Command file and worker (decision).* The Commands_File carries `{"atFrame": f, "type": "tickle", "slot": s, "op": "+n"}`, by slot like `impulse`, and `--tickle f:s:op` adds the same entry. A parity case can therefore carry a tickle in the file it already writes. The worker command is `{type: 'tickle', id, op}` by atom id, and it returns `'ok'` or the reason. `simClient.tickle` and `wasmTickle` are the page path for task 1.13. `scripts/parity/caseCommands.js` passes an unknown type to the CLI unchanged, but for the worker it strips `slot` and `atom` without adding `id`. Task 1.14 or 1.15 therefore needs a `tickle` branch in `cliCommand`, `workerCommand` and `wasmApply`, plus a generator. This task does not touch `scripts/parity/`.
  - *Momentum and External_Work.* A mass change multiplies (vx, vy, vz) by m_old/m_new, which keeps m·v to rounding. It adds ½m_new|v_new|² − ½m_old|v_old|² to `st.ext_work` over all three components (`add_impulse` books x and y only because it changes only those). `OBS_EXT_WORK` carries the work from that frame's `update_obs`. A Natural_Mode electron op keeps the stored mass (D3), so it moves no momentum and books no work. An explicit-N electron op changes the mass by m_e.
  - *Natural_Mode and round trips.* As task 1.6's note proposed, a nucleon op on a Natural_Mode atom first makes N explicit (the nuclide's N), so the atom takes the Nuclide_Table mass.
    - *Why more is needed.* Explicit N alone would break Req 3.8 for every catalog atom, because the stored mass is a standard weight (1.008 u for H, not ¹H's 1.00783 u).
    - *The origin record.* `Composition.origin` holds the (Z, N), nuclide, Natural_Mode flag and stored mass at the slot's first nucleon op. A later nucleon op that returns the slot to that (Z, N) restores the record and clears it: Natural_Mode with the stored mass, or the isomer index, so ²⁴ᵐNa + p − p gives ²⁴ᵐNa again rather than ²⁴Na.
    - *Result.* Add-then-remove, and remove-then-add, restore the whole composition and the mass bit for bit. External_Work comes back to rounding (≤ 1e-9 kJ/mol is tested on isotope_ch4, water_cluster, nacl_dissolve_3d and an isomer). The velocity comes back to within a few ulp, not bit for bit. A fractional partial charge comes back to rounding.
    - *Clearing.* The loaders (`init_natural`, `apply_label`) clear `origin`. The Decay_Engine (task 3.2) should clear it when a decay changes (Z, N), so that a later tickle does not restore a pre-decay state.
    - *Not restored.* A Z change drops the slot's Morse seeds (task 1.6), and the round trip does not bring them back. It restores the composition, not a seeded bond.
  - *Event layout.* A `st.comp_events` row is `[frame, slot, z0, n0, ne0, z1, n1, ne1, cause, dE_kj]` in f64 (`CE_*`), as sketched.
    - *Fields.* `frame` is the frame counter at the drain, which is the tickle's stamp. N is resolved (a Natural_Mode atom's nuclide N). `cause` is 0 user, 1 ionization, 2 capture, 3 decay or 4 deposition.
    - *Per frame.* The drain clears the buffer. An event past 128 is counted in `comp_stats.overflow`, and its op still applies.
    - *Readers.* `wasm_comp_events()` returns the last frame's rows. The CLI prints them as `CE` lines under `--events`, after the frame's `EV` lines and with the event's own frame (`EV` lines print the counter after the step).
    - *Layer off.* No event is ever written, so the `--events` output is unchanged.
  - *Energy change (deviation from Req 3.5).*
    - *Nucleon ops.* dE = (M_after − M_before ∓ m_p or m_n)·c², from the Nuclide_Table neutral-atom masses and the explicit-N mass formula. For a Natural_Mode atom, M_before is its nuclide's tabulated mass, not the stored standard weight. An add gives −S and a remove +S: ¹H + n gives −2224.57 keV and ²H + p → ³He gives −5493.5 keV. m_p, m_n and u·c² are CODATA 2018 values, converted to kJ/mol with `qeq::KJ_PER_EV`.
    - *Electron ops.* dE needs ionization energies and electron affinities, and no committed Reference_Table has them. This task adds none, so an electron op logs dE = NaN. NaN is a fixed bit pattern, so parity can still compare bits.
    - *Recommendation.* Add an Ionization_Table through the `scripts/tables/subatomic/` pipeline before task 3.1, since the ledger's ionization column and Req 12.5 need the same values. NIST ASD serves successive ionization energies with uncertainties and references as CSV (`https://physics.nist.gov/cgi-bin/ASD/ie.pl`). Electron affinities need a separate cited source.
  - *Layer off (decision).* A tickle while the Subatomic_Layer is off is rejected with `layerOff`, and nothing is queued.
    - *Why.* Neither the requirements nor the design say what should happen. Req 1.5 and D1 gate every new process behind the flag, and applying edits with the layer off would need a second drain point outside `subatomic_frame`. Rejecting keeps layer-off runs byte-identical.
    - *Turning the layer off.* `wasm_set_subatomic(false)` drops the queue and the frame's events.
    - *For task 1.13.* The Inspector shows composition for every scene, but its buttons can act only on a layer-on scene. It should disable them, or explain `layerOff`, while the layer is off.
  - *CLI.* `--tickle <frame>:<slot>:<op>` is repeatable, and a malformed value is an argument error. A rejected tickle changes nothing and prints `[tickle] frame <f> slot <s> <op>: <reason>` to stderr. So `--tickle` without `--subatomic` on an existing scene leaves stdout and the state hash as the plain run's. Matrix cells carry no commands, as before.
  - *Tests.*
    - `wasm-kernel/tests/composition_api.rs`, 7 tests:
      - each op changes its count, and the element, charge and mass follow, with dE checked against S_n(²H) and S_p(³He);
      - add-then-remove and remove-then-add over every slot and op of four scenes;
      - every error code changes nothing, through both `apply_op` and `tickle`, plus `badOp`, `layerOff` and `queueFull`;
      - m·v is kept and ΔKE is External_Work, through the direct and the queued path;
      - queue order, frame stamps, projection, stale drops and `forget_slot`, and two runs bit-identical;
      - event overflow is counted;
      - a layer-off run with tickles equals the run without.
    - `physics::composition_api` unit tests: codes and names, `target`, and the u·c² constant.
    - `tests/alloc.rs`: `composition_ops_apply_without_allocating`.
    - `tests/support/layer_off.rs`: the `LAYER_OFF_CHECKS` entry `no Composition op queued or applied`.
    - CLI unit tests: `args.rs` (`--tickle` parses and rejects malformed values), `commands.rs` (the `tickle` entry, `add_tickles` order, `apply` with the layer on and off) and `single.rs` (`--tickle 5:3:+p` gives one `CE` line with frame 5 and reads ³He from frame 6; with the layer off, the stdout and hash are the plain run's).
    - `src/sim/simCoreCompCmds.test.js`: the worker `tickle` by id, compared with the kernel loop by slot and with `qas_sim --subatomic --tickle`, which give the same state hash and events; rejections; layer off; `wasmTickle` posting one request.
    - No proptest: Property 4 is task 1.10 (`tests/composition_ops.rs`).
  - *Wasm.* Rebuilt with `node scripts/build-wasm.js`: `wasm_kernel_bg.wasm` sha256 `d85f1f85…`, up from `1b04259b…` after task 1.6. It is uncommitted, and the new exports are `wasm_tickle` and `wasm_comp_events`.
  - *Bit identity.* Logs are in `.check/subatomic-1.9/`.
    - `cargo test --release --features cli`: 529 passed, 0 failed, 19 ignored. `start_hashes.rs` took 1429 s, and the `subatomic_inactive` sample passed with the new layer-off check.
    - `capture-start.js --check`: 4946 cells identical, 62 `baseline` cells within `allowed_changes`, 8 load rejections unchanged.
    - `parity-presets.js baseline`: 38 scenes, 0 mismatched.
    - Gate_Tests: 15/15.
    - `scripts/test.js node`: 1151/1151. `scripts/test.js browser`: 216/216.
    - No golden file or manifest cell changed.

### 3. Random streams (Req 6)

`rng.rs` gains `Stream::Excite = 6` and `Stream::Xray = 7` (the enum already has Decay, Particle). All new draws use `rng::uniform`/`normal`/`isotropic` keyed by `(st.rng_seed, stream, st.frame_count, 0, slot, k)` at the frame boundary. No new state; the legacy thermostat and plasma generators are untouched (Property 8). A reference-value test pins the new stream ids.

- As built (task 1.2):
  - *Ids.* Ids 1–5 were taken (`Decay`, `Transfer`, `Tunnel`, `Particle`, `Ignition`), so `Excite = 6` and `Xray = 7` are used as designed. The only existing caller is `ignition.rs` (`Stream::Ignition`), and no code matches on `Stream`.
  - *Tests in `rng.rs`.* `stream_ids_are_fixed` asserts the discriminants 1–7. `subatomic_streams_have_fixed_reference_values` pins `draw` at (0, s, 0, 0, 0, 0), (42, s, 1000, 0, 17, 5) and (42, s, 1000, 0, 17, 6), plus `uniform` at the second key, for both new streams. The values come from the same Python integer script that reproduces the existing `Decay` and `Tunnel` pins, and those pins are unchanged. `no_collisions_over_a_small_key_grid` now covers all seven streams.
  - *Start hashes.* A plain `capture-start.js` rewrites the manifest from scratch, which would drop `allowed_changes`, so the confirmation ran `capture-start.js --check`: 4946 cells identical, 62 `baseline` cells differ as `allowed_changes` permits, and 8 load rejections are unchanged. No file under `wasm-kernel/tests/golden/` changed.
  - *Wasm.* The two new variants are never constructed, so a rebuild left every vendored file byte-identical (`wasm_kernel_bg.wasm` sha256 `e52d90f7…`).

### 4. Decay engine (Req 8, 9, 10)

```rust
// wasm-kernel/src/physics/decay.rs
pub fn step(st: &mut State);          // once per frame, Decay stream
pub struct DecayEvent { /* frame, sub, slot, z0, n0, z1, n1, mode, q_kev, n_particles, first */ }
pub enum Mode { Alpha, BetaMinus, BetaPlus, EC, Gamma }
```

- Per Nuclide at load: λ = ln 2 / t½; per frame p = −expm1(−λ · s · Δt_frame) with s = `st.decay_scale` and Δt_frame = N_SUB·DT.
- Per slot with `nuclide != NO_NUCLIDE`, in slot order: `u = uniform(seed, Decay, frame, 0, slot, 0)`; if `u < p`, pick the mode by cumulative branch (k = 1), the level (k = 2), then apply.
- **Apply.** New (Z, N) from the mode; emit the mode's particles into `st.particles`; write a `DecayEvent` into `st.decay_log[MAX_DECAY_LOG = 256]` (overflow counted). α: two-body recoil, isotropic from k = 3,4; the He nucleus becomes a He atom once it captures two electrons (capture interaction). β⁻/β⁺: electron/positron energy from the Nuclide_Table CDF (k = 5), isotropic direction (k = 6,7); the neutrino balance closes energy and momentum (Req 10). EC: n_e − 1, neutrino only. γ: photon of the level energy, recoil on the atom.
- Conservation (baryon, charge, momentum, energy) holds by construction (Properties 11). `--decay-scale <s>` and `--events` on the CLI; `wasm_set_decay_scale`, `wasm_decay_log` exports.

### 5. Particle system and transport (Req 11, 12, 13)

```rust
// wasm-kernel/src/physics/particles.rs
pub struct Particles { pub kind: Vec<u8>, pub pos: Vec<f64>, pub dir: Vec<f64>,
                       pub ke: Vec<f64>, pub len: Vec<f64>, pub n: usize }
pub const MAX_PARTICLES: usize = 512;
pub enum Kind { Photon, Electron, Positron, Alpha }
pub fn spawn(st: &mut State, kind: Kind, pos: [f64;3], dir: [f64;3], ke: f64);  // drops + counts on overflow
pub fn transport(st: &mut State);     // ballistic move + escape
pub fn interact(st: &mut State);      // frame-boundary cross sections
```

- **Transport.** Photons/neutrinos resolved at creation or escape (energy to the ledger `escaped`). Charged particles walk 25 pm segments, wrapping periodically, up to `max_path_pm`. v1 is field-free (Req 11.5); a per-scene field flag is a later option.
- **Interactions (frame boundary, illustrative cross sections, D-table magnitudes labelled illustrative):**
  - *Photoabsorption / photoelectric:* a photon at an atom with binding energy B < E_photon is absorbed and an electron of KE = E_photon − B is emitted; below threshold nothing happens (Property 17).
  - *Compton:* sample θ; shift the photon wavelength by Δλ = λ_C(1 − cos θ), λ_C = 2.42631 pm; recoil to an electron (Property 18).
  - *Ionisation by a charged particle:* deposit energy within a stated radius; ionise through `apply_op(.., Ionization)` when the deposit exceeds the atom's IE; remainder to atom KE up to a per-atom cap, excess stays with the particle.
  - *Electron capture:* a slow electron reaching a binding ion adds one electron through `apply_op(.., Capture)`.
  - *Pair annihilation:* a stopped positron and an electron emit two 511 keV photons with opposite momenta (Property 19).
- All momentum/energy transfer goes through the Impulse_Channel; the ledger closes (Properties 14, 15); a finiteness check sets an error code if any value is non-finite (Property 16).

### 6. Energy ledger (Req 13)

`wasm-kernel/src/physics/ledger.rs`: `[atom_ke, pe, particle_ke, rest_mass, ionization, escaped, thermostat, external]` kJ/mol per frame (extends realism D16). `rest_mass` tracks Σ atom masses·c² relative to frame 0 plus particle rest masses. The Observables gain `ledger_sum` and `ledger_drift_max`.

### 7. Excitation engine and spectra (Req 14, 15)

```rust
// wasm-kernel/src/physics/excitation.rs
pub fn step(st: &mut State);   // absorption, spontaneous emission, thermal excitation
```

- Discrete levels per element from the Spectral_Table; hydrogen from the Rydberg formula. An atom tracks its current level in `st.comp`-adjacent `level: Vec<u8>` and `level_timer: Vec<f32>`.
- **Absorption.** A photon whose energy matches a gap within tolerance raises the atom and removes the photon.
- **Spontaneous emission.** An excited atom decays after a sampled lifetime (Excite stream) and emits a photon of the transition energy; visible photons coloured by wavelength.
- **Thermal/collisional excitation.** At high local temperature, an atom is excited with a temperature-dependent probability drawn at the frame boundary; sodium relaxes near 589 nm. The rate is an Illustrative_Marker.
- **Spectrum_Readout.** The kernel exposes an emission histogram (wavelength bins) or the UI accumulates emitted-photon wavelengths from the Snapshot; the Spectrometer tool opens it.

### 8. X-ray engine (Req 16)

```rust
// wasm-kernel/src/physics/xray.rs
pub fn step(st: &mut State);   // characteristic + bremsstrahlung emission
```

- **Characteristic.** When an inner-shell vacancy (from photoelectric or electron-impact ionisation) is filled, emit a Kα or Kβ photon of the Xray_Table energy (Moseley E_Kα ≈ 10.2 eV·(Z−1)², or tabulated).
- **Bremsstrahlung.** A free electron decelerating near an atom emits a photon with energy sampled from a continuum up to the electron's KE (Xray stream).
- The X-ray-tube scene (electron beam onto a target) feeds the Spectrometer, which shows the continuum plus the lines.

### 9. Snapshot v2 and worker commands (Req 5, 17)

- `simProtocolLayout.js`: bump a header version field; add a per-atom composition block `[z, n, ne, netCharge, flags]` (flags bit 0 = unsupported, bit 1 = radioactive) and a Radiation_Particle block `[kind, x, y, z, ke]`; extend `snapshotLen`. `simCoreSnapshot.js` writes them from new exports (`get_composition`, `get_particles`); `simProtocolDecode.js` decodes; a version-1 Snapshot still decodes with no composition/particle fields (Req 5.2).
- Worker commands (`simCoreControlCmds.js`): `tickle` (`simClient.tickle(id, op)`), `decayScale`, `emitPhoton`, `emitElectron`, `source` (place/mark a Nuclide), `irradiate`. CLI mirror in `commands.rs` with `--tickle`, `--decay-scale`, and a `--beam`/`--source` scene input, applied at frame start (parity Req 6).
- As built (task 1.11):
  - *Files.* Kernel: `wasm-kernel/src/physics/composition.rs` gains `snapshot_rows`, `snapshot_row`, `snapshot_flags`, `SNAP_COMP_STRIDE` and the `SNAP_*` flag bits. `lib.rs::get_composition()` returns `snapshot_rows`. JS: `src/sim/simProtocolLayout.js` (layout), `simCoreSnapshot.js` (writer), `simProtocolDecode.js` (decoder), with the `simProtocol.js` header comment updated.
  - *Layout v2.* All values are float64, and `HEADER_LEN` stays 24.
    - *Header.* `H.VERSION = 20` holds 2 (`VERSION`). `H.N_PARTICLES = 21` holds 0 until Phase B. Index 19 (`PAD`) and 22–23 stay free.
    - *Blocks.* The order is header, Observables (12), atoms (`ATOM_STRIDE` 11, unchanged), bonds (5), Transition_Pairs (3), events (3), then the composition block, then the Radiation_Particle block.
    - *Composition block.* It starts at `snapshotLenV1(nAtoms, nBonds, nTrans, nEvents)` and holds `nAtoms × COMP_STRIDE` (5) values. Record k belongs to atom record k. `COMP_F` is `{ Z: 0, N: 1, NE: 2, NET: 3, FLAGS: 4 }`.
    - *Particle block.* It follows the composition block and holds `N_PARTICLES × PARTICLE_STRIDE` (5) values, `[kind, x, y, z, ke]`. It is empty for now.
    - *Lengths.* `snapshotLen(nAtoms, nBonds, nTrans, nEvents, nParticles = 0)` is the v2 length. The new `snapshotLenV1(…)` is the v1 length, which equals the length of the v2 prefix.
  - *Fields.* `n` is resolved. For a Natural_Mode atom it is the nuclide's N, or round(mass) − Z when the nuclide is not tabulated. This is the same N that `--atoms` and the `CE` lines print. `net` is the integer Z − e. The partial charge stays in `ATOM_F.Q` and the Formal_Charge in `ATOM_F.FORMAL`.
  - *Flag bits.* The values are the same in `COMP_FLAG` (JS) and `SNAP_*` (Rust):
    - 1 `UNSUPPORTED`: the Req 4.2 marker.
    - 2 `NATURAL`: Natural_Mode.
    - 4 `RADIOACTIVE`: the nuclide is tabulated and `!is_stable()`.
    - 8 `ISOMER`: the nuclide is an isomer.
    - 16 `UNTABULATED`: the nuclide is `NO_NUCLIDE`.
  - *Deviation: flag bits.* The sketch above had bit 0 unsupported and bit 1 radioactive. The task added the Natural_Mode bit, and it takes bit 1, so radioactive moves to bit 2. `ISOMER` lets the Inspector (task 1.13) write ²⁴ᵐNa from Z, N and the flags. `UNTABULATED` keeps it from calling a (Z, N) outside the table "stable". Without these two bits the Inspector would have to read the nuclide index.
  - *Decision: a separate block, not a longer atom record.* The Data Models sketch appends the five fields to the atom record. Instead, `ATOM_STRIDE` stays 11 and the block follows the events.
    - *Why.* About 20 consumers and test fixtures index atom records with `ATOM_STRIDE`. A longer record would give `atoms` a stride that depends on the version, so a v1 snapshot would no longer decode for those readers.
    - *Result.* The v1 layout is a prefix of the v2 layout. A v1 reader decodes a v2 snapshot correctly, and `atoms` keeps stride 11 in both versions.
  - *v1 path (Req 5.2).* `snapshotVersion(buf)` returns `H.VERSION` when it is ≥ 2, and 1 otherwise. A v1 writer never wrote index 20, and a new buffer is zero there.
    - *v1 decode.* Every field keeps its v1 name and meaning. It adds `version: 1`, `comp: null`, `particles: null` and `nParticles: 0`.
    - *v2 decode.* `comp` and `particles` are subarray views, like the other blocks. A later version that only appends blocks still decodes its v2 part.
    - *Writer.* The worker writes `VERSION` and `N_PARTICLES` into every header, because triple-buffer slots are reused.
  - *Write cost (decision).* The composition is read and written for every snapshot.
    - *Measurement.* `.check/subatomic-1.11/compCost.mjs` ran the vendored build in node with the layer off.
      - knallgas_3d (192 atoms): `get_composition` takes 2.9 µs and the block write 0.14 µs, in a 15.2 µs snapshot build.
      - water_liquid (384 atoms): 6.1 µs and 0.20 µs, in a 25.6 µs build.
      - At the 60 Hz publish rate that is 0.18 and 0.38 ms per second of worker time. One `step_frame` takes 6.2 and 65.7 ms in node.
    - *Cache rejected.* A per-epoch cache with a change counter would save at most 6 µs per snapshot. It would need a counter bump at every change to the composition or to the active-slot order: each loader, `wasm_add_atom`, `wasm_remove_atom`, `derive` and `apply_op`, and later the Decay_Engine and capture. A missed bump would show a stale composition.
    - *Main thread.* Decoding adds two subarray views and does no per-atom work.
  - *Perf (Req 18 in canvas-first-ui).* `node --import ./.check/cfui-14.1/noReload.mjs scripts/perf/simFps.js` was run before the change (`simFps-before.out`) and twice after it (`simFps-after.out`, `-after-2.out`).

    | Budget | Before | After (run 1 / run 2) |
    | --- | --- | --- |
    | knallgas_3d render | 59.0 fps | 59.1 / 59.0 fps |
    | water_liquid render | 31.7 fps | 31.1 / 32.0 fps |
    | Sim isolation at 1× | 0.2 % | 0.0 / 0.3 % |
    | Sim isolation at max speed | 2.0 % (180.5 steps/s) | 3.5 / 2.0 % (180 steps/s) |
    | Selection, tap → drawn | 1 frame | 1 / 1 frame |
    | Trap Command posted | 2.7 ms | 1.6 / 1.8 ms |
    | Slingshot aim | 1 frame | 1 / 1 frame |
    | Trap, drag → drawn with the Trap applied | 1 frame (pass) | 2 / 2 frames (fail) |

    - *The Trap budget.* It is the median over 10 trials of a quantity that is 1, 2 or 3 frames, and on this machine it lands near 1.5 frames whatever the build does.
      - Before this feature, `.check/cfui-14.1/simFps.json` already failed it at 2 frames (4 of 10 trials at 1 frame).
      - A matched test ran 30 trials each: twice with the composition read replaced by a zero block (`simFps-ab-stub*.out`), and once with the real read (`simFps-ab-real.out`). The share of 1-frame trials was 47 % and 40 % with the stub, and 50 % with the read (1.5 frames, fail). `trap-latency-summary.out` lists every run.
      - So the 8-of-10 "before" run was the lucky draw. The change does not move this budget. Making the budget stable is a canvas-first-ui matter and was not touched here.
  - *Buffer sizing.* The triple buffer is not sized from `MAX_ATOMS`. `simWorkerPublish.js` allocates max(4096, 2·len) f64 per slot, and when a snapshot is longer it allocates a new buffer and posts it.
    - *Reference scenes.* v2 adds 5 f64 per atom: knallgas_3d goes from 2628 to 3588 f64 and water_liquid from 5540 to 7460.
    - *Limit.* At `MAX_ATOMS` 512, `MAX_BONDS` 1024, 512 Transition_Pairs and 256 events, a v2 snapshot is 15 652 f64 (122 KiB per slot; v1 was 13 092). With a future 512-particle block it would be 18 212 f64 (142 KiB).
  - *Consumers checked.* No consumer reads past the events block, so none changed:
    - `wasmBridgeMirror.js`: atoms, bonds, events, Observables, Transition_Pairs, box and scalars, mirrored into SimState. The renderer and the Inspector read SimState.
    - `audioSnapshot.js` with `audioEvents*.js`, `audioSpecies.js` and `audioStrumGate.js`: atoms, bonds, events and Observables.
    - `simClient.latest` (the epoch) and `scripts/perf/perfProbe.js` (`cmdSeq`).
    - `scripts/diag/audioClipsScenes.js` and `audioClipsRender.js` record and decode snapshots in process, and nothing hashes their bytes.
    - `scripts/parity/*` and `scripts/diag/parity-presets.js` compare kernel state hashes and Product_Counts, not snapshot bytes, so no snapshot bit needs a parity extension in this task.
    - The tests that build 11-value atom records (the splat, cloud-label and pointer tests).
  - *Existing test change.* `simProtocol.test.js` "decode splits header, Observables and records" built its fixture with `snapshotLen` and wrote the event kind at `len − 1`. The fixture writes no version, so it is a v1 snapshot, and it now takes `snapshotLenV1`. Its assertions are unchanged.
  - *Tests.*
    - `wasm-kernel/tests/composition_model.rs::snapshot_rows_carry_the_composition` covers:
      - isotope_ch4, including the two D atoms (N = 1, Natural_Mode);
      - every slot of nacl_dissolve_3d, with Na⁺ as `[11, 12, 10, 1, 2]` and Cl⁻ as `[17, 18, 18, −1, 2]`;
      - explicit D⁺, ³H (radioactive), ¹⁵C (untabulated), ²⁴ᵐNa (radioactive and isomer), ²⁰⁶Pb²⁺ (unsupported) and natural Po (unsupported, natural and radioactive, N = 126).
    - `src/sim/simCoreSnapshotComp.test.js` runs on the vendored Wasm build:
      - a round trip through the worker core and `decodeSnapshot` for the D atoms of isotope_ch4 and the Na⁺ and Cl⁻ of mol_nacl, where the block equals `get_composition()` and the partial charges stay in the atom records;
      - D + p giving ³He⁺ in the next snapshot, then + n − p giving tritium with the radioactive bit;
      - after `removeAtom` and `addAtom` reorder the kernel slots, each record still belongs to its atom, and a slot published through the SharedArrayBuffer triple buffer decodes the same.
    - `src/sim/simProtocol.test.js` adds two tests:
      - a hand-built v2 snapshot with 3 particles decodes the composition and particle blocks after the events;
      - its v1 prefix, with the version field 0 or 1, decodes every v1 field equal to the v2 decode, with `comp` and `particles` null.
    - The Property 8 property test stays task 1.12.
  - *Wasm.* Rebuilt with `node scripts/build-wasm.js`: `wasm_kernel_bg.wasm` sha256 `5147199c…`, up from `d85f1f85…` after task 1.9. It is uncommitted. The new export is `get_composition`.
  - *Bit identity.* Logs are in `.check/subatomic-1.11/`.
    - `cargo test --release --features cli`: 530 passed, 0 failed, 19 ignored. `start_hashes.rs` took 1425 s.
    - `capture-start.js --check`: 4946 cells identical, 62 `baseline` cells within `allowed_changes`, 8 load rejections unchanged.
    - `parity-presets.js baseline`: 38 scenes, 0 mismatched.
    - Gate_Tests: 15/15.
    - `scripts/test.js node`: 1156/1156. `scripts/test.js browser`: 216/216.
    - Live check (`.check/subatomic-1.11/live.mjs` on `/sandbox` with the noReload hook): knallgas_3d and water_liquid load with no page error. `bridge.client.latest()` returns version 2 over the SharedArrayBuffer transport, with a 960 or 1920 f64 block. Every record's Z matches its element, with N ≥ 0, net = Z − e, and the Natural_Mode flag set.
    - No golden file or manifest cell changed.
  - *For later tasks.*
    - Task 1.13: the Inspector reads `snap.comp` at the atom's record index. It gets the nuclide symbol from Z, A = Z + N and `ISOMER`, and stability from `RADIOACTIVE` and `UNTABULATED`. The half-life and decay modes are not in the snapshot; 1.13 decides between a page-side copy of `reference/nuclides.subatomic.v1.json` and a further field.
    - Task 1.14: parity can compare `get_composition()` rows with the `--atoms --subatomic` columns `z n ne q`.
    - Phase B: it sets `H.N_PARTICLES` and writes the particle block from `get_particles`.
- As built (task 1.13):
  - *Where the Inspector is.* It is the `#panelInspector` Floating_Panel in `src/index.html` (canvas-first-ui task 9.5), which shows the Selection's molecule and its marked atom together. `inspectorPanel.js::renderSelectionInspector` renders it about 10 times a second from `inspectorMolecule.js::renderInspectors`, and only when the view key changes. The task's file names are current. New sibling modules keep every file under 150 lines:
    - pure: `src/sim/nuclideFormat.js` (symbols, superscripts, decay text), `src/sim/shellConfig.js` (electron configuration), `src/sim/inspectorComp.js` (display fields and rejection reasons);
    - DOM: `src/sim/inspectorCompPanel.js` (the section and the atom card) and `src/sim/inspectorCompButtons.js` (the six buttons);
    - page bridge: `src/sim/wasmBridgeComp.js` (the layer switch) and `src/pages/sandbox/sandboxSubatomicToggle.js` (the drawer box);
    - style: `src/styles/inspector-comp.css`, imported from `components.css`.
  - *Mirror.* `wasmBridgeMirror.js` copies composition record k into `atom.comp = { z, n, ne, net, flags }`. It updates the object in place, so nothing is allocated per snapshot, and sets it to null for a v1 snapshot. It also copies:
    - the record's kernel mass into `atom.mass` on every snapshot, because a tickle changes the kernel mass (every existing scene keeps the value `newAtom` gave it);
    - `SimState.subatomic` and `SimState.cmdSeq`.
    - `atom.symbol` stays the load-time page element, because the renderer and other modules index `ELEMENTS[atom.symbol]` and kernel indices 16–20 have no page row. The Inspector card, the bar summary (`inspectorSelection.js`) and the quark canvas take the element from Z instead. `viewKey` includes the composition, so a change re-renders the panel within one 10 Hz tick.
  - *Layer state on the page.* The header field `H.SUBATOMIC = 22` holds `wasm_get_subatomic()` and is written into every snapshot. It decodes as `snap.subatomic`, which is false for a v1 snapshot or a writer from before this task. `VERSION` stays 2.
  - *Display and wording.* The section, titled "Composition", has a stability badge, a nuclide line with the net charge, three cells (p⁺, n⁰, e⁻), each with its count and − / + buttons, and a status line.
    - *Nuclide.* Superscript A, plus ᵐ when the `ISOMER` bit is set, then the symbol of Z. `SYMBOLS` lists all 118 elements and a node test checks it against `composition::SYMBOLS`. Examples: ¹H, ²H, ¹⁴C, ²⁴ᵐNa.
    - *Natural_Mode.* A Natural_Mode atom shows as "H (natural)" or "Na (natural)" when its resolved nuclide is the element's most abundant tabulated isotope and the element is supported. The tooltip says "counted as ¹H". Otherwise the nuclide shows: isotope_ch4's D stored at 2.0 u is ²H, natural Pb is ²⁰⁶Pb, and natural Po is ²¹⁰Po.
    - *Net charge.* "net 0", "net +1", "net −1", written with a true minus sign.
    - *Stability.* One of:
      - "stable";
      - "radioactive · <modes of at least 1 %> · t½ <value> <unit>", for example "radioactive · β⁻ · t½ 12.32 y", "radioactive · β⁺ / EC · t½ 2.6019 y" or "radioactive · IT (γ) · t½ 20.18 ms". The tooltip lists every branch to four significant digits and cites NUBASE2020. Req 5.3 asks for the decay mode as well as the half-life, so the mode is part of the text;
      - "not in the nuclide table", for the `UNTABULATED` bit.
    - *Unsupported_Element (Req 4.2, 23.4).* The tag "Unsupported element (shown as inert)". Its tooltip says the atom has Lennard-Jones (and Coulomb when charged) interactions only, with neon's parameters, forms no bonds, and has an illustrative size.
    - *Atom card.* Mass number, symbol (D or T for ²H and ³H), the isotope name from the element card, "q = <net>", the configuration from e with χ, and the kernel mass to three decimals.
  - *Illustrative_Marker (Req 23.1, 23.4).* `.illustrative-tag` has the orbital label's look: a mono 10 px tag with `role="note"`, `cursor: help`, and the reason in `title` and `aria-label`. It appears in two places:
    - next to the configuration for a d- or f-block ion, or a neutral atom that breaks the Madelung order (Cr, Cu, Nb, Mo, Ru, Rh, Pd, Ag, La, Ce, Gd, Pt, Au);
    - next to the mass when the `UNTABULATED` bit is set, because the mass is then Z + N u or the β-stability A.
    - *Configuration.* `shellConfig.js::subshellOccupancy` ports `composition::subshell_occupancy`. A node test parses `SUBSHELLS` from the Rust file and compares the two, so the Inspector shows the kernel's occupancy (Req 2.5). The text lists subshells in (n, l) order after a [Ne] to [Rn] core, as the element cards do: Fe²⁺ shows "[Ar] 3d⁴ 4s²" with the tag.
    - *Decay_Clock.* The factor (Req 9.4, 23.3) is not shown, because no Decay_Clock exists yet.
  - *Generated data module.* `scripts/tables/subatomic/emitJs.js` writes `src/data/nuclides.js` (76 lines) from `reference/nuclides.subatomic.v1.json`. `build.js` writes it with the JSON and the include. `check.js` regenerates it in memory and fails on any byte of difference, and `clearstack.spec.js` adds `src/data/nuclides.js` to the `tables` watch paths.
    - *Contents.* `COL` and `NUCLIDES`, one row per entry: `[id, Z, N, isomer, top, halfLife, modes]`. `halfLife` is the source's "<value> <unit>", or null when stable. `modes` is a flat `[mode, branch, …]` list with branches to four significant digits. `top` is 1 for the most abundant ground state of each element, by the NUBASE2020 abundance.
    - *Prettier.* The text is prettier-stable: the mode lists are flat because prettier gives an array of two or more arrays one line per element, and every row fits in 100 columns. `prettier --check` leaves the file unchanged.
  - *Buttons (Req 5.4, 5.5).* Six `<button data-comp-op>` with the accessible names "Remove a proton", "Add a proton", …, "Add an electron". CSS makes each 44 × 44 px, and the keyboard works through the native button.
    - *Press.* `pressComp` sends exactly one `wasmTickle(id, op)`, which goes through `simClient.tickle` to the worker's `tickle`. The page changes nothing, and the next snapshot shows the change. An `ok` while paused shows "Queued: it applies at the next step". The page does not pre-check ops; the kernel decides.
    - *Reasons, by `TICKLE_RESULTS` code:*
      - `noNuclide`: "Not in the nuclide table: ⁴H", naming the target nuclide;
      - `zBelowOne`: "At least one proton";
      - `zAboveMax`: "The nuclide table ends at polonium (Z = 84)";
      - `nNegative` and `neNegative`: "No neutrons (electrons) left to remove";
      - `neOverflow`: "At most 255 electrons";
      - `badSlot`: "This atom is no longer in the simulation";
      - `queueFull`: "Too many changes waiting; try again after the next frame";
      - no worker: "The simulation is not running".
    - *Removed.* The `btnAddNeutron`, `btnRemoveNeutron`, `btnIonizeMinus` and `btnIonizePlus` handlers in `sandboxEventsControls.js` edited the page atom only, which broke Req 5.4, and the next snapshot overwrote the edit. The page's old stability guess (masses 3, 14 and 18 unstable) is gone too.
  - *Layer off.* The composition is always shown, read-only. While the layer is off the buttons are `aria-disabled` but stay focusable, as the toolbar's are (canvas-first-ui 31.2). A tap or a key press sends nothing and puts the reason in the status line: "Composition changes need the subatomic layer (Developer drawer → Subatomic layer)". The same reason is in `title`. With no composition shown (an empty Selection or a v1 snapshot) the reason is "Select an atom in the simulation to change its composition".
  - *Layer switch (decision: added).*
    - *Mid-run behaviour.* `wasm_set_subatomic` calls `composition_api::set_layer`. Turning the layer on only sets `st.subatomic`. Turning it off also drops the queued ops and the frame's events. The setting lasts until the next load or `wasm_init`, and `set_config` leaves it alone. Today the layer only drains the queue, so switching it on mid-run with nothing queued changes no state.
    - *Why frame-stamped.* Once Phase B adds decay, a mid-run switch changes the trajectory from that frame on. So it goes through the frame-stamped Command path on every leg:
      - worker command `subatomic { on }` in `simCoreCompCmds.js`, which returns the new state;
      - `simClient.setSubatomic(on)`, a `send` that returns the seq;
      - `wasmBridgeComp.js::wasmSetSubatomic` and `subatomicOn`, which show the requested state until a snapshot with `cmdSeq` ≥ that seq arrives, so the box does not flick back for a frame;
      - the CLI Commands_File entry `{"atFrame": f, "type": "subatomic", "on": true}`, parsed into `Command::Subatomic` in `bin/qas_sim/commands.rs` and applied with `set_layer`.
    - *Drawer box.* `#chkSubatomic`, "Subatomic layer (this scene)", sits in the drawer's "Quark & nucleon view" section and syncs on every snapshot, so a load unticks it.
    - *Not done here.* `scripts/parity/caseCommands.js` is unchanged. `wasmApply` needs a `subatomic` case, as well as the `tickle` branches noted for task 1.9, in task 1.14 or 1.15.
  - *Audio.* The existing Tool_Channel hooks made this one call. `onCompositionChange` fires after a queued op, and `sandboxAudioTool.js` blips the atom's element: `placeBlip` for an add, `eraseBlip` for a remove. It is silent while audio is off and for an element with no Element_Note.
  - *Tests.*
    - `src/sim/inspectorComp.test.js` (node), 5 tests: symbols and Madelung order against `composition.rs`, superscripts, the row for H, D, Na⁺, ¹⁴C, ³H, ²⁴ᵐNa, ²²Na, ⁴⁰K, Pb²⁺, Po and Cl⁻, the illustrative cases (¹⁵C, Fe²⁺, neutral Cr, Na⁺ exact), and the rejection reasons.
    - `scripts/tables/subatomic/emitJs.test.js` (node), 4 tests: the module equals `emitJs` of the JSON, the rows match their entries, `top` is marked once per element, and the text stays within 150 lines and 100 columns.
    - `src/sim/simCoreCompCmds.test.js`, 2 new tests:
      - a frame-stamped `subatomic` switch on and off around three tickles gives `layerOff`, `true`, `ok`, `false`, `layerOff`. Its state hash equals the layer on from the load with the one accepted tickle, and equals `qas_sim --commands` with the same entries by slot;
      - the snapshot header carries the layer through a switch and a reload, and the page's pending switch works.
    - `src/components/molecules/floating-panel/inspector-composition.test.js` (browser), 6 tests on the shipped markup, with hand-built v2 snapshots mirrored by `stepPhysicsWasm`:
      - the row for H, D, Na⁺, ¹⁴C, ²⁴ᵐNa, unsupported Pb, natural O and ³H;
      - the Fe²⁺ configuration tag;
      - 44 px targets and accessible names;
      - one tickle per press with the right op, by click and by keyboard, with no page-atom change, and the paused note;
      - a rejection's reason, then ²H in the next snapshot;
      - the layer off: composition shown, buttons disabled but focusable, a click or Space sends nothing and explains; a v1 snapshot and an empty Selection.
    - `wasm-kernel/src/bin/qas_sim/commands.rs::subatomic_entries_switch_the_layer_mid_run` checks parsing and malformed entries, that a mid-run switch equals the layer on from the load, and that off drops the queue.
    - Updated: `default-panels.test.js` (the new ids; the fixture atoms carry compositions) and `developer-drawer-shell.test.js` (`chkSubatomic`, and `inspCompRow` in the keep-set).
  - *Kernel and Wasm.* Only the CLI binary changed (`commands.rs`). The kernel library and the vendored Wasm are unchanged (`wasm_kernel_bg.wasm` sha256 `5147199c…`, as after task 1.11), so the Wasm was not rebuilt.
  - *Verification.* Logs are in `.check/subatomic-1.13/`.
    - `scripts/test.js node`: 1167/1167. `scripts/test.js browser`: 222/222.
    - `cargo test --release --features cli`: 531 passed, 0 failed, 19 ignored. `start_hashes.rs` took 1454 s.
    - `capture-start.js --check`: 4946 cells identical, 62 `baseline` cells within `allowed_changes`, 8 load rejections unchanged.
    - `parity-presets.js baseline`: 38 scenes, 0 mismatched. Gate_Tests: 15/15.
    - `check.js` and `scripts/spec.js tables`: OK, with the JSON rebuilt from the cached sources. `scripts/spec.js code lines`, `tests` and `imports`: no new violation; the 16 line-limit violations are the files that already had them. `prettier --check` passes on every changed file.
    - Live check (`.check/subatomic-1.13/live.mjs` on `/sandbox` with the noReload hook, at 1024×768 touch and 1280×800):
      - knallgas_3d with the layer off: a tap on an H atom shows "H (natural)", p 1 n 0 e 1, net 0, stable. The six buttons are 44 × 44 px and `aria-disabled`; a tap sends no tickle and explains why.
      - The drawer switch sends one `subatomic` Command, and the Snapshot header turns the layer on. +n sends one tickle and the next snapshot shows ²H; a second +n shows ³H, "radioactive · β⁻ · t½ 12.32 y"; a third is rejected with "Not in the nuclide table: ⁴H".
      - No page errors. Screenshots: `{1024x768-touch,1280x800}-{inspector-layer-off,inspector-2H,inspector-3H,inspector-rejected,layer-off,drawer-switch,layer-on}.png`.
    - No golden file or manifest cell changed.
  - *Gaps for later tasks.*
    - The canvas draws a transmuted atom by its load-time element, and the molecule classifier names it by that element, because both index the page `ELEMENTS` by symbol and kernel indices 16–20 have no page row.
    - A renderer task should map Z to a drawable element, or to an Unsupported_Fallback look, before the Radioactive_Source makes transmutation common.
    - Today only the drawer switch or a layer-on scene can transmute an atom, so no existing scene shows this.

### 10. Radiation toolbar, tools, and rendering (Req 17, 18)

- `toolbarContexts.js::CONTEXTS` appends `{ key: 'radiation', label: 'Radiation', tint: <checked ≥3:1>, items: ['photon','electron','source','geiger','spectrometer'] }`; each Tool belongs to the Radiation context. The Irradiate action is a control in that context acting on the Selection.
- Tool modules under `src/pages/sandbox/` in the field-router style (`sandboxFieldRadiation*.js`): Photon_Source (wavelength picker → `emitPhoton`), Electron_Gun (energy → `emitElectron`), Radioactive_Source (Nuclide picker → `source`/`tickle`), Geiger_Counter (region count), Spectrometer (opens Spectrum_Readout). Two-finger Camera gestures, Tool_Chip, and Mode_Chip rules inherited from canvas-first-ui.
- Rendering: a Radiation_Particle pass (`src/sim/rendererParticles.js`, ≤150 lines) draws particles from the Snapshot; `src/sim/particlePalette.js` maps wavelength → colour (visible) and a labelled non-visible palette (UV/X/γ); electrons and alphas are distinct sprites with short trails. No main-thread kernel calls.

### 11. Audio (Req 19)

- `audioChannels.js::CHANNELS` gains `geiger: channel('events', <level>)`; `CHANNEL_NAMES`, `MIX_DEFAULTS`, `CALM_CAPS`, and the migration follow automatically. A `src/utils/audioGeiger.js` plays one click per detected particle (voice-budgeted), and the Excitation emission lines play as Element_Note-scaled tones. Soft_Start, master fader, Calm_Preset, and the voice budget all apply (Req 19.4, 19.5).

### 12. Scenes, catalog, gallery (Req 20)

- New `subatomic: true` scenes in `scenes.rs`: `tritium_decay` (T → ³He + e⁻ + ν̄), `decay_chain` (α, β⁻, β⁺ emitters), `flame_sodium` (and the knallgas flash with the flag on), `xray_tube` (electron beam onto a target), plus small demo scenes per tool. Each gets an `experimentCatalogSubatomic.js` entry and a Lab_Gallery card.
- Golden: `capture-start.js --check --add-new` appends the new cells; existing cells unchanged. Parity: `parity-presets.js` and `scripts/parity/experiments.js` pick up new scenes from `--list-scenes`.
- As built (task 1.14):
  - *The demo scene.* `atom_builder` is the last `SCENES` entry in `wasm-kernel/src/scenes.rs` and the first with `subatomic: true`. It is Explicit geometry in the nacl_water box (2000 × 1200 × 400 pm, walls, pad 75 pm), 298 K, γ 0.05, no ignition, 7 atoms in slot order: an H₂ molecule (slots 0, 1), a lone H (2), a deuterium (3), a tritium (4), and a Na⁺–Cl⁻ pair (5, 6).
    - *Isotopes.* D and T are H atoms stored at their AME2020 masses to 1e-6 u (2.014102 and 3.016049 u). `init_natural` resolves them to ²H and ³H in Natural_Mode, so the load needs no SMILES label and keeps its stored mass. Na⁺ (e = 10) and Cl⁻ (e = 18) keep their integer charges through `load_nets`.
    - *Bonds.* Both bonds are seeded at the pair-table values (H–H 432 kJ/mol, 74 pm, α 1.942; Na–Cl as mol_nacl), so no Morse override is stored.
    - *What it is for.* ²H + p gives ³He⁺, ³H + p gives ⁴He⁺, +n turns ¹H into ²H, +e neutralises Na⁺ and −e neutralises Cl⁻. ¹H + p would be ²He, which is not tabulated, so the demo uses deuterium for "an H becomes He".
    - *Tests.* `wasm-kernel/tests/atom_builder.rs` has 2 tests. The first checks that the scene loads with the layer on under all 66 presets and that the load is as designed: nuclides, e, net charge, Natural_Mode, the radioactive bit on ³H only, and no Morse seed. The second applies five ops and one rejection under `baseline` and `legacy-40a8639`, checks the resulting nuclides, element indices (He = 16) and charges, then runs 300 finite frames.
  - *Catalog and gallery (Req 20.1).* `src/data/experimentCatalogSubatomic.js` exports `SUBATOMIC_EXPERIMENTS` and `SUBATOMIC_CATEGORY`, and `experimentCatalog.js` appends them last.
    - *Entry.* Layman_Title "Build atoms from protons and neutrons", category "Atoms & nuclei", equation ²H + p⁺ → ³He⁺, ΔH 0, and tags subatomic, isotopes, ions and nuclear. It has no trigger and no `expected_products`: the ops are the user's.
    - *Category (decision: added).* The category is new. It sits in `LAB_CATEGORIES` after Molecules and before Validation, and its glyph is Lucide `atom` (`category-atoms-nuclei` in `src/utils/uiIconsGallery.js`; the generated, git-ignored `src/icons.json` gained only that key). Molecules would have mislabelled a scene of single atoms, and the Phase B to D scenes join this category.
    - *Mirroring.* The Scene_Catalog exists only in `scenes.rs`, and the JS catalog is display metadata, as for every earlier scene. Gates P1 and P2 check both directions, and P3 and P4 run the scene: 39 scenes.
    - *Tests.* `src/data/experimentCatalogSubatomic.test.js` checks that the split holds exactly the `subatomic: true` scenes of `scenes.rs` in catalog order, that every entry is complete and is in `EXPERIMENT_CATALOG` once, and the category order and glyph.
  - *Preset (decision: none).* No `{ name, subatomic: true, ..BASELINE }` preset is added; the scene flag is enough.
    - *Why.* With nothing in the layer yet but the composition drain, such a preset would be `baseline` with the flag on. It would add 39 × 2 manifest cells that equal the `baseline` cells and a preset-menu entry that does what the drawer switch already does.
    - *When to add one.* The first preset should come with the first layer parameter a scene needs, such as a Decay_Clock default (Phase B). Req 1.1's preset path is already tested with an in-test preset (`subatomic_flag.rs`).
  - *Golden_Test (decision: not extended).* The Golden_Test manifest (`tests/golden/manifest.json`) holds the 8 physics-platform-buildout scenes under `legacy-40a8639`. None of the 30 scenes added since was put in it, and Req 1.3 fixes it to the files recorded before this feature. The scene's golden baselines are its Start_Hash_Manifest cells (Req 20.3).
  - *Start hashes (Req 1.7, 20.3).*
    - *Before the change.* `capture-start.js --check` gave 4946 identical, 62 `baseline` cells within `allowed_changes`, and 8 load rejections unchanged.
    - *`--check --add-new`.* The same 4946 / 62 / 8, then 132 cells added (atom_builder × 66 presets × 2 seeds) and no load rejection. The manifest went from 5008 to 5140 cells. Its first 5008 cells, `rejected` and `allowed_changes` are byte-identical, and only `scenes` and `notes` gained an entry.
    - *After.* `--check` gave 5078 identical (4946 + 132), 62 within `allowed_changes`, and 8 load rejections unchanged.
  - *Tests that assumed every scene is off.* These needed edits for the first opted-in scene:
    - `subatomic_flag.rs`: the opted-in scenes are exactly `OPTED_IN = ["atom_builder"]`, the other 38 are off, and each scene loads with its own flag.
    - `subatomic_inactive.rs`: Property 1 replays the cells of the scenes that predate the feature (`predates`), so the sample is the same 280 cells.
      - The new `opted_in_scene_cells_are_new_cells` checks that every opted-in scene is in the manifest, after every older scene, with one cell or one rejection per preset and seed axis, and none in `allowed_changes`.
      - The plasma probe builds its state with the new `layer_off.rs::build_with_layer`, because its proptest picks any catalog scene.
    - `inactive_models.rs` (realism Property 2): `start_scene` skips opted-in scenes. Their cells were recorded after the 5.27 fold, under the folded `baseline`, so `baseline-pre-b` has no hash to reproduce for them. `start_hashes.rs` replays them.
    - `composition_model.rs`: the layer-off load is now the scene's own flag.
  - *CLI change.* The `CE` line prints dE with `{:e}`, the shortest form that reads back to the same f64 (`NaN` for an electron op), in place of `{:.6e}`, so the parity scripts compare it bit for bit. It is layer-on output only: no golden file or manifest cell carries `CE` lines.
  - *Parity scripts (Req 5.6, 6.5, 20.4, 20.5).*
    - *Modules.* `scripts/parity/composition.js` holds the op script, the `qas_sim` readers, `wasmCompRun` and the bitwise row comparison (NaN equals NaN, −0 differs from 0). `scripts/parity/compareComp.js` compares one leg with the CLI.
    - *The op script.* It has 8 ops at fixed fractions of the run: at 1/8 ²H + p, 2/8 ¹H + n, 3/8 Na⁺ + e, 4/8 Cl⁻ − e, 5/8 ³H + p, 6/8 H − e, and at 7/8 the ²H − n and a rejected ¹H − p (`zBelowOne`). On another scene the slots are taken modulo the atom count. On atom_builder it gives 7 Composition_Events and 1 rejection.
    - *`parity-presets.js`.* The Wasm_Build runs first. When the scene loads with the layer on (its flag or the preset's), both builds run the script by slot. The per-atom Z, N, e, net charge and Unsupported_Element marker (the `--atoms` columns against `get_composition`), every event (`CE` lines against `wasm_comp_events`) and the rejections (`[tickle]` lines against the `wasm_tickle` codes) must then match as well as the hash. A layer-off scene runs exactly as before. The summary line adds `layer-on=<n>`.
    - *`experiments.js` (deviation).* It covers the Phase A and Subatomic_Layer catalog entries, not `--list-scenes`. The worker child moved to `scripts/parity/experimentsWorker.js`. A layer-on entry sends the script as `tickle` Commands by atom id and a `compEvents` read stamped at every frame. Its final composition comes from the last Snapshot through the page mirror (`atom.comp`), which is Req 5.6's "final Snapshot". The new `comp` column compares it with the CLI.
    - *Worker read.* `compEvents` (`simCoreCompCmds.js`, in `READS`) returns `wasm_comp_events()`. Stamped at frame k, it returns the events of the step to frame k.
  - *Product_Counts naming (found by `experiments.js`).* After the script, the three products disagreed: the CLI counted `He:2`, the worker `?:2`, and the SimState mirror `H:2`.
    - *Worker.* `simCoreReads.js::products` now names atoms with `KERNEL_SYMBOLS`, the kernel's 21 `EL_SYMS` (`elementTable.test.js` pins it). The 16-element `EL_SYMBOLS` are unchanged.
    - *Harness mirror.* `compareComp.js::mirrorSymbol` names a mirrored atom by its composition Z, and an Unsupported_Element by its Ne host row (D4), as `molecules.rs` does.
    - *Layer off.* Every name is unchanged.
  - *Parity cases (carried over from tasks 1.9 and 1.13).*
    - *`caseCommands.js`.* It has `tickle` (CLI and Wasm_Build by slot, worker `{ id, op }` by id) and `subatomic` (`on`) branches in `cliCommand`, `workerCommand` and `wasmApply`.
    - *Generator.* `scripts/parity/compArb.js` makes up to 4 ops on atoms active at load. With probability ½ it adds a layer switch on at the first op's frame, and sometimes a switch off later.
    - *Legs.* The Wasm leg returns each command's reply. The CLI leg returns its `[tickle]` rejections.
    - *Property 3 test.* `experiments.test.js` mixes these commands into its cases and checks `compareComp.js::compReplyMismatch`: the worker's reply equals the reason name for the Wasm_Build code, and the CLI's rejections equal the Wasm_Build's.
    - *Left to task 1.15.* The three-leg bitwise check of the composition rows and events in a property test is task 1.15's Property 6.
  - *Drawing a transmuted atom by Z.* `src/sim/atomDraw.js` holds the rule. An atom draws as the element of its Snapshot composition Z when that is not its page symbol's element, and as its page symbol otherwise.
    - *Why this rule and not `SimState.subatomic`.* Only a Composition_API op, which needs the layer on, can change Z. So in every layer-off scene the helpers return the same `ELEMENTS` record object, label, mass and charge as before. After a mid-run switch-off the kernel atom is still what it became (`derive` set its element), so it keeps drawing by Z.
    - *Label changes, layer on only.* The mass label is the mass number Z + N; ²D and ³T come from N; and an integer page charge shows as the net charge Z − e. A fixed partial charge such as water's −0.66 keeps its label.
    - *Where it applies.*
      - `rendererAtoms` (body colour and size), `rendererAtomLabels`, `rendererCloudLabels` (text and Z), `rendererFrame` (far-LOD dot), `rendererAtomPass` (fog), `rendererSizeRing`, `rendererOverlay` and `rendererSelection` (hull radius), `rendererBonds` (Δχ), `rendererEffects` and `rendererLabels`;
      - the molecule classifier, through `asDrawn` in `moleculeDetector.js` and `inspectorPanel.js`, which returns the same array when nothing changed. A lone He reads "Helium Ion (He⁺)" or "Helium Atom";
      - the Inspector card name: Helium-3.
    - *Page records.* `src/data/elementsDisplay.js` gives He, Li, Be, B and Ne `DISPLAY_ELEMENTS` records: Z, name, CIAAW standard weight, stable isotopes, ground-state configuration and Pauling χ are physical; colour, glow and radius are display values in the style of the 16 records; `maxBonds` is 0.
      - They are not in `ELEMENTS`, so the Element_Palette, the periodic-table picker, the spawn list, the kernel element table and the audio tables keep their 16 elements (task 1.4).
      - A Z past them, an Unsupported_Element such as Al or Pb, gets `fallbackElement`: grey `#94a3b8`, a 40 pm radius, and the `unsupported` marker.
    - *Splat.* `splatScene.js` takes the element from the composition Z when the Snapshot carries one (`splatElementOfZ`). It agrees with the kernel index for every supported atom. He to Ne and Unsupported_Elements have no Orbital_Fit and keep the existing fallback, no cloud: with the clouds on, such an atom shows its Nucleus_Marker and its label only.
    - *Tests.* `src/sim/atomDraw.test.js` has 3 tests:
      - for each of the 16 elements, layer on and off, the same record, symbol and splat element; with the layer off, the same `drawAtom` canvas calls with and without the composition;
      - a transmuted ³He⁺ is drawn, labelled and stroked as He, with "+1"; Na + p gives the Mg record; Al gets the fallback; D, T and H⁺ labels; and the classifier names;
      - the display records exist and are not in `ELEMENTS`.
      - `splatScene.test.js` adds the Z choice (O kept, O → F, Al → none).
  - *Wasm.* Rebuilt with `node scripts/build-wasm.js`, because the catalog grew: `wasm_kernel_bg.wasm` sha256 `575bcf30…`, up from `5147199c…`. It is uncommitted and has no new export.
  - *Verification.* Logs are in `.check/subatomic-1.14/`.
    - `cargo test --release --features cli`: 534 passed, 0 failed, 19 ignored. `start_hashes.rs` took 1465 s over the 5140 cells. The `subatomic_inactive` default sample is 280 of 5140 cells, and atom_builder has its 132 new cells.
    - `parity-presets.js baseline`: 39 scenes, 0 mismatched, layer-on 1. atom_builder has 7 atoms, 7 events and 1 rejection. `parity-presets.js --all --scenes atom_builder`: 66 presets, 0 mismatched.
    - `experiments.js`: 15 experiments (14 Phase A and atom_builder), 0 mismatched.
    - Gate_Tests: 15/15, with P1 to P4 over 39 scenes.
    - `scripts/test.js node`: 1179/1179. `scripts/test.js browser`: 222/222.
    - `scripts/spec.js code lines`, `tests` and `imports`: the same 15 and 1 violations as after task 1.13, all in files this task did not touch. Every changed JS file is at most 150 lines (test files at most 300), and `prettier --check` passes on all 44 changed JS files.
    - Live check (`.check/subatomic-1.14/live.mjs` on `/sandbox` with the noReload hook, at 1024×768 touch and 1280×800):
      - knallgas_3d (layer off): all 192 atoms draw from their own record with their old label, mass and charge, and the canvas text is H and O, with the clouds on and off;
      - the Lab_Gallery shows the "Atoms & nuclei" group with the card, and a tap loads atom_builder with the layer on;
      - selecting the deuterium and pressing + proton gives ³He in the Inspector ("Helium-3", net +1). The canvas draws the atom in the He colour and labels it "He +1" (with the clouds off, mass number 3), the cloud overlay labels it He, and the molecule label reads "Helium Ion". The page atom's symbol is still H;
      - no page errors.
    - Screenshots: `{1024x768-touch,1280x800}-{layer-off-knallgas_3d-clouds-on,layer-off-knallgas_3d-clouds-off,lab-gallery-atoms-nuclei,atom-builder-loaded,inspector-3He,he-clouds-on,he-clouds-off}.png`.
  - *Observed in 1.14, fixed at checkpoint 2.* The experiment HUD could show the previous scene's product rows.
    - *The race.* `loadClassicExperiment` set `activeExperiment` before the `await` and `activeExperimentSpec` after it, so `checkAndRunActivatedReactions` polled the old spec under the new id in between. A scene without `expected_products` then never cleared the rows: atom_builder loaded after knallgas_3d showed "H2O 0/32".
    - *Fix (checkpoint 2).* `src/sim/experiments.js` now sets `activeExperimentSpec = null` together with `activeExperiment`, before the `await`, and calls `updateProductHud()`, so the old rows disappear at once and the watcher has no spec to poll until the new one is set. `src/components/organisms/lab-gallery/lab-gallery-hud.test.js` loads knallgas_3d then atom_builder (and back) through the real kernel while polling the watcher during each load; it fails on the old loader with the two H2O rows.
- As built (task 1.15):
  - *Files.*
    - Property 6 is the second test in `scripts/parity/experiments.test.js`.
    - The case generators moved out of that file into `scripts/parity/caseArb.js`, which adds `compCaseArb`. `compArb.js` adds `layerOnCommands`.
    - `compareComp.js` adds `cliCompBlock`, `snapRows` and `legsCompMismatch`, with unit tests in `scripts/parity/compareComp.test.js`.
    - The three legs (`caseLegs.js`, `caseLegWasm.js`, `caseLegWorker.js`) now also return the final composition and every Composition_Event. `cli.js::run` returns each output stream on its own.
    - Property 7 is `wasm-kernel/tests/subatomic_parity.rs`.
    - The CLI gains `--comp` (`bin/qas_sim/args.rs`, `single.rs`, `output.rs::print_comp`, `matrix/run.rs`).
    - The kernel library and the Wasm_Build are unchanged (`wasm_kernel_bg.wasm` sha256 `575bcf30…`, as after task 1.14), so the Wasm was not rebuilt.
  - *CLI `--comp` (decision: added).*
    - *Why.* Property 6 compares the Snapshot flags, and the CLI printed none. Its `--atoms` composition columns also appear only while the layer is on, so after a mid-run switch-off the CLI showed no composition at all.
    - *Output.* After the last frame, one `COMP\tslot\tz\tn\tne\tnet\tflags` stderr line per active atom in slot order, after the molecules line and before `HASH`, with the layer on or off.
    - *Values.* They come from `composition::snapshot_row`, the rows `get_composition` returns, printed with f64 `Display`, which reads back to the same bits (−0 prints as `-0`).
    - *Unchanged.* No existing line changes, and Matrix_Cells do not print it.
    - *Alternative rejected.* A seventh `--atoms` column would still be missing after a switch-off, and it would change the layer-on `A` line that `single.rs` pins.
  - *Property 6 as built (`compCaseArb`).*
    - *Scenes.* `fc.oneof` with cross-shrinking picks atom_builder half the time and one of the 38 other scenes otherwise, so the scene shrinks toward atom_builder. Each case also draws a seed (or the catalog seed), an accepted preset (or the default), the armed ignition, and a frame count by scene size: up to 300 frames for ≤ 64 atoms, 60 for ≤ 256, 8 above.
    - *Commands.* `layerOnCommands` gives 1 to 8 `tickle` ops, any of the six on any atom active at load. A switch on comes at or before the first op's frame, so the other scenes turn the layer on mid-run; on atom_builder it is a no-op. A quarter of the cases add a switch off at or after the first op. Up to 2 trap or impulse gestures from `trapArb.js` are mixed in.
    - *Why a quarter.* `fc.option` adds the switch off in four fifths of draws. Most later ops were then `layerOff`: a first run of 32 cases, with `fc.option` and up to 6 ops, gave 30 Composition_Events against 65 rejections. With the quarter and up to 8 ops a run gave 71 events and 67 rejections.
    - *Case count and runtime.* 32 runs, the Testing Strategy's count for binary-spawning parity and Property 3's. They took 14.2 s run alone and 19.3 s inside `scripts/test.js node`, where Property 3 took 20.6 s. Each run reports its count in a test diagnostic, for example "32 runs (17 atom_builder) in 19.3 s, 70 Composition_Events, 69 rejected ops".
  - *What Property 6 compares, bit for bit.*
    - The state hash of the CLI, the Wasm_Build, the Sim_Worker, and a second Wasm_Build run.
    - The final `[slot, z, n, ne, net, flags]` rows, with bit 0 of the flags being the Unsupported_Element marker. They come from `qas_sim --comp`, from `get_composition`, and from the mirrored final Snapshot (`atom.comp`, mapped from load index to slot). The test also checks that the mirrored Snapshot is the frame-N one.
    - Every Composition_Event row, dE included. The sources are the CE lines, `wasm_comp_events` after each step, and a worker `compEvents` read stamped at each frame. Rows compare as bits except that NaN equals NaN: the CLI text cannot carry a NaN payload, and JS does not keep NaN bits through `postMessage`. −0 differs from 0.
    - The rejection codes (`compReplyMismatch`): each worker reply is the reason name of the Wasm_Build code, and the CLI's `[tickle]` lines are the ops the Wasm_Build rejected. The second Wasm_Build run must give the same replies, and no command may apply off its frame.
  - *The second Wasm_Build run (Property 7, Wasm half).*
    - *What it tests.* The test process runs the Wasm leg again on its own module instance, which has already run the scene table and every earlier case. A composition, queue or event buffer that survived `wasm_init` or a scene load would show up here.
    - *Harness change.* `wasm_init` keeps the active preset, so `wasmLeg` now selects the case's preset, or the default, after it. Without this, a repeat would inherit an earlier case's preset.
  - *Harness fixes, made before any failure was seen.*
    - *Read order.* The worker leg sends its `compEvents` reads before the case commands. Due requests apply in arrival order, and a `subatomic` off stamped at frame k drops the events of the step to k, which the CLI has already printed. A read sent after the switch would miss them.
    - *Separate streams.* `qas_sim` writes stdout and stderr through 8 KiB `BufWriter`s, and `run` merged them, so past 8 KiB of output a stdout block could land inside a stderr line. The CLI leg now parses stderr alone, where `HASH`, the molecules line, `[tickle]`, `COMP` and `CE` all go. `childLeg` reads `RESULT` from stdout alone. `--events` on 300-frame runs made stderr long enough for this to matter.
  - *Property 7 as built (`subatomic_parity.rs`, proptest).*
    - *Generator.* A `Raw` holds independent draws: scene half, scene, preset (any of the 66, or none for the `qas_sim` default), seed, switch off, up to 8 ops as (frame, atom, op), switch on, and frames from 1 to 300. `build` turns them into a `Case` with the same rules as Property 6.
    - *In-process.* `two_in_process_runs_are_bit_identical`, 100 cases. It replays each case twice the way `single.rs` runs it: load, the load-time electrostatics check, `refresh_obs`, then per frame the due commands and `step_frame_inner`. It compares the bits of every active atom column, the element ids, `st.comp`, the Snapshot rows, every frame's events, the queue, `comp_stats`, External_Work, the Observables, the frame count and the hash.
    - *CLI.* `two_cli_runs_are_byte_identical`, 32 cases. It runs `qas_sim --atoms --events --comp --state-hash --no-timing --commands` twice and compares exit status, stdout and stderr byte for byte. It also checks the CLI against the in-process replay: the hash, the `COMP` lines, the `CE` lines (dE in `{:e}`) and the `[tickle]` lines. A preset that rejects the scene's box must be rejected the same way by both runs and the replay.
    - *Generator checks.* `cases_cover_the_builder_and_a_mid_run_switch` and `generated_cases_apply_and_reject_ops_on_both_halves`. Over 64 deterministic draws the second found 22 atom_builder and 22 other-scene cases with events, 106 events and 141 rejections.
    - *Runtime.* Run alone, the in-process property takes about 14 s and the CLI property 3 s. The whole test binary takes 11 to 12 s on 12 cores.
  - *Shrinking (checked with injected faults).*
    - *JS.* `.check/subatomic-1.15/shrinkCheck.mjs` clears the radioactive bit of explicit-N atoms in the worker rows. The failure shrank in 19 property runs (5.9 s) to atom_builder, 1 frame, `[{atFrame 0, subatomic on}, {atFrame 0, tickle slot 3 +n}]`: ²H + n gives ³H.
    - *Rust, first version.* A temporary assertion against any event to Z = 2 shrank only to 141 frames and two ops. The draws were mapped with modulo, so a shorter run moved an op behind the switch off, and proptest shrinks each tuple element once, in order.
    - *Rust, fix.* Every index and frame is now a draw in 0…1023 scaled to its range, so a smaller draw never maps to a later frame, slot or scene. The switch off and the ops come before the frame count in the tuple. The same fault then shrank to atom_builder, 1 frame, one `+p` on slot 3. The assertion and its regression file were removed.
    - *Failure messages.* Each prints the built case and the first difference: a leg, part and row, with both rows. Property 3 keeps `endOnFailure: true`; Property 6 shrinks.
  - *Mismatches found.* None. Every run of both properties had all legs equal. No composition state needed a reset beyond the `State::new()` that every scene load and `wasm_init` already does.
  - *Deviations.*
    - Properties 6 and 7 do not cover the Decay_Log and the Radiation_Particle buffer named in their text, because neither exists yet. The Phase B tasks add them to the CLI output, to the three legs (the hex-encoded `comp` and `events` hand-off is the pattern) and to the in-process replay.
    - Property 6 and the CLI half of Property 7 run 32 cases, the Testing Strategy's count for binary-spawning parity, rather than the 100 of the Correctness Properties preamble. The in-process half runs 100.
    - The Property 3 generator moved to `caseArb.js` with its draw order kept, so a `QAS_P3_SEED` gives the same cases.
    - The Property 6 and 7 tests sit in the two files the task names. The `compareComp.js` and `layerOnCommands` unit tests went into a new `compareComp.test.js` so that `compArb.test.js` keeps its size.
  - *Verification.* Logs are in `.check/subatomic-1.15/`.
    - `cargo test --release --features cli`: 540 passed, 0 failed, 19 ignored. That is 534 after task 1.14, plus the 4 `subatomic_parity.rs` tests and the 2 new CLI unit tests (`comp_is_off_unless_flag_given`, `comp_prints_the_final_snapshot_composition`). `start_hashes.rs` took 1478 s.
    - `scripts/test.js node`: 1182/1182. `scripts/test.js browser`: 222/222.
    - `parity-presets.js baseline`: 39 scenes, 0 mismatched, layer-on 1 (atom_builder: 7 atoms, 7 events, 1 rejection).
    - Gate_Tests: 15/15.
    - `capture-start.js --check`: 5078 cells identical, 62 `baseline` cells within `allowed_changes`, 8 load rejections unchanged.
    - `scripts/spec.js code lines`, `tests` and `imports`: the same 15 and 1 violations as after task 1.14, all in files this task did not touch. Every changed JS file is at most 150 lines, and `prettier --check` passes on all of them.
    - No golden file or manifest cell changed.

### 13. Validation registration (Req 22)

New registry files `scripts/validate/tests/subA.js`…`subD.js` (each ≤150 lines) registered in `scripts/validate/registry.js`, reporting per-seed metric, reference, band, and pass. Targets: half-life fit, Moseley Kα trend, hydrogen Balmer lines, photoelectric threshold, Compton shift, 511 keV annihilation. The 15 Gate_Tests stay green.

## Data Models

### KernelConfig and State additions

```rust
// config.rs: built as { name, subatomic: true, ..BASELINE } — never edits BASELINE
pub struct KernelConfig { /* …existing… */ pub subatomic: bool }

// types.rs State additions (all preallocated at scene load, no step-loop alloc)
pub subatomic:   bool,
pub comp:        composition::Composition,   // z, n, ne, nuclide, unsupported
pub level:       Vec<u8>,                     // current electronic level per atom
pub level_timer: Vec<f32>,                    // frames until spontaneous emission
pub particles:   particles::Particles,        // capped radiation SoA
pub decay_scale: f64,                          // Decay_Clock factor s
pub decay_log:   Vec<i64>,                      // MAX_DECAY_LOG events
pub n_decay:     usize,
pub comp_events: Vec<f64>,                      // MAX_COMP_EVENTS
pub n_comp:      usize,
pub pending_ops: [ (u64, u32, u8); 64 ],        // frame, slot, op ring
pub ledger:      ledger::Ledger,                // 8 energy columns
```

Atom_Capacity for the new per-atom buffers follows the current `MAX_ATOMS` sizing by default (Open Decision 7); the realism design's scene-load Atom_Capacity (up to 4096) is inherited if present.

### Observables extension

`OBS_LEN` grows past 12 to add: cumulative decay count by mode, live particle count, decay/particle/comp overflow, `ledger_sum`, `ledger_drift_max`. `simProtocolLayout.js::OBS_LEN` tracks it. No `state_hash` reads `st.obs`.

### Snapshot v2 (float64)

- Header: a `VERSION` field set to 2.
- Per-atom composition block appended to the atom record: `z, n, ne, netCharge, flags`.
- Radiation_Particle block: `nParticles` in the header, then `[kind, x, y, z, ke]` per particle.
- `snapshotLen(nAtoms, nBonds, nTrans, nEvents, nParticles)` extended. Version-1 decode path kept.

### Reference tables (JSON → Rust include; Req 7)

- `reference/nuclides.subatomic.v1.json` — per Nuclide: `z, n, symbol, mass_u, mass_unc_u, half_life_s, half_life_unc_s, abundance, modes[{mode, branch, q_kev, q_unc_kev, spectrum_cdf}], source{mass, decay, url}`.
- `reference/spectra.subatomic.v1.json` — per element: strong lines `{wavelength_nm, rel_intensity, source}`; hydrogen marked `rydberg: true`.
- `reference/xray.subatomic.v1.json` — per element: `{k_alpha_ev, k_beta_ev, source}`.
- `reference/stopping.subatomic.v1.json` — ESTAR/ASTAR stopping power vs energy for water and argon, labelled illustrative.
- Generators `scripts/tables/subatomic/build.js` and `check.js`; the check runs in the Check_Command `spec` stage and fails on any JSON↔include mismatch or any missing source/uncertainty (Property 9).
- As built (task 1.4):
  - *Sources and cache.* `build.js` downloads with `/usr/bin/curl -sL -o` the AME2020 `mass_1.mas20.txt` (masses, Q_β) and `rct1.mas20.txt` (Q_α) and the NUBASE2020 `nubase_4.mas20.txt` (half-lives, branches, abundances, isomers) from `https://www-nds.iaea.org/amdc/ame2020/`, and the ENSDF decay radiations of each radioactive Nuclide from the IAEA LiveChart API (`https://nds.iaea.org/relnsd/v1/data?fields=decay_rads&nuclides=<A><sym>&rad_types=<bm|bp|a|g>`, 28 files for 7 parent keys; ²⁴Na and ²⁴ᵐNa share `24na`). All were retrieved 2026-12-10. They are cached, not committed, in `.check/tables/subatomic/sources/` (git-ignored, as the EEQBC Fortran inputs of realism task 5.34 are kept out of the tree), with a `manifest.json` of URL, retrieval date and SHA-256. The committed JSON repeats that metadata per file. A file already cached is not fetched again, `--offline` refuses the network, and `--refresh` downloads everything again. The LiveChart API returns the same rows in a varying order, so the cache stores each CSV with its data rows sorted and the build orders fed levels by energy; two `--refresh` runs give byte-identical outputs.
  - *Files.* `scripts/tables/subatomic/`: `build.js`, `check.js`, `sources.js` (paths, citations, cache), `nuclideList.js` (the committed set and why), `parseAmdc.js` (fixed-width AME/NUBASE readers; numbers kept as the source's decimal strings), `parseLivechart.js`, `modeBranches.js` (branches and Q-values), `modes.js` (fed levels, particle energies, γ cascades), `betaSpectrum.js`, `entry.js`, `assemble.js`, `emitRust.js`, `validate.js`, with `parse.test.js` and `validate.test.js`. The kernel side is `wasm-kernel/src/physics/nuclides.rs` (types, `find`, `find_state`, `most_abundant`, `max_z`) including the generated `wasm-kernel/src/tables/nuclides.inc` (`NUCLIDES`, `DECAY_MODES`, `DECAY_LEVELS`, `GAMMAS_KEV`, `BETA_CDF`). Nothing in the step loop reads them yet; tasks 1.6 and 3.x do.
  - *Committed Nuclides (Req 7.7).* 57 entries. 49 are stable: every NUBASE `stbl` isotope of the 21 Element_Table elements, because Natural_Mode takes the most abundant one and the Composition_API add/remove-neutron operations step between them (Req 2.3, 3.6), plus ²⁰⁶Pb, the α daughter of ²¹⁰Po. 8 are radioactive, each with its user recorded in `used_by`: ³H (tritium_decay), ⁸Be (α inside the element set), ¹⁴C (β⁻), ²²Na (β⁺/EC, 511 keV target), ²⁴Na (neutron activation of ²³Na), ²⁴ᵐNa (isomeric γ, Req 8.7), ⁴⁰K (β⁻/EC/β⁺ branching, Radioactive_Source) and ²¹⁰Po (α with visible recoil). Every daughter is in the table. Pb (Z 82) and Po (Z 84) have no Element_Table row, so they will use the Unsupported_Fallback (task 1.6), and `max_z()` is 84.
  - *Entry contents.* Per entry: neutral-atom mass and uncertainty (AME2020; an isomer adds E_exc/(u c²)), half-life in s with uncertainty and the source's value and unit (NUBASE2020, 1 y = 365.24219878 d), abundance, a source citation with DOI or URL, and per-quantity provenance. Per mode: daughter, branch (NUBASE2020; a `B+` total without the e⁺/EC split is split by the ENSDF β⁺ : EC intensity sums and says so in `derivation`), Q-value and uncertainty (AME2020: Q_β⁻; Q_EC from the daughter's row; Q_β⁺ = Q_EC − 2m_ec²; Q_α from rct1; an isomer adds E_exc), emitted and absorbed particles, and the fed levels with branch, particle energy (β endpoint Q − E_level, α energy from ENSDF or the two-body split, 0 for EC and IT) and the dominant γ cascade. A level with no ENSDF γ out of it and a share below 10⁻⁶ of its mode is listed in `omitted_levels` (one ²¹⁰Po α level). Each β branch has a 65-point CDF of the allowed shape with the non-relativistic Fermi function, an Illustrative_Marker quantity for forbidden transitions such as ⁴⁰K. Branch uncertainties are `null` where the source states none. Two field layouts differ from the Data Models sketch above: the β CDF is per fed level (`levels[].cdf`) rather than per mode (`spectrum_cdf`), because one mode can feed several levels with different endpoints (²²Na, ²⁴Na); and `source` is `{citation, doi, url}` with a per-quantity `provenance` object in place of `{mass, decay, url}`. A stable entry has `half_life_s: null`.
  - *Checks.* `validate.js` reports, with the entry id: a missing citation, mass, half-life or Q uncertainty; a daughter absent from the table; nucleon number or charge not conserved with the emitted and absorbed particles (Req 7.6); a Q-value more than 3σ from the tabulated mass difference; level branches not summing to 1; a γ cascade that does not carry the level energy; a β CDF that is not monotone from 0 to 1. `check.js` validates the committed JSON, regenerates the include in memory and compares it byte for byte, and, when the cache is present, rebuilds the JSON from it and compares that too (skipped, and said so, when the cache is absent, so the check never needs the network). It runs in the Check_Command `spec` stage as the `tables` extension in `clearstack.spec.js`; `node scripts/spec.js tables` runs it alone. The Property 9 property test is task 1.5.
  - *Element set (D4, realism D23).* `layout::EL_SYMS` appends He, Li, Be, B, Ne at indices 16–20 and `N_ELEMENTS` is 21, so every existing `el_idx`, pair cell and Snapshot element id keeps its meaning; `N_ELEMENTS_V1 = 16` names the old count. Realism D23 also listed Al and Si; no committed Nuclide or scene needs them, so they are left for a later task. `el_mass` adds the CIAAW standard atomic weights (conventional values for Li and B). The `EL_TABLE` rows take lj_sig = van der Waals radius (Bondi 1964 for He, Li, Ne; Mantina et al. 2009 for Be, B), the convention of the 16 rows; uffX1/uffD1 from UFF Table 1 (He4+4, Li, Be3+2, B_3, Ne4+4); lj_eps = uffD1, because the 16 rows' lj_eps carry no recorded source; maxBonds = reaxV = the common valence (0 for He and Ne, which also selects the Noble_Wall); reaxKover = reaxCsat = 0.
  - *Pair table and remaps.* `PAIR_TABLE_V1` is the 16-element `pair_table.inc` and `PAIR_TABLE = widen_pair_table(&PAIR_TABLE_V1)` is built at compile time: cell (a, b) moves from a·16 + b to a·21 + b, and every pair with an appended element is `PAIR_NONBONDING` (D_e = r0 = α = 0, noble flag 1, no π term), so it interacts through LJ, and Coulomb when charged, only. `State::load_pair_table` copies a 21-element table as is and reads any other length as a 16-element table exactly as before (cells past a short input keep their value) with the appended pairs non-bonding. `copy_el_table` copies a 21-element table as is, reads the stride-6 and stride-8 16-element formats as before, and fills rows 16–20 from `EL_TABLE`. So the legacy JSON scenes, the fixtures and the browser's 16-element tables load the same cells as before (Req 1.6). `State::new` keeps zeros for the 16×16 block and starts the appended pairs non-bonding.
  - *Charge models.* The per-element arrays grow by five rows, read only for atoms of the new elements: `QEQ_PARAMS` from Open Babel `qeq.txt`; the EEQBC element parameters, Pauling electronegativities and D3 vdW radii from the pinned multicharge 4bb6c96 and mctc-lib 71a21af files by the parsing of `eeqbc-dataset.js`; `SO_EPS` = 0 (He, Li, Be, Ne have no fine structure in the ground term; B is not a Spin_Orbit_Centre while its pairs are non-bonding); no HSTF row and covalent radius 0 for SQE, which covers them as noble at q = 0. Every new value was checked against a fresh download of its source. The loops that run over all elements (the pair-list completeness check, the `so-quench` rebase, the SQE fallback report, the EEQBC r_tail over the elements present) skip noble pairs or absent elements, and the element bitsets stay u32 with a compile-time assertion `N_ELEMENTS ≤ 32` (`MISSING_PAIR_WORDS` sizes the SQE pair bitset). No existing row changed.
  - *JS side (decision).* The page keeps its 16 force-field elements: `EL_SYMBOLS` in `src/sim/elementTable.js` (and the worker copy in `simCoreReads.js`), `ELEMENTS` in `src/data/elements.js`, the Element_Palette, the spawn list, the periodic-table picker, the Orbital_Fits, the splat elements and the audio tables are unchanged. The new rows are LJ-only with an lj_eps no Gate_Test has validated, so offering them in the palette would put unvalidated physics in front of the user. A kernel index 16–20 takes the existing unknown-index fallbacks: no splat element, the largest contact σ, no Element_Note and no Density_Mode fit (`elementTable.test.js` pins this). No scene and no UI path can create such an atom in Phase A before the Composition model; the Snapshot v2 and Inspector tasks (1.11, 1.13) give them a display path.
  - *Wasm.* The vendored build changes because the element tables grow (`node scripts/build-wasm.js`, `wasm_kernel_bg.wasm` sha256 `57418210…`); it stays uncommitted.
  - *Tests.* `wasm-kernel/tests/element_set.rs`: indices only append and SMILES parses the new symbols; every original pair cell survives the widening and every appended pair is `PAIR_NONBONDING`; 16-element pair tables of any length and the stride-6, stride-8 and short element tables load the same cells as the pre-expansion code; one atom of each new element next to a water molecule never bonds and stays finite for 200 frames under `baseline` and for 60 frames under each of the 66 presets. `physics::nuclides` unit tests pin the ³H row, the natural isotopes, the ²⁴ᵐNa isomer and the index ranges. `parse.test.js` and `validate.test.js` cover the parsers, the β CDF, the CSV canonical order, the committed set and each kind of defect.
  - *Bit identity.* `cargo test --release --features cli` passes (495 tests; `start_hashes.rs` in 1438 s), `capture-start.js --check` gives 4946 cells identical, 62 `baseline` cells within `allowed_changes` and 8 load rejections unchanged, `parity-presets.js baseline` gives 38 scenes with 0 mismatched, and the Gate_Tests pass 15/15. No golden file or manifest cell changed.

### New wasm exports

`wasm_set_subatomic(on)`, `wasm_tickle(slot, op)`, `wasm_comp_events()`, `wasm_set_decay_scale(s)`, `wasm_decay_log()`, `get_composition()`, `get_particles()`, `wasm_emit_photon(x, y, dir, wl_nm)`, `wasm_emit_electron(x, y, dir, ke)`, `wasm_source(slot, z, n)`, `wasm_irradiate(slot, kind)`.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Numbering is for this spec and restarts at 1. Each property below is implemented by a single property-based test (Rust `proptest`, or `fast-check` for JS), tagged with the feature name and the property number and title in a comment, at a minimum of 100 iterations.

### Compatibility, determinism, and parity

### Property 1: Existing scenes and presets reproduce their start-of-feature output

*For all* existing Scene_Catalog scenes, KernelConfig_Presets, seeds, and frame counts, with the Subatomic_Layer flag off, the final state hash and the standard output equal the values recorded in the Golden_Test and the Start_Hash_Manifest at the start of this feature, except manifest cells added to `allowed_changes` for a flag-on scene.

**Validates: Requirements 1.2, 1.3, 1.4, 1.5**

### Property 2: Inactive layer leaves legacy random sequences unchanged

*For all* scenes and seeds, the thermostat and plasma-break random sequences are identical whether the Subatomic_Layer flag is on or off.

**Validates: Requirements 6.4**

### Property 3: Derived identity follows the composition

*For all* valid compositions (Z, N, e) the kernel accepts, the derived element equals f(Z), the net integer charge equals Z − e, and the mass equals the Nuclide_Table atomic mass for an explicit N or the Element_Table standard weight for Natural_Mode, updated before the next force evaluation.

**Validates: Requirements 2.2, 2.4**

### Property 4: Composition operations round-trip and invalid ones change nothing

*For all* atoms and operations, an add operation followed by the matching remove operation restores the Atom_Composition and the external-work total within 1e-9 kJ/mol, and an operation that would produce Z < 1, N < 0, e < 0, or a (Z, N) pair absent from the Nuclide_Table leaves the atom unchanged and returns an error code.

**Validates: Requirements 3.6, 3.8**

### Property 5: Any proton count is representable and stays finite

*For all* Z from 1 to the largest Z the Nuclide_Table covers, an atom of that Z is represented by an Element_Table row or by the Unsupported_Fallback, and stepping it produces no panic and no non-finite position, velocity, or force.

**Validates: Requirements 4.3**

### Property 6: CLI, Wasm, and Worker give bitwise-equal results

*For all* scenes, seeds, presets, and frame counts, the final state hash, the per-atom Z, N, e, and net charge, the Decay_Log, the Composition_Events, and the Radiation_Particle buffer from the Wasm_Build and the Sim_Worker are bitwise equal to those from the CLI_Harness.

**Validates: Requirements 5.6, 6.5**

### Property 7: Runs are reproducible across repeats

*For all* scenes, seeds, and frame counts, running the CLI_Harness twice with the same inputs produces byte-identical output, including the Decay_Log, Composition_Events, and the Radiation_Particle buffer.

**Validates: Requirements 6.3**

### Property 8: Composition round-trips through the Snapshot

*For all* Atom_Compositions the kernel accepts, encoding the composition into the Snapshot layout and decoding the Snapshot yields the same (Z, N, e) and net charge.

**Validates: Requirements 2.7**

### Reference tables

### Property 9: Generated tables equal their source and are fully cited

*For all* Reference_Table entries, the generated Rust include equals the JSON source, every entry carries a source and the required uncertainties, and every tabulated decay conserves proton-plus-neutron count and charge with its emitted particles and names a daughter Nuclide that is present in the Nuclide_Table.

**Validates: Requirements 7.4, 7.5, 7.6**

### Decay

### Property 10: Decay decisions follow the per-frame probability

*For all* decay constants λ, Decay_Clock factors s, and frames, an atom decays exactly when the keyed Random_Stream draw is below p = 1 − exp(−λ·s·Δt_frame).

**Validates: Requirements 8.1**

### Property 11: Decay events conserve nucleons, charge, momentum, and energy

*For all* Decay_Events, the daughter proton-plus-neutron count plus emitted nucleons equals the parent's, the daughter charge plus emitted-particle charge equals the parent's, the daughter momentum plus emitted-particle momentum equals the parent's within 1e-9 relative, and the total energy including the Q-value is accounted within 1e-6 relative.

**Validates: Requirements 10.1, 10.2, 10.3, 10.4, 10.5**

### Property 12: Decay statistics match the half-life

*For all* seeds of a scene with at least 1000 atoms of one radioactive Nuclide, the half-life fitted from the surviving-atom count, divided by the Decay_Clock factor, lies within the 3σ binomial band of the Nuclide_Table half-life.

**Validates: Requirements 9.5**

### Property 13: The Decay_Clock does not change a no-decay trajectory

*For all* scenes with no radioactive atom and all Decay_Clock factors, the final state hash is independent of the Decay_Clock factor.

**Validates: Requirements 9.3**

### Particles and interactions

### Property 14: Interactions close momentum and energy and stay finite

*For all* interaction scenes with no thermostat, the Observables energy-bookkeeping sum (atom kinetic, potential, particle, rest-mass, ionization, escaped) is constant within 1e-6 relative, the momentum given to atoms plus the momentum of remaining Radiation_Particles equals the pre-interaction momentum within 1e-9 relative, and no atom has a non-finite position, velocity, or force.

**Validates: Requirements 13.2, 13.3, 13.5**

### Property 15: The particle buffer bounds itself without stopping the run

*For all* spawn sequences, the live Radiation_Particle count never exceeds the buffer capacity, particles beyond capacity are counted in the overflow counter, the run continues, and the step loop allocates no heap memory.

**Validates: Requirements 11.3, 11.6**

### Property 16: Photoelectric emission respects the binding threshold

*For all* photon energies and atoms, an electron is emitted only when the photon energy exceeds the atom's binding energy, and the emitted electron's kinetic energy equals the photon energy minus the binding energy.

**Validates: Requirements 12.2, 12.3**

### Property 17: The Compton shift follows the formula

*For all* scattering angles θ, the photon wavelength shift applied equals (h / m_e c)(1 − cos θ) within tolerance.

**Validates: Requirements 12.4**

### Property 18: Annihilation produces two opposite 511 keV photons

*For all* positron-electron annihilation inputs, exactly two photon Radiation_Particles are produced, each of 511 keV, with momenta that sum to the pre-annihilation momentum within tolerance.

**Validates: Requirements 12.7**

### Excitation and X-rays

### Property 19: Hydrogen Balmer lines match the Rydberg formula

*For all* hydrogen transitions from n ≥ 3 to n = 2, the emitted wavelength matches 1/λ = R(1/2² − 1/n²) within the stated tolerance.

**Validates: Requirements 14.6**

### Property 20: Excitation conserves energy between photon and level change

*For all* absorptions and spontaneous emissions, the atom's energy-level change equals the absorbed or emitted photon energy within 1e-6 relative.

**Validates: Requirements 14.7**

### Property 21: Characteristic Kα rises with Z and follows Moseley

*For all* covered elements, the characteristic Kα energy increases with Z and lies within the stated tolerance of the Moseley value 10.2 eV·(Z − 1)².

**Validates: Requirements 16.6**

## Error Handling

- **Invalid composition operation.** `apply_op` validates before mutating; on `ZBelowOne`, `NNegative`, `NeNegative`, `NoNuclide`, or `BadSlot` it returns the error and leaves the atom unchanged (Property 4). `wasm_tickle` returns the code; the Inspector disables a button that would be invalid for the selected atom.
- **Unknown or unsupported element.** A Z without a force-field row uses the Unsupported_Fallback and sets the marker rather than failing (Property 5). The Inspector labels it.
- **Buffer capacity.** The Decay_Log, Composition_Events, and Radiation_Particle buffers are fixed-capacity; overflow drops the newest entry and increments an Observables overflow counter without allocation or stopping the run (Property 15). A pending-ops ring full at enqueue drops the op and counts it.
- **Non-finite guard.** After the interaction pass, a finiteness check scans active atoms and in-flight particles; a non-finite value sets an Observables fault code and stops the step, and the property test asserts it never fires on valid scenes (Property 14).
- **Scene rejection.** A scene whose Subatomic_Layer preset is incompatible with the box (for example a long-range electrostatics preset on a small box, inherited from realism) is rejected at load with a message naming the box, leaving the state empty, as `load_scene_checked` already does.
- **Reference-table failure.** `scripts/tables/subatomic/check.js` exits non-zero naming the entry when a generated include differs from its JSON source or an entry lacks a source or uncertainty (Property 9); it runs in the Check_Command `spec` stage.
- **Snapshot version mismatch.** `simProtocolDecode.js` reads the header version and decodes a version-1 Snapshot (no composition or particle blocks) without error, so an older worker build still renders.

## Testing Strategy

### Libraries and placement

- **Rust kernel:** `proptest` for properties (256 cases for pure functions, 100 for kernel-state properties, 32 for binary-spawning parity), example/edge tests with `#[test]`, and an `alloc.rs`-style no-allocation test extended to the new engines. Files under `wasm-kernel/tests/` (for example `subatomic_inactive.rs`, `composition_ops.rs`, `decay_conservation.rs`, `particles_closure.rs`, `excitation_lines.rs`, `xray_moseley.rs`, `start_hashes.rs` extension).
- **JavaScript:** `node --test` with `fast-check` for snapshot round-trip and worker parity; web-test-runner for the Inspector, the Radiation toolbar, particle rendering, and the Geiger channel. Every JS/CSS file added or changed passes `node scripts/spec.js code lines|tests|imports` (≤150 lines, `#` aliases; worker-scope relative imports). Never run `node scripts/spec.js all`.
- **Validation and parity:** `scripts/validate/tests/subA.js`…`subD.js` register the Target_Tests; `scripts/diag/parity-presets.js` and `scripts/parity/experiments.js` extend to the new scenes and presets; `scripts/golden/capture-start.js --check --add-new` guards the manifest.

### Dual approach

- **Property tests** (the 21 properties) verify the universal guarantees: backward-compat regression, derived identity, round-trips, parity, determinism, conservation, closure, thresholds, and the Rydberg/Moseley relations.
- **Unit and example tests** cover the concrete mechanisms the properties do not: the flag plumbing, CLI print columns, each decay mode with a fixed key, each interaction path, the version-1 decode fallback, the Illustrative_Marker presence, and the toolbar/audio wiring.
- **Integration tests** (Validation_Suite Target_Tests) compare measured quantities with the sourced Reference_Tables: half-life fit, Moseley Kα trend, hydrogen Balmer lines, photoelectric threshold, Compton shift, and 511 keV annihilation.
- **Performance tests** (perf harness Target_Tests) measure the Reference_Device frame rate for `knallgas_3d` (≥57 fps) and `water_liquid` (≥28.5 fps) with the flag on, and the CLI mean frame time for `water_cluster` and `knallgas_3d` (≤1.05× start-of-feature). A single measurement each; running them 100× adds no value.

### Why some criteria have no property

UI wiring (Inspector fields, toolbar context, particle sprites, audio routing), CLI option plumbing, scene presence, documentation, and the honesty labels are example, integration, or smoke checks: their behaviour does not vary meaningfully with a random input, or they test an external surface (the DOM, the audio graph, a measured frame rate) rather than kernel logic. The performance and validation-target criteria are integration tests against fixed references, not property tests.

## Risks

- **R1. Snapshot-size growth.** The composition and particle blocks widen every Snapshot. Mitigation: the blocks are per-atom small (5 floats) and particle-count-bounded; the triple buffer already sizes per frame. Measured against the render budget (Req 21).
- **R2. Determinism of frame-boundary sampling.** Drawing per atom and per particle at the frame boundary must stay order-independent of thread count in the Matrix_Sweep. Mitigation: keyed Random_Streams with slot and draw-index in the key (no shared counter), the realism determinism-repeat test extended to the new streams.
- **R3. Energy closure with illustrative cross sections.** Illustrative magnitudes must still conserve energy and momentum per event. Mitigation: the ledger and the per-event momentum balance are enforced in code and checked by Property 14, independent of the cross-section magnitude.
- **R4. Scope creep from "as much as we can".** Mitigation: Phase E items are documentation only (Req 24); each phase has a checkpoint, and the open decisions below bound the first build.
- **R5. Coexistence with parked realism physics.** The composition type overlaps the realism Phase C sketch. Mitigation: this spec owns composition behind its flag, builds presets on the current `BASELINE` without editing it, and does not touch the parked gates; a later realism resume converges on the same type.

## Open Decisions

Recorded with a recommended default and the alternatives, per the maintainer's standing approval to proceed. Each can be revised at a phase checkpoint without reworking earlier phases.

- **OD1. Atom_Capacity for the new buffers.** *Default:* size the composition, level, and particle buffers to the current `MAX_ATOMS = 512` like the existing buffers, and keep `MAX_PARTICLES = 512`, `MAX_DECAY_LOG = 256`. *Alternatives:* adopt the realism-expansion scene-load Atom_Capacity (up to 4096) now, which is more work and touches `types.rs` widely; or make the particle cap per-scene. *Reason for default:* smallest change that meets every requirement; capacity can grow later without changing behaviour (the hash is capacity-independent).
- **OD2. Charged-particle fields in v1.** *Default:* ballistic motion only (no field) for electrons, positrons, and alphas, as Req 11.5 allows, with a per-scene field flag reserved. *Alternatives:* a simple uniform or Coulomb field now. *Reason:* fields add cost and a parity surface for little teaching gain in v1; the flag keeps the door open.
- **OD3. Decay_Clock scope.** *Default:* a per-scene factor with a CLI/worker override, one global clock per run. *Alternatives:* per-nuclide clocks (lets a fast and a slow nuclide show together). *Reason:* one clock is simpler and matches the tritium and chain demos; per-nuclide is a later refinement.
- **OD4. Spectrum accumulation site.** *Default:* the kernel exposes emitted-photon wavelengths in the Snapshot and the UI accumulates the Spectrum_Readout histogram. *Alternatives:* the kernel keeps the histogram. *Reason:* keeping the histogram in the UI keeps the kernel lean and the parity surface small; the readout is a display, not a validated quantity, so it need not be in the hash.
- **OD5. Antineutrino display.** *Default:* record the antineutrino as escaped energy and do not render it. *Alternatives:* draw it as a faint non-interacting track. *Reason:* it never interacts; showing it adds particles for no interaction. A toggle can add it later.
- **OD6. Excitation level depth.** *Default:* hydrogen exact (Rydberg) plus a small committed set of strong lines per other element (enough for the sodium D line and flame colours). *Alternatives:* a fuller term diagram per element. *Reason:* strong lines give the visible teaching result at a small, sourced table; depth can grow per element on demand.
- **OD7. X-ray inner-shell model.** *Default:* a single K-shell vacancy per atom with Kα/Kβ fill, Moseley or tabulated energies. *Alternatives:* L-shell lines and multi-vacancy cascades. *Reason:* Kα/Kβ is the classic X-ray-tube result; higher shells are a later addition.
- **OD8. First build order of Phase B scenes.** *Default:* tritium decay first (simplest, one mode, clean β⁻ spectrum and the ³He product), then the decay chain. *Alternatives:* start with an α emitter for the visible recoil. *Reason:* tritium is the maintainer's named demo and the smallest conservation test.

## Future Work (deferred roadmap, out of scope for this spec — Req 24)

Recorded, not built. No task in this spec implements any of these.

1. **Nucleon and quark structure inside the nucleus.** Give the nucleus explicit protons and neutrons (and illustrative quark triplets, as the Inspector already draws) with a binding model, so the mass defect and the exploding erase have a physical basis. First, because the exploding erase and fission/fusion depend on a binding-energy model.
2. **The exploding erase.** The canvas-first-ui spec deferred an erase that, once nuclei are modelled, releases the nuclear Binding_Energy_Release (the mass defect from the Nuclide_Table) as particles that affect neighbours. Built on item 1; it is the maintainer's named "sounds like fun" feature. It reuses the Particle_System and the Impulse_Channel; the energy is the mass defect, so it needs the binding model to be honest rather than a fixed number.
3. **Fission and fusion.** Neutron-induced fission and light-nucleus fusion, with the Q-values from the Nuclide_Table. After item 1; shares the decay and particle machinery.
4. **Pair production.** A high-energy photon near a nucleus producing an electron-positron pair — the inverse of the annihilation this spec builds. After the X-ray/γ work of Phase D, since it needs γ photons above 1.022 MeV.
5. **Tunnelling.** The realism-expansion spec already designs and plans hydrogen tunnelling (its Requirement 36, the Feynman–Hibbs `fh-tunnel` preset, parked before its Phase D). This roadmap does not duplicate it; if a subatomic tunnelling demo is wanted (for example α-decay tunnelling through the Coulomb barrier), it builds on item 1 and cites the realism tunnelling model. Noted per Req 24.2.
6. **Spin and Stern–Gerlach.** Give particles a spin label and a Stern–Gerlach scene that splits a beam in an inhomogeneous field. After the charged-particle field option (OD2); mostly a rendering and a field addition.
7. **Pauli shell-filling visualisation.** Show the electron configuration filling shells by the Pauli principle, tied to the existing orbital-cloud renderer. A UI addition on the composition model; low physics risk.
8. **The double slit.** An interference demo for photons or electrons. Last, because it needs a wave treatment the classical kernel does not have and is the furthest from the current model.

**Ordering reason:** items 1–4 form a dependency chain rooted in a nuclear binding model (nucleons → erase/fission/fusion → pair production), which is the maintainer's main excitement and unlocks the most confirmed behaviours; items 5–7 are smaller additions on the models this spec and realism build; the double slit (8) is last because it needs physics outside the classical kernel.
