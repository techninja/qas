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

### 3. Random streams (Req 6)

`rng.rs` gains `Stream::Excite = 6` and `Stream::Xray = 7` (the enum already has Decay, Particle). All new draws use `rng::uniform`/`normal`/`isotropic` keyed by `(st.rng_seed, stream, st.frame_count, 0, slot, k)` at the frame boundary. No new state; the legacy thermostat and plasma generators are untouched (Property 8). A reference-value test pins the new stream ids.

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

### 10. Radiation toolbar, tools, and rendering (Req 17, 18)

- `toolbarContexts.js::CONTEXTS` appends `{ key: 'radiation', label: 'Radiation', tint: <checked ≥3:1>, items: ['photon','electron','source','geiger','spectrometer'] }`; each Tool belongs to the Radiation context. The Irradiate action is a control in that context acting on the Selection.
- Tool modules under `src/pages/sandbox/` in the field-router style (`sandboxFieldRadiation*.js`): Photon_Source (wavelength picker → `emitPhoton`), Electron_Gun (energy → `emitElectron`), Radioactive_Source (Nuclide picker → `source`/`tickle`), Geiger_Counter (region count), Spectrometer (opens Spectrum_Readout). Two-finger Camera gestures, Tool_Chip, and Mode_Chip rules inherited from canvas-first-ui.
- Rendering: a Radiation_Particle pass (`src/sim/rendererParticles.js`, ≤150 lines) draws particles from the Snapshot; `src/sim/particlePalette.js` maps wavelength → colour (visible) and a labelled non-visible palette (UV/X/γ); electrons and alphas are distinct sprites with short trails. No main-thread kernel calls.

### 11. Audio (Req 19)

- `audioChannels.js::CHANNELS` gains `geiger: channel('events', <level>)`; `CHANNEL_NAMES`, `MIX_DEFAULTS`, `CALM_CAPS`, and the migration follow automatically. A `src/utils/audioGeiger.js` plays one click per detected particle (voice-budgeted), and the Excitation emission lines play as Element_Note-scaled tones. Soft_Start, master fader, Calm_Preset, and the voice budget all apply (Req 19.4, 19.5).

### 12. Scenes, catalog, gallery (Req 20)

- New `subatomic: true` scenes in `scenes.rs`: `tritium_decay` (T → ³He + e⁻ + ν̄), `decay_chain` (α, β⁻, β⁺ emitters), `flame_sodium` (and the knallgas flash with the flag on), `xray_tube` (electron beam onto a target), plus small demo scenes per tool. Each gets an `experimentCatalogSubatomic.js` entry and a Lab_Gallery card.
- Golden: `capture-start.js --check --add-new` appends the new cells; existing cells unchanged. Parity: `parity-presets.js` and `scripts/parity/experiments.js` pick up new scenes from `--list-scenes`.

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

### New wasm exports

`wasm_set_subatomic(on)`, `wasm_tickle(slot, op)`, `wasm_set_decay_scale(s)`, `wasm_decay_log()`, `get_composition()`, `get_particles()`, `wasm_emit_photon(x, y, dir, wl_nm)`, `wasm_emit_electron(x, y, dir, ke)`, `wasm_source(slot, z, n)`, `wasm_irradiate(slot, kind)`.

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
