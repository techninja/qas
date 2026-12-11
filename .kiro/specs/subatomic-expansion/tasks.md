# Implementation Plan: Subatomic Expansion

## Overview

The work runs in five phases, each ending with a checkpoint that stops for the maintainer:

1. **Phase A — Composition foundation.** The Subatomic_Layer flag and the frame-pipeline gate, start-of-feature hashes, the Nuclide_Table and element-set expansion, the Atom_Composition model and Composition_API, the unsupported-element fallback, Snapshot v2, the Inspector composition display, and CLI/Wasm/Worker parity. Zero change to existing presets.
2. **Phase B — Decay and particles.** The Energy ledger, the Decay_Engine and Decay_Clock, the Particle_System and transport, decay products and conservation, the radiation-to-MD coupling, the tritium and decay-chain scenes, the Radiation context and particle rendering, the Geiger audio channel, and the half-life validation target.
3. **Phase C — Photons and excitation.** The Spectral_Table, the Excitation_Engine (absorption, spontaneous emission), flame and thermal excitation, the Photon_Source tool, the photoelectric/Compton/annihilation interactions, the Spectrum_Readout and Spectrometer, emission-line audio, and the Balmer/photoelectric/Compton/annihilation targets.
4. **Phase D — Electrons and X-rays.** The Xray_Table and stopping-power table, the Electron_Gun, the Xray_Engine (characteristic Kα/Kβ and bremsstrahlung), the X-ray-tube scene, the Moseley target, and the performance verification.
5. **Phase E — Deferred roadmap only.** Record the later phases without building them.

Languages follow the design: Rust in `wasm-kernel/` (tests with `proptest`) and JavaScript ES modules in `scripts/` and `src/` (tests with `node --test` + `fast-check`, browser tests with web-test-runner). Every JS/CSS file added or changed passes `node scripts/spec.js code lines|tests|imports` (≤ 150 lines, `#` import aliases; worker-scope files use relative imports); no task runs `node scripts/spec.js all`. Rust kernel files stay modular in the `physics::` layout.

**Opt-in, byte-identical off (every task).** Every new process is gated by `State.subatomic`; while off, `state_hash`, the Golden_Test, and the Start_Hash_Manifest are byte-identical (Property 1). New scenes set the flag on and get their own golden baselines and manifest cells via `capture-start.js --add-new`. No task edits an existing KernelConfig_Preset, scene, or the realism-expansion parked physics.

**Determinism and parity (every kernel task).** Every stochastic decision draws from a counter-based Random_Stream at the frame boundary, so the CLI_Harness, the Wasm_Build, and the Sim_Worker stay bitwise equal (Properties 6, 7) and the legacy thermostat and plasma sequences are untouched (Property 2).

## Tasks

- [x] 1. Phase A: Composition foundation
  - [x] 1.1 Add the Subatomic_Layer flag and gate the frame pipeline
    - `scenes.rs`: `SceneDef.subatomic: bool` (false for every existing scene); `config.rs`: `KernelConfig.subatomic: bool` built as `{ name, subatomic: true, ..BASELINE }` for new presets only; `types.rs`: `State.subatomic` set at scene load from `scene.subatomic || cfg.subatomic`; `integrator.rs::step_frame_inner` wraps a `subatomic_frame(st)` stub in `if st.subatomic { … }`; `wasm_set_subatomic` export and a `--subatomic` CLI flag
    - Design Component 1, D1. `BASELINE`, `legacy-40a8639`, and every existing scene stay byte-identical
    - _Requirements: 1.1, 1.5, 1.6_

  - [x] 1.2 Add the new Random_Stream ids and confirm start-of-feature hashes
    - `rng.rs`: add `Stream::Excite = 6`, `Stream::Xray = 7` with a reference-value test; run `node scripts/golden/capture-start.js` and confirm the manifest and golden files are unchanged with the flag off
    - _Requirements: 1.2, 6.1, 6.4_

  - [x] 1.3 Write the start-of-feature regression test (required)
    - `wasm-kernel/tests/subatomic_inactive.rs` replays every Start_Hash_Manifest cell and the Golden_Test with the new code present and the flag off; only `allowed_changes` cells may differ; assert the legacy thermostat/plasma draws are unchanged
    - Required: it is the regression net for every later task
    - **Property 1: Existing scenes and presets reproduce their start-of-feature output**
    - **Validates: Requirements 1.2, 1.3, 1.4, 1.5**
    - **Property 2: Inactive layer leaves legacy random sequences unchanged**
    - **Validates: Requirements 6.4**

  - [x] 1.4 Build the Nuclide_Table and expand the element set
    - `scripts/tables/subatomic/build.js` fetches NUBASE2020/AME2020/NNDC for the committed Nuclides and daughters, writes `reference/nuclides.subatomic.v1.json` and `wasm-kernel/src/tables/nuclides.inc`; `check.js` regenerates in memory and fails on any difference or missing source/uncertainty, run in the Check_Command `spec` stage; `EL_SYMS` gains at least He, Li, Be, B, Ne; `N_ELEMENTS` bumped; `copy_el_table`/`load_pair_table` remap 16-element inputs; new pairs non-bonding (noble flag) per D4/D23
    - _Requirements: 4.1, 7.1, 7.4, 7.5, 7.6_

  - [ ]* 1.5 Write the property test for the generated tables
    - `scripts/tables/subatomic/check.test.js` and `wasm-kernel/tests/nuclide_table.rs`
    - **Property 9: Generated tables equal their source and are fully cited**
    - **Validates: Requirements 7.4, 7.5, 7.6**

  - [x] 1.6 Implement the Atom_Composition model
    - `wasm-kernel/src/physics/composition.rs`: `Composition { z, n, ne, nuclide, unsupported }`, `N_NATURAL`, `NO_NUCLIDE`, `derive(st, slot)` rewriting `el_idx`, LJ/reax columns, mass, net charge; load from `el_idx` and SMILES isotope/charge brackets; Natural_Mode keeps the stored mass; Unsupported_Fallback (inert LJ-only, noble flag) with the marker; `--atoms` prints `z n ne q nuclide`
    - Design Components 2, D2, D3, D4
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 4.1, 4.2, 4.4_

  - [ ]* 1.7 Write the property test for derived identity
    - `wasm-kernel/tests/composition_derive.rs`
    - **Property 3: Derived identity follows the composition**
    - **Validates: Requirements 2.2, 2.4**

  - [ ]* 1.8 Write the property test for representability
    - `wasm-kernel/tests/composition_any_z.rs`: build and step an atom for every Z up to the table max
    - **Property 5: Any proton count is representable and stays finite**
    - **Validates: Requirements 4.3**

  - [x] 1.9 Implement the Composition_API and the pending-ops ring
    - `composition::apply_op` with the six operations, validation and error codes, momentum-preserving mass change booked as external work, Composition_Event (`MAX_COMP_EVENTS = 128`); `st.pending_ops` ring drained at the frame boundary; CLI `--tickle <frame>:<slot>:<op>`; `wasm_tickle`, `wasm_comp_events` exports
    - Design Component 2
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7_

  - [ ]* 1.10 Write the property test for composition operations
    - `wasm-kernel/tests/composition_ops.rs`
    - **Property 4: Composition operations round-trip and invalid ones change nothing**
    - **Validates: Requirements 3.6, 3.8**

  - [x] 1.11 Extend the Snapshot to v2 with composition
    - `src/sim/simProtocolLayout.js` bumps a `VERSION` field and adds the per-atom `[z, n, ne, netCharge, flags]` block and a particle-count placeholder; `src/sim/simCoreSnapshot.js` writes it from a new `get_composition` export; `src/sim/simProtocolDecode.js` decodes and keeps a version-1 path; `lib.rs` `get_composition`
    - _Requirements: 2.7, 5.1, 5.2_

  - [ ]* 1.12 Write the property test for the Snapshot round trip
    - `src/sim/simProtocol.composition.test.js`
    - **Property 8: Composition round-trips through the Snapshot**
    - **Validates: Requirements 2.7**

  - [x] 1.13 Show composition in the Inspector
    - `src/sim/inspectorAtom.js`, `inspectorPanel.js`: show protons, neutrons, electrons, nuclide symbol, and stability from the Snapshot v2; the add/remove buttons send one `tickle` Command through `simClient.tickle(id, op)`; label an Unsupported_Element; nothing calls the kernel on the main thread
    - _Requirements: 5.3, 5.4, 5.5, 23.4_

  - [x] 1.14 Extend parity and golden to composition
    - `scripts/parity/experiments.js` and `scripts/diag/parity-presets.js` compare the Z/N/e/charge bits and Composition_Events; add a small composition demo scene (`subatomic: true`) with an `experimentCatalogSubatomic.js` entry; `capture-start.js --check --add-new` records its cells, leaving existing cells unchanged
    - _Requirements: 5.6, 6.5, 20.1, 20.4, 20.5_

  - [x] 1.15 Write the parity and determinism property test (required)
    - `wasm-kernel/tests/subatomic_parity.rs` and `scripts/parity/experiments.test.js`: CLI vs Wasm vs Worker final hash, composition, and events; two CLI runs byte-identical
    - Required: every later phase depends on parity holding
    - **Property 6: CLI, Wasm, and Worker give bitwise-equal results**
    - **Validates: Requirements 5.6, 6.5**
    - **Property 7: Runs are reproducible across repeats**
    - **Validates: Requirements 6.3**

- [-] 2. Checkpoint - Phase A composition
  - `npm run check` passes; the Golden_Test and Start_Hash_Test pass (Property 1); the 15 Gate_Tests pass; the composition demo scene round-trips CLI/Wasm/Worker; the Inspector shows p/n/e and nuclide. Ensure all tests pass, ask the user if questions arise.

- [ ] 3. Phase B: Decay and particles
  - [ ] 3.1 Implement the Energy ledger
    - `wasm-kernel/src/physics/ledger.rs`: the eight columns (atom KE, PE, particle KE, rest-mass, ionization, escaped, thermostat, external); Observables extension with `ledger_sum`, `ledger_drift_max`, and the overflow counters
    - Design Component 6, D7
    - _Requirements: 13.3, 13.4_

  - [ ] 3.2 Implement the Decay_Engine and Decay_Clock
    - `wasm-kernel/src/physics/decay.rs`: per-Nuclide λ and per-frame `p = −expm1(−λ·s·Δt_frame)`; keyed draws on the `Decay` stream; modes α, β⁻, β⁺, EC, γ; `Decay_Log` (`MAX_DECAY_LOG = 256`) with overflow counting; `st.decay_scale`; CLI `--decay-scale` and Decay_Events in `--events`; `wasm_set_decay_scale`, `wasm_decay_log`
    - Design Component 4, D5, D11
    - _Requirements: 8.1, 8.2, 8.3, 8.8, 8.9, 9.1, 9.2, 9.3, 9.4_

  - [ ]* 3.3 Write the property test for decay probability
    - `wasm-kernel/tests/decay_probability.rs`
    - **Property 10: Decay decisions follow the per-frame probability**
    - **Validates: Requirements 8.1**

  - [ ]* 3.4 Write the property test for the Decay_Clock
    - `wasm-kernel/tests/decay_clock.rs`
    - **Property 13: The Decay_Clock does not change a no-decay trajectory**
    - **Validates: Requirements 9.3**

  - [ ] 3.5 Implement the Particle_System and transport
    - `wasm-kernel/src/physics/particles.rs`: the capped SoA (`MAX_PARTICLES = 512`), `spawn` (drops and counts on overflow), `transport` (ballistic 25 pm segments, periodic wrap, escape to the ledger), field-off default per OD2; no step-loop allocation
    - Design Component 5, D6
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6_

  - [ ] 3.6 Wire decay products to particles and close conservation
    - `decay.rs` emits the mode's particles (α → He nucleus, β⁻ electron + escaped antineutrino, β⁺ positron, γ photon, EC); daughter (Z, N) and recoil from exact momentum balance; antineutrino as escaped energy per OD5; ledger updated
    - _Requirements: 8.4, 8.5, 8.6, 8.7, 10.1, 10.2, 10.3, 10.4, 10.5_

  - [ ]* 3.7 Write the property test for decay conservation
    - `wasm-kernel/tests/decay_conservation.rs`
    - **Property 11: Decay events conserve nucleons, charge, momentum, and energy**
    - **Validates: Requirements 10.1, 10.2, 10.3, 10.4, 10.5**

  - [ ]* 3.8 Write the property test for the particle buffer
    - `wasm-kernel/tests/particles_capacity.rs` and the `alloc.rs` extension
    - **Property 15: The particle buffer bounds itself without stopping the run**
    - **Validates: Requirements 11.3, 11.6**

  - [ ] 3.9 Couple radiation to molecular dynamics and close the ledger
    - `particles::interact` at the frame boundary: ionisation by a charged particle (deposit, `apply_op(.., Ionization)`), electron capture (`apply_op(.., Capture)`), momentum and energy through the Impulse_Channel, the per-atom KE cap, the ledger closure, and the non-finite guard
    - Design Components 5, 6, D7
    - _Requirements: 12.1, 12.5, 12.6, 13.1, 13.2, 13.3, 13.4, 13.5_

  - [ ]* 3.10 Write the property test for interaction closure
    - `wasm-kernel/tests/particles_closure.rs`
    - **Property 14: Interactions close momentum and energy and stay finite**
    - **Validates: Requirements 13.2, 13.3, 13.5**

  - [ ] 3.11 Add the decay scenes, catalog, and gallery cards
    - `scenes.rs`: `tritium_decay` (T → ³He + e⁻ + ν̄, `subatomic: true`) and `decay_chain` (α, β⁻, β⁺ emitters), tritium first per OD8; `experimentCatalogSubatomic.js` entries and `labGallery` cards; `capture-start.js --add-new` records the new cells only
    - _Requirements: 20.1, 20.2, 20.3_

  - [ ]* 3.12 Write the property test for decay statistics
    - `wasm-kernel/tests/decay_statistics.rs`: ≥ 1000-atom scene, exponential fit, 3σ binomial band
    - **Property 12: Decay statistics match the half-life**
    - **Validates: Requirements 9.5**

  - [ ] 3.13 Add the Radiation context, the Radioactive_Source tool, and particle rendering
    - `src/utils/toolbarContexts.js` appends the `radiation` Interaction_Context; `src/pages/sandbox/sandboxFieldRadiation*.js` for the Radioactive_Source and Geiger_Counter; `src/sim/rendererParticles.js` draws particles from the Snapshot; `src/sim/particlePalette.js` maps wavelength → colour and the non-visible palette; electrons/alphas as distinct sprites with trails; two-finger Camera, Tool_Chip, Mode_Chip inherited
    - _Requirements: 17.1, 17.4, 17.5, 17.8, 18.1, 18.3, 18.4, 18.5_

  - [ ] 3.14 Add the Geiger audio channel
    - `src/utils/audioChannels.js` gains the `geiger` Mixer_Channel; `src/utils/audioGeiger.js` plays one voice-budgeted click per detected particle; the Geiger_Counter count feeds it; Soft_Start, master fader, and Calm_Preset apply
    - _Requirements: 19.1, 19.2, 19.4, 19.5_

  - [ ] 3.15 Register the Phase B validation and parity
    - `scripts/validate/tests/subB.js` registered in `scripts/validate/registry.js`: a half-life fit Target_Test against the Nuclide_Table; parity extended to the decay scenes; the 15 Gate_Tests stay green
    - _Requirements: 20.4, 20.6, 22.1, 22.7_

  - [ ] 3.16 Document Phase B and mark the illustrative quantities
    - `docs/physics-subatomic-decay.md` (decay kinematics, the Decay_Clock, the particle transport, the ledger, the exact-versus-illustrative split); the Decay_Clock factor shown next to half-lives and counts; Illustrative_Markers in the UI
    - _Requirements: 23.1, 23.3, 25.5_

- [ ] 4. Checkpoint - Phase B decay and particles
  - The tritium and decay-chain scenes run; the half-life Target_Test passes within tolerance; decay conserves nucleons, charge, momentum, and energy (Property 11); the ledger closes (Property 14); the Geiger clicks; Golden_Test, Property 1, and the 15 Gate_Tests pass. Ensure all tests pass, ask the user if questions arise.

- [ ] 5. Phase C: Photons and excitation
  - [ ] 5.1 Build the Spectral_Table
    - `scripts/tables/subatomic/build.js` adds the spectral source; `reference/spectra.subatomic.v1.json` (hydrogen marked `rydberg`, strong NIST ASD lines for the others including the sodium D doublet) and `wasm-kernel/src/tables/spectra.inc`; `check.js` covers it
    - _Requirements: 7.2, 7.4, 7.5_

  - [ ] 5.2 Implement the Excitation_Engine
    - `wasm-kernel/src/physics/excitation.rs`: discrete levels per element (hydrogen from the Rydberg formula), `level`/`level_timer` per atom, absorption of a matching photon, spontaneous emission after a sampled lifetime on the `Excite` stream, emitted photons into the Particle_System
    - Design Component 7, D9
    - _Requirements: 14.1, 14.2, 14.3, 14.7_

  - [ ]* 5.3 Write the property test for Balmer lines
    - `wasm-kernel/tests/excitation_balmer.rs`
    - **Property 19: Hydrogen Balmer lines match the Rydberg formula**
    - **Validates: Requirements 14.6**

  - [ ]* 5.4 Write the property test for excitation energy conservation
    - `wasm-kernel/tests/excitation_energy.rs`
    - **Property 20: Excitation conserves energy between photon and level change**
    - **Validates: Requirements 14.7**

  - [ ] 5.5 Add flame and thermal excitation and the visible palette
    - `excitation.rs`: collisional excitation at high temperature on the `Excite` stream, sodium relaxing near 589 nm, the knallgas flash with the flag on without changing its MD trajectory; `src/sim/particlePalette.js` colours a visible photon by wavelength; the rate is an Illustrative_Marker
    - _Requirements: 14.4, 15.1, 15.2, 15.4, 15.5, 18.1_

  - [ ] 5.6 Add the Photon_Source tool and the photon interactions
    - `particles::interact` adds photoabsorption/photoelectric (threshold behaviour), Compton (Δλ = λ_C(1 − cos θ)), and positron annihilation (two 511 keV photons); `src/pages/sandbox/sandboxFieldRadiation*.js` Photon_Source with a wavelength picker sending `emitPhoton`; `wasm_emit_photon`, `emitPhoton` worker command
    - Design Component 5
    - _Requirements: 12.2, 12.3, 12.4, 12.7, 17.2_

  - [ ]* 5.7 Write the property test for the photoelectric threshold
    - `wasm-kernel/tests/photoelectric.rs`
    - **Property 16: Photoelectric emission respects the binding threshold**
    - **Validates: Requirements 12.2, 12.3**

  - [ ]* 5.8 Write the property test for the Compton shift
    - `wasm-kernel/tests/compton.rs`
    - **Property 17: The Compton shift follows the formula**
    - **Validates: Requirements 12.4**

  - [ ]* 5.9 Write the property test for annihilation
    - `wasm-kernel/tests/annihilation.rs`
    - **Property 18: Annihilation produces two opposite 511 keV photons**
    - **Validates: Requirements 12.7**

  - [ ] 5.10 Add the Spectrum_Readout, the Spectrometer tool, and the flame scene
    - `src/sim/spectrumReadout.js` accumulates emitted wavelengths (intensity vs wavelength) per OD4; the Spectrometer opens it; `scenes.rs` `flame_sodium` scene with its catalog entry and gallery card; `capture-start.js --add-new`
    - _Requirements: 14.5, 15.3, 17.6, 20.1, 20.3_

  - [ ] 5.11 Add emission-line audio tones
    - a visible emission line plays a tone whose pitch follows the element's Element_Note scale or the line wavelength, voice-budgeted, Soft_Start and Calm_Preset applied
    - _Requirements: 19.3_

  - [ ] 5.12 Register the Phase C validation and parity
    - `scripts/validate/tests/subC.js`: Balmer-line, photoelectric-threshold, Compton-shift, and 511 keV annihilation Target_Tests; parity extended to the Phase C scenes; the 15 Gate_Tests stay green
    - _Requirements: 20.4, 20.6, 22.3, 22.4, 22.5, 22.6_

  - [ ] 5.13 Document Phase C and mark the illustrative quantities
    - `docs/physics-subatomic-spectra.md` (level sources, the Rydberg exactness, the collisional-excitation rate as illustrative, the exact-versus-illustrative split); Illustrative_Markers in the UI
    - _Requirements: 23.1, 23.2, 25.5_

- [ ] 6. Checkpoint - Phase C photons and excitation
  - Flame colours and emission spectra appear; the Balmer, photoelectric-threshold, Compton-shift, and annihilation Target_Tests pass within tolerance; excitation conserves energy (Property 20); the knallgas flash does not change its MD trajectory; Golden_Test, Property 1, and the 15 Gate_Tests pass. Ensure all tests pass, ask the user if questions arise.

- [ ] 7. Phase D: Electrons and X-rays
  - [ ] 7.1 Build the Xray_Table
    - `scripts/tables/subatomic/build.js` adds the Kα/Kβ source (Moseley or X-ray Data Booklet); `reference/xray.subatomic.v1.json` and `wasm-kernel/src/tables/xray.inc`; `check.js` covers it
    - _Requirements: 7.3, 7.4, 7.5_

  - [ ] 7.2 Add the stopping-power table and charged-particle deposition
    - `reference/stopping.subatomic.v1.json` (illustrative ESTAR/ASTAR for water and argon) and its include; `particles.rs` electron/positron energy deposition along the path with secondary electrons, labelled illustrative
    - _Requirements: 7.4, 12.5, 13.4_

  - [ ] 7.3 Add the Electron_Gun tool and beam input
    - `src/pages/sandbox/sandboxFieldRadiation*.js` Electron_Gun with an energy picker sending `emitElectron`; `wasm_emit_electron`, `emitElectron` worker command; electron particles into the Particle_System
    - _Requirements: 17.3, 18.3_

  - [ ] 7.4 Implement the Xray_Engine
    - `wasm-kernel/src/physics/xray.rs`: characteristic Kα/Kβ emission when an inner-shell vacancy is filled (Xray_Table energy) and a bremsstrahlung continuum from a decelerating electron, on the `Xray` stream; single K-shell model per OD7
    - Design Component 8, D9
    - _Requirements: 16.1, 16.2, 16.3_

  - [ ]* 7.5 Write the property test for the Moseley trend
    - `wasm-kernel/tests/xray_moseley.rs`
    - **Property 21: Characteristic Kα rises with Z and follows Moseley**
    - **Validates: Requirements 16.6**

  - [ ] 7.6 Add the X-ray-tube scene and the spectrometer display
    - `scenes.rs` `xray_tube` (electron beam onto a target, `subatomic: true`) with its catalog entry and gallery card; the Spectrometer shows the bremsstrahlung continuum and the characteristic lines; the non-visible palette labels X-ray photons; `capture-start.js --add-new`
    - _Requirements: 16.4, 16.5, 18.2, 20.1, 20.3_

  - [ ] 7.7 Register the Phase D validation and parity
    - `scripts/validate/tests/subD.js`: the Moseley Kα-trend Target_Test; parity extended to the X-ray scenes; the 15 Gate_Tests stay green
    - _Requirements: 20.4, 20.6, 22.2_

  - [ ] 7.8 Verify the performance budgets
    - the perf harness Target_Tests measure `knallgas_3d` (≥ 57 fps) and `water_liquid` (≥ 28.5 fps) with the flag on, and the CLI `water_cluster` and `knallgas_3d` mean frame time (≤ 1.05× start-of-feature); the `alloc.rs` test covers `decay`, `particles`, `excitation`, and `xray`; a flag-off scene shows no added per-frame cost
    - _Requirements: 21.1, 21.2, 21.3, 21.4, 21.5, 21.6_

  - [ ] 7.9 Document Phase D, mark illustrative quantities, and check conventions
    - `docs/physics-subatomic-xray.md` (Moseley, bremsstrahlung shape and cross sections as illustrative, the exact-versus-illustrative split); Illustrative_Markers; confirm every added JS/CSS file passes `node scripts/spec.js code lines|tests|imports`
    - _Requirements: 23.1, 23.2, 25.1, 25.2, 25.3, 25.5_

- [ ] 8. Checkpoint - Phase D electrons and X-rays
  - The X-ray-tube scene shows the continuum and the characteristic lines; the Moseley Target_Test passes; the performance budgets hold with the flag on and the flag-off cost is unchanged; Golden_Test, Property 1, and the 15 Gate_Tests pass. Ensure all tests pass, ask the user if questions arise.

- [ ] 9. Phase E: Deferred roadmap only
  - [ ] 9.1 Record the deferred roadmap
    - Confirm `design.md` "Future Work" lists the eight deferred items (nucleon/quark structure, the exploding erase with the Binding_Energy_Release, fission/fusion, pair production, tunnelling with the realism-expansion note, spin and Stern–Gerlach, Pauli shell filling, the double slit), their order, and the reason for the order; add a short pointer in `docs/`; no item is implemented
    - _Requirements: 24.1, 24.2, 24.3, 24.4_

- [ ] 10. Final checkpoint - Ensure all tests pass
  - Run `npm run check`; every stage passes; the Golden_Test, Start_Hash_Test, Property 1, the 15 Gate_Tests, and the parity gates pass; every new scene has its own golden baseline and existing baselines are unchanged. Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP. Tasks 1.3 (Property 1, the regression net) and 1.15 (Properties 6 and 7, CLI/Wasm/Worker parity and determinism) are intentionally required, because every later phase depends on byte-identical off-trajectories and on parity.
- Property numbering restarts at 1 for this spec. Property tests use `proptest` (256 cases for pure functions, 100 for kernel-state properties, 32 for binary- or worker-spawning properties) and `fast-check` (`numRuns: 200`), each tagged with the feature name, the property number, and its title in a comment.
- Every new process is gated by `State.subatomic`; no task edits `BASELINE`, an existing preset, an existing scene, or the parked realism-expansion physics (its gates G49, G50 and its `leps`/`so-quench` items are untouched). New presets are built as `{ name, subatomic: true, ..BASELINE }`.
- Every new scene needs an Experiment_Catalog entry (parity gate P2) in `src/data/experimentCatalogSubatomic.js` and a Lab_Gallery card; parity and start-hash tooling pick up new scenes from `--list-scenes` and `--add-new`.
- Reference values come only from the sources named in the design research table and the generated JSON; no value is invented. Each Reference_Table entry carries a source and the required uncertainties, checked by `scripts/tables/subatomic/check.js`.
- The open decisions OD1–OD8 in the design carry recommended defaults; a checkpoint may revise one without reworking earlier phases.
- Tasks within a wave of the dependency graph write disjoint files; tasks that share a file (`scenes.rs`, `config.rs`, `types.rs`, `particles.rs`, `composition.rs`, a validation registry file, a catalog split file, the Start_Hash_Manifest) are in different waves.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3"] },
    { "id": 3, "tasks": ["1.4"] },
    { "id": 4, "tasks": ["1.5"] },
    { "id": 5, "tasks": ["1.6"] },
    { "id": 6, "tasks": ["1.7", "1.8"] },
    { "id": 7, "tasks": ["1.9"] },
    { "id": 8, "tasks": ["1.10"] },
    { "id": 9, "tasks": ["1.11"] },
    { "id": 10, "tasks": ["1.12", "1.13"] },
    { "id": 11, "tasks": ["1.14"] },
    { "id": 12, "tasks": ["1.15"] },
    { "id": 13, "tasks": ["2"] },
    { "id": 14, "tasks": ["3.1"] },
    { "id": 15, "tasks": ["3.2"] },
    { "id": 16, "tasks": ["3.3", "3.4"] },
    { "id": 17, "tasks": ["3.5"] },
    { "id": 18, "tasks": ["3.6"] },
    { "id": 19, "tasks": ["3.7", "3.8"] },
    { "id": 20, "tasks": ["3.9"] },
    { "id": 21, "tasks": ["3.10"] },
    { "id": 22, "tasks": ["3.11"] },
    { "id": 23, "tasks": ["3.12"] },
    { "id": 24, "tasks": ["3.13"] },
    { "id": 25, "tasks": ["3.14"] },
    { "id": 26, "tasks": ["3.15"] },
    { "id": 27, "tasks": ["3.16"] },
    { "id": 28, "tasks": ["4"] },
    { "id": 29, "tasks": ["5.1"] },
    { "id": 30, "tasks": ["5.2"] },
    { "id": 31, "tasks": ["5.3", "5.4"] },
    { "id": 32, "tasks": ["5.5"] },
    { "id": 33, "tasks": ["5.6"] },
    { "id": 34, "tasks": ["5.7", "5.8", "5.9"] },
    { "id": 35, "tasks": ["5.10"] },
    { "id": 36, "tasks": ["5.11"] },
    { "id": 37, "tasks": ["5.12"] },
    { "id": 38, "tasks": ["5.13"] },
    { "id": 39, "tasks": ["6"] },
    { "id": 40, "tasks": ["7.1"] },
    { "id": 41, "tasks": ["7.2"] },
    { "id": 42, "tasks": ["7.3"] },
    { "id": 43, "tasks": ["7.4"] },
    { "id": 44, "tasks": ["7.5"] },
    { "id": 45, "tasks": ["7.6"] },
    { "id": 46, "tasks": ["7.7"] },
    { "id": 47, "tasks": ["7.8"] },
    { "id": 48, "tasks": ["7.9"] },
    { "id": 49, "tasks": ["8"] },
    { "id": 50, "tasks": ["9.1"] },
    { "id": 51, "tasks": ["10"] }
  ]
}
```
