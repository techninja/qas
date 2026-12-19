# Implementation Plan: Subatomic Expansion

## Overview

The work runs in five phases, each ending with a checkpoint that stops for the maintainer:

1. **Phase A — Composition foundation.** The Subatomic_Layer flag and the frame-pipeline gate, start-of-feature hashes, the Nuclide_Table and element-set expansion, the Atom_Composition model and Composition_API, the unsupported-element fallback, Snapshot v2, the Inspector composition display, and CLI/Wasm/Worker parity. Zero change to existing presets.
2. **Phase B — Decay and particles.** The Energy ledger, the Decay_Engine and Decay_Clock, the Particle_System and transport, decay products and conservation, the radiation-to-MD coupling, the tritium and decay-chain scenes, the Radiation context and particle rendering, the Geiger audio channel, and the half-life validation target.
3. **Phase C — Photons and excitation.** The Spectral_Table, the Excitation_Engine (absorption, spontaneous emission), flame and thermal excitation, the Photon_Source tool, the photoelectric/Compton/annihilation interactions, the Spectrum_Readout and Spectrometer, emission-line audio, and the Balmer/photoelectric/Compton/annihilation targets.
4. **Phase D — Electrons and X-rays.** The Xray_Table and stopping-power table, the Electron_Gun, the Xray_Engine (characteristic Kα/Kβ and bremsstrahlung), the X-ray-tube scene, the Moseley target, and the performance verification.
5. **Phase E — Deferred roadmap only.** Record the later phases without building them.

**Checkpoint 2 revision.** Two additions come from the maintainer's feedback on Phase A:

- **Phase A follow-ups** (tasks 11–12, numbered 11 onward because 1–10 are used, run after checkpoint 2 and before Phase B). They add the Full_Tier of the Nuclide_Table, so every known nuclide is reachable; teaching reasons for unbound nuclides; Element_Display_Records for all 118 elements; Composition_Clouds that follow e and Z; and the composition docs with the "what if it fused" note. Checkpoint 12 closes them.
- **Phase B additions** (tasks 3.17–3.34, listed after 3.16; the graph runs 3.17 first in Phase B). They add the Ionization_Table, so electron ops book real energies; Unbound_Breakup; nucleon particles; neutron and proton capture with the Coulomb barrier; charged-particle slowing-down and scattering; the cloud-chamber Track_Renderer, Photon_Rays and the photon energy palette; the Neutron_Source; and the iodine neutron-activation scene.

**Post-checkpoint-4 revision.** The maintainer's feedback on Phase B adds **Phase B follow-ups** (task group 13, closed by checkpoint 14). They are numbered 13–14 because 1–12 are used, and the graph runs them after checkpoint 4 and before Phase C. They add:

- the radiation sound: a Radiation_Channel with a timbre per particle kind and pitch from log energy, its budget and texture, decay motifs, transmutation glides, and review clips (Requirements 36–40);
- any-Z placement: the kernel Z_Placement channel for the canvas-first-ui 118-element Element_Palette (Requirement 41);
- the Decay_Speed_Control with its Auto_Clock (Requirement 42);
- the Placement_Defaults and the superheavy_chain scene from ²⁹⁴Og (Requirement 43);
- the Radiation_Analysis panel, with its Energy_Histogram, Detector_Plot and track inspection, fed by the Radiation_Delivery (Requirements 44–47).

The not-started tasks 5.10, 5.11 and 7.6 and checkpoint 6 are amended so that the Spectrum_Readout is the Spectrum mode of the same panel (Requirement 48). The line limits stay a gate that checkpoint 14 applies, not a per-task check.

**Post-checkpoint-14 revision.** The maintainer's feedback on checkpoint 14 adds **task group 15 (closed by checkpoint 16)**, numbered 15–16 because 1–14 are used, run after checkpoint 14 and before Phase C (task 5.1 waits on checkpoint 16 in the graph). They add:

- the accepted checkpoint 14 decisions: a deterministic decay speed when a nuclide is placed into Auto, the first-delivery silence scoped to an audio enable and a Reset mix, and the unmodelled-branch Inspector note (Requirements 49–51);
- a stoppable scene beam and a Detector_Plot that counts from one nuclide (Requirements 52, 53);
- the emitters and emissions a player can see: Emitter_Markers, visible neutrons, and Photon_Rays from the light source, all view-only (Requirements 54–56);
- the Beam_Target scene, the Beam_Control, and the Nuclide_Population analysis mode (Requirements 57–59);
- the Nucleus_View with its nucleon/quark zoom, and the Phase E roadmap update for quark-level editing (Requirements 60–62);
- (Bath_Read amendment, 2026-12-17) the Bath_Read: a read-only kernel export of the Bath_Target that every Snapshot carries, so canvas-first-ui's Scene_Readout shows the bath the kernel uses (Requirement 63, task 15.23, Property 48). The maintainer chose it over canvas-first-ui's page model of the scene's thermal pulse. Task 15.23 is listed after 15.22 but runs first in group 15, right after checkpoint 14.

Checkpoint 6 (Phase C) is amended to record its Size_Record and run its File_Size_Gate against checkpoint 16 rather than checkpoint 14. No completed task changes (1.x, 2, 11.x, 12, 13.x, 14), and no earlier task, requirement or property number changes. Property numbering continues at 41 (Properties 41–47, and Property 48 from the Bath_Read amendment); the Scene_Beam_Switch parity extends Property 6. Open decisions continue at OD27 (OD27–OD40); the Bath_Read is a maintainer decision (design D33), not an open one.

Languages follow the design: Rust in `wasm-kernel/` (tests with `proptest`) and JavaScript ES modules in `scripts/` and `src/` (tests with `node --test` + `fast-check`, browser tests with web-test-runner). Every JS/CSS file added or changed passes `node scripts/spec.js imports` when its task completes (`#` import aliases; worker-scope files use relative imports). Keep modules small and split along real seams as you go. The line limits are the File_Size_Gate (code 150, tests 300, docs 500 lines; design Component 20): during a task a file over its limit is recorded as a flag in the task's as-built notes and the task continues, and each checkpoint, once the tests pass, decomposes every changed file that is over its limit before it commits. No task runs `node scripts/spec.js all`. Rust kernel files stay modular in the `physics::` layout.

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

- [x] 2. Checkpoint - Phase A composition
  - `npm run check` passes; the Golden_Test and Start_Hash_Test pass (Property 1); the 15 Gate_Tests pass; the composition demo scene round-trips CLI/Wasm/Worker; the Inspector shows p/n/e and nuclide. Ensure all tests pass, ask the user if questions arise.

- [x] 11. Phase A follow-ups (checkpoint 2 feedback)
  - [x] 11.1 Build the Full_Tier of the Nuclide_Table
    - `scripts/tables/subatomic/`: make `parseAmdc.js::parseAmeMass` read all 3558 AME2020 rows (the 1008 estimated rows are 129 characters long and are skipped today), with a test; add AME2020 `rct2_1.mas20.txt` (S_n, S_p) to `sources.js` and the cache
    - Select every NUBASE2020 ground state and every isomer (i = 1–6 with an isomer letter) with t½ ≥ 1 ms or stable: 4379 entries expected. Assemble each with mass, half-life (text, unit, uncertainty, seconds; flags estimated, limit, none), abundance, modes (kind, branch text with uncertainty, unknown and approx flags, daughter, Q with uncertainty), the `unbound` flag by design Component 14's rule (108 ground states expected), and the Detailed_Tier link
    - Write `reference/nuclides.full.v1.json` (one entry per line), `wasm-kernel/src/tables/nuclides_full.bin` (24-byte nuclide and 8-byte mode records, per-Z offsets and N ranges) with `nuclides_full.inc`, and `src/data/nuclidesFull.json`; the Detailed_Tier outputs stay byte-identical
    - `check.js` regenerates both tiers in memory from the cache and fails on any byte difference; it also checks tier agreement and that the Q-values computed from the masses match AME2020 within 1 eV plus the uncertainty. Add the new files to the `tables` watch paths in `clearstack.spec.js`
    - Measure and record the sizes against the budgets: JSON ≤ 700 KB, blob ≤ 176 KiB, page data ≤ 192 KB and ≤ 48 KB gzip
    - _Requirements: 26.1, 26.2, 26.3, 26.4, 26.5, 26.6, 27.1, 7.4, 7.5, 7.6, 7.7_

  - [ ]* 11.2 Write the property test for the Full_Tier tables
    - `scripts/tables/subatomic/fullTier.test.js` and `wasm-kernel/tests/nuclide_full.rs`: sampled source rows equal their entries, every estimated, limit and unknown value is flagged, Detailed and Full rows agree, and the blob decodes to the JSON projection
    - **Property 9: Generated tables equal their source and are fully cited** (Full_Tier extension)
    - **Validates: Requirements 7.4, 7.5, 7.6, 26.1, 26.2, 26.3, 26.4**

  - [x] 11.3 Read the Full_Tier in the kernel and accept every bound nuclide
    - `wasm-kernel/src/physics/nuclides.rs`: zero-copy `full` accessors over `include_bytes!`, a per-Z binary search, `detailed(k)`, `max_z()` = 118, and Q-values from the masses. `Composition.nuclide` becomes a Full_Tier row index
    - `natural_nuclide` searches the Detailed_Tier first, so natural Br stays ⁷⁹Br and every catalog atom resolves as before; unsupported Pb becomes ²⁰⁸Pb and Po ²⁰⁹Po (update the `composition_model.rs` pins)
    - `composition_api` validation uses the Full_Tier; add the `ESTIMATED` flag (32) to `composition.rs` and `simProtocolLayout.js::COMP_FLAG`; `--atoms` prints nuclide symbols for any Z
    - Rebuild the Wasm (`node scripts/build-wasm.js`) and record its growth from the baseline 432,795 B (164,895 B gzip, sha256 `575bcf30…`) against 192 KiB and 72 KiB gzip
    - Confirm that `capture-start.js --check` (5078 identical, 62 within `allowed_changes`, 8 rejections), `parity-presets.js baseline` and the Gate_Tests are unchanged
    - _Requirements: 26.9, 26.10, 3.6, 4.1, 4.3_

  - [x] 11.4 Refuse unbound nuclides with teaching reasons
    - Kernel: `CompError::Unbound` (11) for a listed resonance, `noNuclide` (8) for a (Z, N) outside the listed range, and `zAboveMax` (4) for Z > 118. `wasm_tickle` returns them and the CLI `[tickle]` line names them
    - `src/sim/inspectorComp.js`: the reasons of design Component 14, with the nearest bound isotope from `src/data/nuclides.js` or the Nuclide_Page_Data, the ²He wording, and the Z > 118 message. Add the +p/+n button tooltip: the button places the nucleon directly, a free proton needs the Coulomb barrier energy, and a slow neutron needs none
    - `scripts/parity/compareComp.js` reason names follow the new codes
    - _Requirements: 27.2, 27.3, 27.4, 32.4_

  - [ ]* 11.5 Write the property test for two-tier op acceptance
    - `wasm-kernel/tests/composition_tiers.rs`
    - **Property 22: Composition operations follow the two-tier Nuclide_Table**
    - **Validates: Requirements 26.9, 26.10, 27.1, 27.2, 27.4**

  - [x] 11.6 Lazy-load the Nuclide_Page_Data in the Inspector
    - `src/sim/nuclideFull.js` (`loadFullTier`, `fullTierEntry`); `inspectorComp.js` fetches the data on the first composition with no `nuclides.js` row and re-renders when the fetch settles, with the loading and unavailable states
    - The stability line for Full_Tier-only nuclides, for example ¹²⁸I "radioactive · β⁻ / β⁺+EC · t½ 24.99 min"; estimated and limit values carry the Illustrative_Marker
    - Browser tests with a stubbed fetch: one fetch per page load, the loading and failed states, ¹²⁷I + p → ¹²⁸Xe stable, and ¹²⁷I + n → ¹²⁸I with its branches
    - _Requirements: 26.7, 26.8, 26.11, 26.12_

  - [x] 11.7 Add the Element_Display_Records and name every atom by Z
    - `scripts/tables/elements/build.js` and `check.js`: Jmol `PAL.java` colours (cached), Pyykkö–Atsumi radii from a committed CSV, and IUPAC names, written to `src/data/elementsAll.js` with its sources; a `tables` extension in `clearstack.spec.js`
    - `src/sim/atomDraw.js` uses the record of the composition Z for any Z (grey with "no standard colour" for Z 110–118) and keeps the Unsupported_Element tag; the Inspector card names the element; `sandboxAudioTool.js` and `audioSpecies.js` pass the composition Z's symbol to the Element_Note
    - Naming parity: `bin/qas_sim/molecules.rs::sym`, `src/sim/simCoreReads.js::products` and `scripts/parity/compareComp.js::mirrorSymbol` name an Unsupported_Element by its Z; confirm that every Start_Hash_Manifest cell is unchanged
    - _Requirements: 28.1, 28.2, 28.3, 28.4, 28.5, 28.6, 28.7_

  - [ ]* 11.8 Write unit and browser tests for any-Z naming and drawing
    - Every Z 1–118 has a record and a period, group and block. A transmuted ¹²⁸Xe draws, labels, names and voices as Xe in the canvas, the Inspector, the classifier and the HUD product rows. The CLI molecules line, the worker Product_Counts and the harness mirror agree on Xe. Layer-off scenes keep every draw call
    - _Requirements: 28.3, 28.4, 28.5, 28.6_

  - [x] 11.9 Extend the orbital fits through the existing pipeline
    - `scripts/orbitals/fitOrbitalsExt.js` with `--check`, reusing `build.js`, `modules.js` and `emit.js`: Density_Mode fits for He, Li, Be, B and Ne; the n* = 4.2 set (s, p, sp, sp², sp³, d); and the d sets at n* = 3.7 and 4.0. It writes `src/sim/splat/orbitalShapes3_7d.js`, `orbitalShapes4d.js`, `orbitalShapes4_2*.js`, `orbitalDensityExt.js` and `orbitalFitsExt.js`, every fit within the ORBITAL_FIT_BOUND of 0.1
    - Run `node scripts/orbitals/fitOrbitals.js --check` and confirm every committed module is byte-identical; record the extension's worst errors and run time
    - _Requirements: 29.5, 29.6, 29.7_

  - [x] 11.10 Draw Composition_Clouds for every Z
    - `splatCharge.js::chargeStates` clamps to [minState(Z), Z]; `splatElements.js::splatElementOfZ` covers Z 1–118 from `elementsAll.js` and `DISPLAY_ELEMENTS`; `orbitalFitLookup.js` reads `ORBITAL_SHAPES_EXT` and gives an f subshell the spherically averaged s shape; `splatMixtures.js::densityMixture` reads `DENSITY_FITS_EXT`
    - The Nucleus_Marker label shows the charge of a bare nucleus, and the cloud label shows the Illustrative_Marker in the cases of design Component 16
    - Browser check: a bare proton draws only its marker; + p gives He²⁺ with no cloud; + e twice gives He⁺ and He with 1s clouds; knallgas_3d and water_liquid draw as before; the perf budgets hold
    - _Requirements: 29.1, 29.2, 29.3, 29.4, 29.8, 29.9_

  - [ ]* 11.11 Write the property test for composition clouds
    - `src/sim/splat/compositionCloud.test.js`
    - **Property 23: The cloud draws the composition's electrons and a bare nucleus draws none**
    - **Validates: Requirements 29.1, 29.2, 29.3, 29.8, 29.10**

  - [x] 11.12 Document the composition model and the Phase A follow-ups
    - `docs/physics-subatomic-composition.md`: the Atom_Composition; the two tiers with their sources and budgets; Particle_Unbound_Nuclides and the drip lines; the Unsupported_Fallback and the display records; the Composition_Clouds (Slater's rules, f spherically averaged, the Illustrative cases); and the "what if a proton or neutron hit the atom" teaching note, pointing to the Phase B capture work
    - Re-run the three File_Size_Gate commands of design Component 20 and update its coverage note and violation counts if they have changed
    - _Requirements: 25.5, 25.9, 23.1, 23.2_

- [x] 12. Checkpoint - Phase A follow-ups
  - Run `node scripts/test.js node|browser`, `cargo test --release --features cli`, `capture-start.js --check` (every existing cell unchanged), `parity-presets.js baseline`, `scripts/parity/experiments.js`, the Gate_Tests (15/15), the subatomic and elements table checks, both orbital `--check` runs, and the perf harness. Record the Full_Tier sizes against Requirements 26.5 and 26.6
  - Apply the File_Size_Gate to the files changed since checkpoint 2 and decompose every file over its limit (Requirements 25.6, 25.8)
  - Live check on `/sandbox`: in atom_builder, ¹H − e gives a bare proton (marker only), + p gives He²⁺, and + e + e gives He with a cloud; an iodine atom placed with the Place tool, + p, gives ¹²⁸Xe (stable, drawn and named Xe) and + n gives ¹²⁸I (24.99 min); ³H + n is refused with the ⁴H teaching reason
  - Commit in logical commits that stage explicit paths, and push without force. Ensure all tests pass, ask the user if questions arise.

- [x] 3. Phase B: Decay and particles
  - [x] 3.1 Implement the Energy ledger
    - `wasm-kernel/src/physics/ledger.rs`: the nine columns (atom KE, PE, particle KE, rest-mass, ionization, escaped, medium, thermostat, external); Observables extension with `ledger_sum`, `ledger_drift_max`, and the overflow counters
    - Book the Composition_API ops as design Component 6 states: a nucleon op moves (M_after − M_before)·c² between rest-mass and external, and an electron op moves its Ionization_Table dE (task 3.17) between ionization and external, so the ledger sum is unchanged by every op
    - Design Component 6, D7
    - _Requirements: 13.3, 13.4, 30.9_

  - [x] 3.2 Implement the Decay_Engine and Decay_Clock
    - `wasm-kernel/src/physics/decay.rs`: per-Nuclide λ (from the Full_Tier, or the Detailed_Tier where it has a row) and per-frame `p = −expm1(−λ·s·Δt_frame)`; keyed draws on the `Decay` stream; modes α, β⁻, β⁺, EC, γ, and β-delayed n/p as two steps; `Decay_Log` (`MAX_DECAY_LOG = 256`) with overflow counting; `st.decay_scale`; CLI `--decay-scale` and Decay_Events in `--events`; `wasm_set_decay_scale`, `wasm_decay_log`
    - Unmodelled modes (spontaneous fission, cluster emission, double β) renormalised away per OD9, with `?` branches weighted as design Component 4's revision states; a Full_Tier-only Nuclide decays ground state to ground state with a load-time β CDF cache; a decay that changes (Z, N) clears `Composition.origin`
    - Design Component 4, D5, D11
    - _Requirements: 8.1, 8.2, 8.3, 8.8, 8.9, 8.10, 8.11, 9.1, 9.2, 9.3, 9.4_

  - [ ]* 3.3 Write the property test for decay probability
    - `wasm-kernel/tests/decay_probability.rs`
    - **Property 10: Decay decisions follow the per-frame probability**
    - **Validates: Requirements 8.1**

  - [ ]* 3.4 Write the property test for the Decay_Clock
    - `wasm-kernel/tests/decay_clock.rs`
    - **Property 13: The Decay_Clock does not change a no-decay trajectory**
    - **Validates: Requirements 9.3**

  - [x] 3.5 Implement the Particle_System and transport
    - `wasm-kernel/src/physics/particles.rs`: the capped SoA (`MAX_PARTICLES = 512`) with the kinds photon, electron, positron, alpha, neutron and proton and a per-run `id`; `spawn` (drops and counts on overflow), `transport` (ballistic 25 pm segments, periodic wrap, escape to the ledger), field-off default per OD2; no step-loop allocation
    - `get_particles` export; the Snapshot particle block `[id, kind, x, y, z, ke]` (`PARTICLE_STRIDE` 6) written by `simCoreSnapshot.js` with `H.N_PARTICLES` and decoded by `simProtocolDecode.js`
    - Design Component 5, D6
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 31.1, 34.1_

  - [x] 3.6 Wire decay products to particles and close conservation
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

  - [x] 3.9 Couple radiation to molecular dynamics and close the ledger
    - `particles::interact` at the frame boundary: ionisation by a charged particle (deposit, `apply_op(.., Ionization)` when the deposit exceeds the atom's current ionization energy from the Ionization_Table of task 3.17), electron capture (`apply_op(.., Capture)`), momentum and energy through the Impulse_Channel, the per-atom KE cap, the ledger closure, and the non-finite guard
    - Design Components 5, 6, D7
    - _Requirements: 12.1, 12.5, 12.6, 13.1, 13.2, 13.3, 13.4, 13.5_

  - [ ]* 3.10 Write the property test for interaction closure
    - `wasm-kernel/tests/particles_closure.rs`
    - **Property 14: Interactions close momentum and energy and stay finite**
    - **Validates: Requirements 13.2, 13.3, 13.5**

  - [x] 3.11 Add the decay scenes, catalog, and gallery cards
    - `scenes.rs`: `tritium_decay` (T → ³He + e⁻ + ν̄, `subatomic: true`) and `decay_chain` (α, β⁻, β⁺ emitters), tritium first per OD8; `experimentCatalogSubatomic.js` entries and `labGallery` cards; `capture-start.js --add-new` records the new cells only
    - _Requirements: 20.1, 20.2, 20.3_

  - [ ]* 3.12 Write the property test for decay statistics
    - `wasm-kernel/tests/decay_statistics.rs`: ≥ 1000-atom scene, exponential fit, 3σ binomial band
    - **Property 12: Decay statistics match the half-life**
    - **Validates: Requirements 9.5**

  - [x] 3.13 Add the Radiation context, the Radioactive_Source tool, and particle rendering
    - `src/utils/toolbarContexts.js` appends the `radiation` Interaction_Context; `src/pages/sandbox/sandboxFieldRadiation*.js` for the Radioactive_Source and Geiger_Counter; `src/sim/rendererParticles.js` draws particle sprites from the Snapshot (electron, positron, α and proton distinct, a faint neutron); two-finger Camera, Tool_Chip, Mode_Chip inherited
    - The fading Ionisation_Tracks behind the sprites are task 3.28, and the photon energy palette (`src/sim/particlePalette.js`) is task 3.29
    - _Requirements: 17.1, 17.4, 17.5, 17.8, 18.3, 18.4, 18.5_

  - [x] 3.14 Add the Geiger audio channel
    - `src/utils/audioChannels.js` gains the `geiger` Mixer_Channel; `src/utils/audioGeiger.js` plays one voice-budgeted click per detected particle; the Geiger_Counter count feeds it; Soft_Start, master fader, and Calm_Preset apply
    - _Requirements: 19.1, 19.2, 19.4, 19.5_

  - [x] 3.15 Register the Phase B validation and parity
    - `scripts/validate/tests/subB.js` registered in `scripts/validate/registry.js`: a half-life fit Target_Test against the Nuclide_Table and the iodine-128 activation half-life Target_Test; parity extended to the decay and activation scenes, beam Commands, captures, the Decay_Log, the particle buffer, track vertices and Photon_Rays (the Property 6 and 7 deviations of task 1.15); the 15 Gate_Tests stay green
    - _Requirements: 20.4, 20.6, 22.1, 22.7, 33.6_

  - [x] 3.16 Document Phase B and mark the illustrative quantities
    - `docs/physics-subatomic-decay.md` (decay kinematics, the Decay_Clock, the particle transport, the ledger, the exact-versus-illustrative split); the Decay_Clock factor shown next to half-lives and counts; Illustrative_Markers in the UI
    - _Requirements: 23.1, 23.3, 25.5_

  - [x] 3.17 Build the Ionization_Table and book electron-op energies (first Phase B task)
    - `scripts/tables/subatomic/`: cache the NIST ASD ionization-energy CSV (`spectra=H-Og`, ver. 5.12) with its URL, date and SHA-256, and commit the Ning–Lu 2022 transcription `data/ea-ning-lu-2022.csv` (read twice). Write `reference/ionization.subatomic.v1.json`, `wasm-kernel/src/tables/ionization.inc` (`IE_EV`, `IE_FLAGS`, `EA_EV`, `EA_BOUND`) and `src/data/ionization.js`; `check.js` regenerates them and checks sources, uncertainties, marks and the EA sanity rules
    - `wasm-kernel/src/physics/ionization.rs`: `ie(z, q)`, `ea(z)`, and the Slater estimate for missing stages. `composition_api` books dE for ±e per design Component 17, replacing the NaN of task 1.9, and refuses an Unbound_Anion with `unboundAnion` (12). The `CE` line and `wasm_comp_events` carry the dE
    - The Inspector shows "next ionization" or "electron affinity" and the `unboundAnion` reason. Update the tests that assumed a NaN dE or an accepted +e on an anion (`composition_api.rs`, `simCoreCompCmds.test.js`, the `compArb.js` expectations)
    - Rebuild the Wasm and confirm that every existing Start_Hash_Manifest cell is unchanged
    - Record in the as-built notes the Wasm size and `gzip -9` size and their growth over checkpoint 12's 560,769 B and 236,478 B, and the sizes of `ionization.inc` and `src/data/ionization.js`. The former 2,145 B gzip margin does not apply: the task records the sizes and goes on, and only a gzip total above its Size_Ceiling is a flag (design D21, Component 14 "Size policy")
    - Bring `docs/physics-subatomic-composition.md` in line with the size policy: its "Files and budgets" table and headroom sentence, and the rebuild note that measures against the headroom, become the recorded sizes and the Size_Ceiling
    - _Requirements: 30.1, 30.2, 30.3, 30.4, 30.5, 30.6, 30.7, 30.8, 30.10, 3.5, 7.4, 7.5, 26.5, 26.6_

  - [ ]* 3.18 Write the property test for electron-op energies
    - `wasm-kernel/tests/electron_energy.rs`
    - **Property 24: Electron operations book the Ionization_Table energies and round-trip to zero**
    - **Validates: Requirements 30.4, 30.5, 30.6, 30.7, 30.9, 30.10**

  - [x] 3.19 Let unbound nuclei fall apart (Unbound_Breakup)
    - `decay.rs`: the breakup loop of design Component 14 at the start of `decay::step`. Each step emits an n or a p with two-body kinematics; an unlisted (Z, N) takes the liquid-drop mass, marked Illustrative; draws are on the `Decay` stream at k = 32 + 2·step; each step writes one Decay_Event
    - From this task on, `composition_api` and capture accept unbound compositions (`unbound` is no longer returned), and the Inspector shows the breakup as decay events ("⁴H → ³H + n")
    - _Requirements: 27.5, 27.6, 27.7, 8.2_

  - [ ]* 3.20 Write the property test for unbound breakup
    - `wasm-kernel/tests/unbound_breakup.rs`
    - **Property 27: Unbound nuclei fall apart at once and conserve nucleons and charge**
    - **Validates: Requirements 27.5, 27.6, 27.7**

  - [x] 3.21 Add nucleon particle behaviour
    - `particles.rs`: a neutron travels without slowing, scattering or ionisation; a proton is a charged particle with z = 1, and once stopped it becomes an H⁺ atom through the frame-boundary add-atom path, as an α becomes He²⁺
    - `decay.rs`: free-neutron β⁻ decay with t½ = 609.8 s times the Decay_Clock factor, into a proton and an electron particle with the antineutrino escaped; the Decay_Log names particle decays
    - _Requirements: 31.1, 31.2, 11.1_

  - [x] 3.22 Build the Capture_Table
    - `scripts/tables/subatomic/capture.js` parses the cached NIST NCNR table (Sears 1992) into `reference/capture.subatomic.v1.json` and `wasm-kernel/src/tables/capture.inc`, with uncertainties, `limit` flags, and the `np`/`na` channel marks for ³He, ⁶Li, ¹⁰B and ¹⁴N; `check.js` covers it
    - Record the sizes of the JSON and `capture.inc` in the as-built notes, and the Wasm growth once a kernel file includes the table (task 3.23). The table is not fitted into a margin; only a gzip total above its Size_Ceiling is a flag (design D21)
    - _Requirements: 31.3, 7.4, 7.5, 26.5_

  - [x] 3.23 Implement neutron capture
    - `wasm-kernel/src/physics/capture.rs`, with `Stream::Capture = 8` added to `rng.rs` with reference values. For each neutron, take the candidates within r_int = 100 pm of its segment from `st.cell_list` and capture with p = 1 − exp(−σ(E)·k/(π r_int²)), σ ∝ 1/v
    - On capture, merge the momentum into (Z, N + 1) through `apply_op(.., NucleonCapture)` (cause 5); shed E* = S_n plus the merge's lost kinetic energy through `decay::gamma_cascade` (extracted from the γ decay) as 1–3 photons
    - `st.xs_scale` with `wasm_set_cross_section_scale` and `--cross-section-scale`; captures counted in the Observables and printed as `CE` and `EV` lines; the Inspector shows the Cross_Section_Scale with an Illustrative_Marker
    - _Requirements: 31.4, 31.5, 31.6, 31.7, 6.1, 6.2_

  - [x] 3.24 Implement proton capture and show the Coulomb barrier
    - `capture.rs`: V_C and the sharp-cutoff σ_pγ = f_γ·πR²·(1 − V_C/E_cm)·k above the barrier, zero below; the same merge and cascade, to (Z + 1, N)
    - `inspectorComp.js` shows the barrier for the selected atom and its ratio to the scene's kT while the layer is on
    - _Requirements: 32.1, 32.2, 32.3, 32.5_

  - [ ]* 3.25 Write the property test for capture conservation
    - `wasm-kernel/tests/capture_conservation.rs`
    - **Property 25: Captures conserve baryon number, charge, momentum, and energy**
    - **Validates: Requirements 31.5, 31.8, 32.2**

  - [ ]* 3.26 Write the property test for capture decisions
    - `wasm-kernel/tests/capture_decisions.rs`
    - **Property 26: Capture decisions follow the cross-section model and the Coulomb barrier**
    - **Validates: Requirements 31.4, 31.9, 32.2, 32.5**

  - [x] 3.27 Slow and scatter charged particles, and publish tracks and photon rays
    - `scripts/tables/subatomic/stopping.js`: the dry-air ESTAR/PSTAR/ASTAR table into `reference/stopping.subatomic.v1.json`, `wasm-kernel/src/tables/stopping.inc` and `src/data/stopping.js`, with `check.js`
    - `particles.rs`: continuous slowing-down per 25 pm segment with `st.range_scale`; Highland multiple scattering on the `Particle` stream (k = 8…9 per segment); stop handling (positron annihilation, α or proton to an atom, electron capture or `medium`); the ledger's `medium` column
    - `st.track_verts` and `st.photon_rays` with overflow counters, and the `get_track_verts` and `get_photon_rays` exports. `simProtocolLayout.js` (`H.N_TRACK_VERTS = 19`, `H.N_PHOTON_RAYS = 23`), `simCoreSnapshot.js` and `simProtocolDecode.js` carry the two blocks, and the parity legs compare them
    - _Requirements: 34.1, 34.2, 35.1, 13.3, 13.4_

  - [x] 3.28 Add the Track_Renderer and the Cloud_Chamber_View
    - `src/sim/trackBuffer.js` (a 16 384-segment ring allocated on first use), `src/sim/trackStyle.js` (widths, viridis by log kinetic energy, Bragg brightness from `src/data/stopping.js`), and `src/sim/rendererTracks.js` (bucketed strokes, a wall-clock fade with τ = 0.5 s and t_max = 2 s held while paused, the annihilation flash)
    - `src/pages/sandbox/sandboxCloudChamber.js`: the toggle in the Radiation context, persisted as `ui.view.cloudChamber`; no work while off
    - Browser tests per particle kind; a perf harness Target_Test with a synthetic full ring (≤ 2 ms per frame, knallgas_3d ≥ 57 fps)
    - _Requirements: 34.3, 34.4, 34.5, 34.6, 34.7, 34.8, 34.9, 34.10, 34.11, 18.3_

  - [x] 3.29 Draw Photon_Rays coloured by photon energy
    - `src/sim/particlePalette.js`: energy → colour, with the Wyman–Sloan–Shirley CIE 1931 fit → sRGB in the visible band, labelled IR, UV, X and γ bands, and hc = 1239.841984 eV·nm
    - `rendererTracks.js` draws the rays additively (τ = 0.1 s, t_max = 0.4 s), the optional wavelength squiggle labelled not to scale, and the ray toggle; the Radiation context help text on E = hc/λ and intensity, and a palette legend
    - _Requirements: 35.2, 35.3, 35.4, 35.5, 35.6, 18.1, 18.2_

  - [ ]* 3.30 Write the property test for track fading
    - `src/sim/trackBuffer.test.js`
    - **Property 28: Track opacity decays monotonically and neutral particles leave no track**
    - **Validates: Requirements 34.2, 34.3, 34.8, 34.10, 34.12**

  - [ ]* 3.31 Write the property test for the photon palette
    - `src/sim/particlePalette.test.js`
    - **Property 29: Photon energy and wavelength round-trip and the palette is monotone in energy**
    - **Validates: Requirements 35.3, 35.7**

  - [x] 3.32 Add the Neutron_Source tool and the beam input
    - `src/pages/sandbox/sandboxFieldRadiationNeutron.js` in the Radiation context: Am-Be fast, moderated thermal (the default), and a proton beam of 0.1–20 MeV; a tap sets the point and a drag sets the direction; Tool_Chip, Mode_Chip and two-finger Camera as in canvas-first-ui
    - The `emitNucleon` worker command and `wasm_emit_nucleon`; the CLI `--beam` and `Ignition::Beam` for scenes; `scripts/parity/caseCommands.js` branches and a generator so parity covers beams
    - _Requirements: 33.1, 33.2, 33.3, 17.1, 17.8_

  - [x] 3.33 Add the neutron-activation scene
    - `scenes.rs`: `neutron_activation` (I₂ in the nacl_water box, a moderated beam, `subatomic: true`), with Decay_Clock and Cross_Section_Scale defaults that give ¹²⁸I an apparent half-life of about 5 s. Add the first `{ name, subatomic: true, ..BASELINE }` preset if the scene needs a layer default
    - `nuclideList.js` adds ¹²⁸I, ¹²⁸Te and ¹²⁸Xe to the Detailed_Tier with `used_by`, leaving the 57 existing rows unchanged
    - The `experimentCatalogSubatomic.js` entry and the Lab_Gallery card; `capture-start.js --check --add-new` records the scene's cells only
    - _Requirements: 33.4, 33.5, 20.1, 20.3, 31.6_

  - [x] 3.34 Document capture, the Coulomb barrier and the tracks
    - `docs/physics-subatomic-capture.md`: the Capture_Table and its channel caveat; 1/v; the Cross_Section_Scale; the Compound_Nucleus and the γ cascade; the Coulomb barrier and why thermal protons never fuse; the Szilard–Chalmers recoil; the slowing-down and scattering models; the Track_Renderer styles and fade; the photon palette and E = hc/λ; the exact-versus-illustrative split; and the roadmap link to D + T fusion
    - _Requirements: 25.5, 23.1, 23.2, 24.5_

- [x] 4. Checkpoint - Phase B decay and particles
  - The tritium, decay-chain and neutron-activation scenes run; the half-life and iodine-128 Target_Tests pass within tolerance; decay conserves nucleons, charge, momentum, and energy (Property 11); captures conserve them too (Property 25); the ledger closes (Property 14); electron ops book Ionization_Table energies; tracks fade, neutral particles leave none, and the Cloud_Chamber_View shows only tracks; the perf budgets hold with tracks on; the Geiger clicks; Golden_Test, Property 1, and the 15 Gate_Tests pass
  - Write the first Size_Record against checkpoint 12's sizes (design Component 14, "Size policy"): the Wasm_Build, each Reference_Table kernel and page copy, the Full_Tier JSON and the Lazy_Page_Data, each with its gzip size and growth. Flag a gzip total above its Size_Ceiling in the report and continue (Requirements 26.5, 26.6)
  - Apply the File_Size_Gate to the code, test and doc files in the codebase changed since checkpoint 12 (not `.check/`) and decompose every file over its limit before committing. Ensure all tests pass, ask the user if questions arise.

- [x] 13. Phase B follow-ups (checkpoint 4 feedback)
  - [x] 13.1 Record Particle_Births and deliver every frame's events
    - Kernel: `physics/tracks.rs` gains the births buffer (`MAX_BIRTHS` 1024 × `BIRTH_STRIDE` 6: `[id, kind, ke_kev, x, y, z]`), `tracks::birth` called by `particles::spawn` after a successful spawn, and `TrackStats::birth_overflow`; `lib.rs` adds `get_particle_births` and `wasm_birth_len`, and `wasm_track_stats` appends the overflow
    - CLI: `--births` prints the `PB` lines and adds `births=… birth_overflow=…` to the `[tracks]` line, only with the flag; `tests/alloc.rs` covers the step and `tests/support/layer_off.rs` adds "no Particle_Birth"
    - Worker: the new `src/sim/simCoreEvents.js` collects, after every step, the births and the frame's `wasm_decay_log`, `wasm_capture_log` and `wasm_interact_log` rows, translating the slot column to the page id; `radiationDelivery` extends `trackDelivery` and is posted when any count is above 0; `simProtocolTracks.js` gains `BIRTH_STRIDE` and the per-Snapshot caps, with drops in `trackInfo.snapshotDropped`
    - Parity: a `births` part in `scripts/parity/tracks.js` and the four legs (the Property 6 and 7 extension). Measure the worker step time on the perf harness and record it (design R12)
    - Rebuild the Wasm, confirm that `capture-start.js --check` reports every existing cell unchanged, and record the sizes in the as-built notes
    - Design Component 26, D24
    - _Requirements: 44.3, 44.4, 44.5, 6.5_

  - [ ]* 13.2 Write the property test for the Radiation_Delivery
    - `scripts/parity/delivery.test.js`
    - **Property 35: The Radiation_Delivery carries every frame's births and events exactly once**
    - **Validates: Requirements 44.3, 44.4, 44.9**

  - [x] 13.3 Add the Z_Placement channel
    - Kernel: `atom_add.rs::place_z` validates before it writes (codes 3, 4, 6, 7, 8, 11 and 12, and the new 13 `noFreeSlot` and 14 `badInput`), takes the lowest free slot, places with `atom_add::place`, and sets the composition with `init_natural` for a Z with an Element_Table row and N omitted, else with `apply_label` and `derive`, whether the layer is on or off; `lib.rs::wasm_add_atom_z` returns the slot or −code
    - CLI: the Commands_File `addAtom` entry (`protons`, `neutrons`, `x`, `y`, `z`, `vx`, `vy`, `vz`, `charge`, `tEff`) in `commands.rs`, applied before frame f + 1, with the `[add]` stderr line
    - Worker: the new `src/sim/simCoreAddAtomZ.js` (`addAtomZ`, applied in `applyDue` and logged frame-stamped in the Commands_File spelling), merged into `simCore.js`; `simClient.addAtomZ` and `wasmBridgeCommands.js::wasmAddAtomZ`
    - Parity: an `addAtom` branch in `scripts/parity/caseCommands.js` and a case generator (Z 1–118, N natural or a listed bound N, q −1 to +2); `wasm_add_atom` and `addAtom` are unchanged, and `capture-start.js --check` reports every existing cell unchanged
    - Browser check: an Og placed by Z draws and is named by its Element_Display_Record with the Unsupported_Element label. Record the interface for the canvas-first-ui palette (design Component 23, OD22)
    - Design Component 23, D25
    - _Requirements: 41.1, 41.2, 41.3, 41.4, 41.5, 41.7, 41.8, 41.9_

  - [ ]* 13.4 Write the property test for Z_Placement
    - `wasm-kernel/tests/add_atom_z.rs`
    - **Property 33: Z_Placement places a labelled atom and refuses invalid input unchanged**
    - **Validates: Requirements 41.2, 41.3, 41.4, 41.6**

  - [x] 13.5 Add the Decay_Speed_Control and the Auto_Clock
    - Kernel: `decay::shortest` and `decay_modes::modelled_weight` (the channel weights without a β CDF), exported read-only as `wasm_decay_shortest`; the worker `decayInfo` read gains `shortest`
    - Page: `src/sim/decaySpeed.js` (the presets, `autoClock`, `autoSend`), `src/sim/decaySpeedState.js` and `src/sim/decaySpeedControl.js`, mounted in the Inspector composition section through `inspectorCompPanel.js`; each choice sends one frame-stamped `decayScale` Command; the load defaults of OD19; the factor with its Illustrative_Marker and the shortest nuclide's shown half-life
    - Update the tests that assumed a factor of 1 in atom_builder. Browser tests: the menu at 1024 × 768 and 768 × 1024, Auto retargeting along a placed ²⁹⁴Og chain, and "Scene" restoring tritium_decay's factor
    - Design Component 24
    - _Requirements: 42.1, 42.2, 42.3, 42.4, 42.5, 42.6, 42.7, 42.8, 9.4, 23.3_

  - [ ]* 13.6 Write the property test for the Auto_Clock
    - `src/sim/decaySpeed.test.js`, on the vendored Wasm_Build
    - **Property 34: The Auto_Clock shows the shortest decaying half-life near 1 s**
    - **Validates: Requirements 42.3, 42.4, 42.5, 42.6, 42.9**

  - [x] 13.7 Add the Placement_Defaults and the superheavy_chain scene
    - Tables: `scripts/tables/elements/placement.js` (the `abundant`, `measured` and `natural` rules over `reference/nuclides.full.v1.json`), called by `build.js` and `check.js`; the generated `src/data/elementsAll*.js` records gain `place: { n, a, reason }`, and the Inspector's nuclide tooltip shows the reason
    - Kernel: `scenes.rs` `SUPERHEAVY_CHAIN_COMPONENTS` (12 `[294Og]`), the `superheavy_chain` SceneDef (Fill, a 1600 pm periodic cube, 298 K, γ 0.05, seed 313), and the `SCENE_LAYERS` entry (Decay_Clock 1.44·10¹¹, Range_Scale 10⁷); `tests/superheavy_chain.rs` with the chain example; `decay_scenes.rs`, `subatomic_flag.rs` and `catalog_smiles.rs` take the scene
    - Catalog and gallery: the `experimentCatalogSubatomic.js` entry with its `decayClock` record and the Lab_Gallery card text of design Component 25; `capture-start.js --check --add-new` records the 132 new cells only
    - Inspector: the note for a radioactive nuclide that is not a Decaying_Nuclide (`inspectorCompFull.js`), and the layer-off note beside the canvas-first-ui Subatomic toggle (OD20)
    - Design Component 25
    - _Requirements: 43.1, 43.2, 43.3, 43.4, 43.5, 43.6, 43.7, 43.8, 20.1, 20.3, 20.4_

  - [ ]* 13.8 Write the property test for the Placement_Defaults
    - `scripts/tables/elements/placement.test.js`
    - **Property 39: Placement defaults are bound ground states chosen by their rule**
    - **Validates: Requirements 43.1, 43.9**

  - [ ]* 13.9 Write the property test for the superheavy chain
    - `wasm-kernel/tests/superheavy_chain.rs` (the proptest beside task 13.7's example)
    - **Property 40: The superheavy chain follows the Full_Tier**
    - **Validates: Requirements 43.3**

  - [x] 13.10 Add the Radiation_Channel and the particle voices
    - `src/utils/audioChannels.js` gains `radiation: channel('events', 0.5)` after `geiger`; `audioMixerLabels.js`, `audioPrefs.js` and the migration follow; the new `audioRadiationMap.js` (bands and the Energy_Pitch_Map), `audioRadiationVoice.js` (the timbres and the Bell_Pair) and `audioRadiation.js` (the delivery reader); `src/pages/sandbox/sandboxAudioRadiation.js` subscribes to `onTrackDelivery` with the audio, layer and Soft_Start gates
    - Node tests on the fake AudioContext: one voice per kind with its timbre, the Bell_Pair in place of two pings, no noise node, panning through `audioPan`, and the Geiger_Channel unchanged. Browser test `audio-mixer-radiation.test.js`: the row, the meter and the mute at both tablet viewports
    - Design Component 21, D22
    - _Requirements: 36.1, 36.2, 36.3, 36.4, 36.5, 36.6, 36.7, 36.8_

  - [ ]* 13.11 Write the property test for the radiation pitch
    - `src/utils/audioRadiationMap.test.js`
    - **Property 30: Radiation pitch rises with energy within a kind**
    - **Validates: Requirements 36.5, 36.9**

  - [x] 13.12 Add the Radiation_Budget, the Radiation_Texture and the gates
    - `src/utils/audioRadiationTexture.js` (the per-kind rate average with hysteresis, the three-partial texture and its level law); `audioRadiation.js` gains the priority, stealing and dropping; `sandboxAudioRadiation.js` gains the first-delivery rule and the Calm, Reset mix and audio-off gates
    - An OfflineAudioContext render checks that a kind's RMS rises at most 6 dB from 20 to 2000 births per second
    - Design Component 21
    - _Requirements: 37.1, 37.2, 37.3, 37.4, 37.5, 37.6, 37.7_

  - [x] 13.13 Add the decay motifs and the transmutation sounds
    - The new `src/utils/audioDecayMotif.js` (the motif table), `audioTransmute.js` (the Snapshot difference, the pairing with Decay_Events, the fold into the Transmutation_Band, the gesture plan and the strum beyond four) and `audioTransmuteVoice.js` (the glide with its Lift or Settle, the Isotope_Grace_Note); wired in `sandboxAudioRadiation.js`
    - Node tests: one case per decay mode code, a free neutron's decay, a Composition_API +p and +n, a born and an erased atom, and a burst of 12 giving one strum
    - Design Components 21 and 22, D23
    - _Requirements: 38.1, 38.2, 38.3, 38.4, 38.5, 39.1, 39.2, 39.3, 39.4, 39.5, 39.6, 39.7_

  - [ ]* 13.14 Write the property test for the budgets
    - `src/utils/audioRadiationBudget.test.js`
    - **Property 31: The radiation and transmutation budgets are never exceeded**
    - **Validates: Requirements 36.2, 37.1, 37.2, 37.8, 38.5, 39.5**

  - [ ]* 13.15 Write the property test for the transmutation sound
    - `src/utils/audioTransmute.test.js`
    - **Property 32: The transmutation sound follows the composition change**
    - **Validates: Requirements 38.3, 39.1, 39.2, 39.3, 39.4, 39.7, 39.8**

  - [x] 13.16 Add the radiation review clips
    - `scripts/diag/audioClipsRadiation.js` (the synthetic deliveries and Snapshots on a seeded Poisson schedule); `audioClips.js` gains `radiation-kinds`, `radiation-rates`, `decay-motifs`, `transmutations` and `superheavy-chain`, written to `.check/audio-clips-radiation/` by default; `audioClipsScenes.js` records the superheavy_chain scene with its Radiation_Deliveries; `audioClipsReport.js` adds the radiation columns
    - A clip test renders one synthetic clip twice and compares the bytes. Never start or stop the dev server
    - Design Component 21
    - _Requirements: 40.1, 40.2, 40.3, 40.4, 40.5, 40.6_

  - [x] 13.17 Add the Radiation_Analysis panel, its store and the Track_Index
    - `src/components/organisms/radiation-analysis/` (`radiation-analysis.js`, `radiationAnalysisTemplate.js`, `radiation-analysis.css`), a Floating_Panel with the Energy, Detector, Tracks and disabled Spectrum tabs, Freeze, the window choice and the Decay_Speed_Control (task 13.5's control)
    - The `analysis` toggle in the Radiation group (`toolbarRadiation.js` `ANALYSIS_ITEM`, `toolbarContexts.js`, `uiIconsRadiation.js`, `toolbarText.js`), placed so the canvas-first-ui accordion groups can take it
    - `src/sim/radiationStore.js` (the birth ring, `links`, the event list; subscribed only while the panel is open or the chamber view is on) and `src/sim/trackIndex.js` (kind, birth energy, vertices, path length, end, parent)
    - Browser tests: the open and close, the layer-off message, no work while closed, and only `decayScale` sent
    - Design Component 26, D27
    - _Requirements: 44.1, 44.2, 44.6, 44.7, 44.8, 42.1_

  - [x] 13.18 Add the Energy_Histogram
    - `src/sim/radiationHistogram.js` (the 1/100-decade bins, the sliding window over the birth ring, Freeze) and `radiationHistogramDraw.js` (the log-energy axis, per-kind colours and dashes, the linear or log count axis, the line labels and β endpoint ticks, the Illustrative_Marker), shown in the panel's Energy mode
    - Integration through the worker: the reference spectra of design Component 26 (tritium_decay, decay_chain, neutron_activation, superheavy_chain and the three sources), each line within one bin
    - _Requirements: 45.1, 45.2, 45.3, 45.4, 45.5, 45.6, 45.7, 45.8_

  - [ ]* 13.19 Write the property test for the Energy_Histogram
    - `src/sim/radiationHistogram.test.js`
    - **Property 36: The Energy_Histogram counts each birth once in its energy bin**
    - **Validates: Requirements 45.1, 45.2, 45.9**

  - [x] 13.20 Add the Detector_Plot
    - `src/sim/radiationDetector.js` (the 120 bins of 60 frames from `onGeigerHit`, the anchor rule, R₀, the Expected_Curve) and `radiationDetectorDraw.js` (the plot, the clock-change marks, the labels, the no-detector state), shown in the panel's Detector mode; the source and Neutron_Source stop hooks feed the anchor
    - Browser check: in neutron_activation, after the beam stops, the plotted rate follows the ¹²⁸I Expected_Curve (T_shown ≈ 5 s)
    - _Requirements: 46.1, 46.2, 46.3, 46.4, 46.5, 46.6, 46.7_

  - [ ]* 13.21 Write the property test for the Detector_Plot
    - `src/sim/radiationDetector.test.js`
    - **Property 37: Detector bins conserve hits and the Expected_Curve halves every shown half-life**
    - **Validates: Requirements 46.1, 46.2, 46.8**

  - [x] 13.22 Add track inspection
    - `src/sim/trackPick.js` (atom first, then the nearest Track_Index segment within 24 CSS px) with the router hook in `sandboxFieldExplore.js` and `sandboxFieldRadiation.js`; `src/sim/rendererTracksPick.js` (the held highlight) called from `rendererTracks.js`; the Tracks mode's details card and its 50-row event list with a roving tab stop
    - Browser tests: a tapped α track's details at the default Range_Scale, a pick in the chamber view, a pick from the list, the highlight held past the fade, keyboard operation with 44 px targets
    - _Requirements: 47.1, 47.2, 47.3, 47.4, 47.5, 47.6_

  - [ ]* 13.23 Write the property test for track inspection
    - `src/sim/trackIndex.test.js`
    - **Property 38: Track inspection reports the birth energy and the parent event**
    - **Validates: Requirements 47.1, 47.7**

  - [x] 13.24 Document the Phase B follow-ups
    - The new `docs/physics-subatomic-sound.md` (the channel, the timbre and motif tables, the Energy_Pitch_Map, the budgets, the clips and how to render them) and `docs/physics-subatomic-analysis.md` (Z_Placement, the Placement_Default rule, the Decay_Speed_Control and the Auto_Clock, the superheavy chain and what is illustrative in it, the Radiation_Delivery, the panel's views); links from `docs/physics-subatomic-decay.md` and the README
    - Mark every new illustrative quantity in the UI and in the docs' exact-versus-illustrative tables
    - _Requirements: 25.5, 23.1, 23.2, 23.3_

- [x] 14. Checkpoint - Phase B follow-ups
  - Run `node scripts/test.js node|browser`, `cargo test --release --features cli`, `capture-start.js --check` (every existing cell unchanged; the 132 superheavy_chain cells new), `parity-presets.js baseline` and `--all --scenes superheavy_chain`, `scripts/parity/experiments.js`, the Gate_Tests (15/15), the elements table check, and the perf harness (knallgas_3d ≥ 57 fps and water_liquid ≥ 28.5 fps with the delivery and the radiation audio on)
  - Render the radiation clips (`node scripts/diag/audioClips.js --clips=radiation-kinds,radiation-rates,decay-motifs,transmutations,superheavy-chain --calm`) for the maintainer and record their levels
  - Live check on `/sandbox`: in atom_builder an Og placed with Auto runs ²⁹⁴Og → ²⁹⁰Lv → ²⁸⁶Fl → ²⁸²Cn with the motifs and glides, and ²⁸²Cn shows its fission note; the superheavy_chain card and its three α lines in the Energy_Histogram; tritium_decay's β⁻ continuum ending at 18.59 keV; neutron_activation's Detector_Plot after the beam stops against the ¹²⁸I curve; a tapped track's details; an Og placed with the layer off shows the decay-off note beside the Subatomic toggle
  - Write the Size_Record against checkpoint 4's (design Component 14, "Size policy"), and flag a gzip total above its Size_Ceiling without failing (Requirements 26.5, 26.6)
  - Apply the File_Size_Gate (code 150, tests 300, docs 500 lines) to the code, test and doc files in the codebase changed since checkpoint 4 (not `.check/`) and decompose every file over its limit before committing. The gate runs here, not per task (Requirements 25.6–25.8)
  - Report the open decisions OD19–OD26 to the maintainer. Commit in logical commits that stage explicit paths, and push without force. Ensure all tests pass, ask the user if questions arise.

- [x] 15. Phase B follow-ups, round 2 (checkpoint 14 feedback)
  - [x] 15.1 Make a placement into Auto deterministic
    - `src/sim/decaySpeedState.js` gains `autoForPlacement(z, n)`; the placement path (`src/sim/atomSpawn.js` and `src/sim/atomManager.js`, and canvas-first-ui task 41.1's `atomPlacer.js` when it lands) calls it before it sends `addAtomZ` or `addAtom`, so while Auto a Decaying_Nuclide's Auto_Clock goes out as a frame-stamped `decayScale` first
    - The half-life comes from the Nuclide_Page_Data (`src/sim/nuclideFull.js`); when it is not loaded, send the placement and let the next `decayInfo` read set Auto
    - Update the browser Decay_Speed_Control test (`inspector-decay-speed.test.js`) to cover a placed ²⁹⁴Og under Auto decaying at a steady factor
    - Design Component 27, OD27
    - _Requirements: 49.1, 49.2, 49.3, 49.4_

  - [ ]* 15.2 Write the property test for the Auto placement order
    - `src/sim/decaySpeed.test.js`, on the vendored Wasm_Build
    - **Property 41: A placement into Auto sets the nuclide's clock first**
    - **Validates: Requirements 49.1, 49.5**

  - [x] 15.3 Scope the first-delivery silence to enables and Reset mix
    - `src/pages/sandbox/sandboxAudioRadiation.js`: drop the epoch term from the silence test, keeping the audio enable (`audioStarts`) and a new Reset-mix signal (`src/utils/audioMixer.js::reset` bumps a `mixResets()` counter the reader consults); keep resetting the transmutation baseline on an epoch change so a load does not sound a spurious (Z, N) jump
    - Node tests (`sandboxAudioRadiation.test.js`): a scene load with audio on sounds its first delivery; an enable and a Reset mix stay silent; the budget bounds a first-delivery burst
    - Design Component 27, OD28
    - _Requirements: 50.1, 50.2, 50.3, 50.4_

  - [x] 15.4 Add the unmodelled-branch Inspector note
    - `src/sim/inspectorCompNoDecay.js` gains a line for a nuclide with a modelled and an unmodelled branch, read from the page-data `modes` list; `inspectorCompFull.js` and `inspectorComp.js` wire it and its Illustrative_Marker reason (the OD9 renormalisation)
    - Node and browser tests (`inspectorCompNoDecay.test.js`, `inspector-full-tier.test.js`): ²⁸⁶Fl reads "SF 41 % not modelled here; α runs as 100 %" with the marker; ²⁸²Cn keeps its "will not decay" note
    - Design Component 27, OD29
    - _Requirements: 51.1, 51.2, 51.3, 51.4_

  - [x] 15.5 Add the Scene_Beam_Switch
    - Kernel: `physics/types.rs` `State.scene_beam_on` (true at load), `physics/beam.rs::scene_step` returns early when off, `lib.rs::wasm_scene_beam(on)`; CLI `bin/qas_sim/commands.rs` `Command::SceneBeam` (`{"type":"sceneBeam","on":…}`, applied before frame f + 1, the `[beam] … on=` line); worker `src/sim/simCoreControlCmds.js` `sceneBeam`, logged frame-stamped in `simCore.js::LOG_FORMS`
    - Page: a Radiation-group control stops and restarts the loaded scene's beam; `src/components/organisms/radiation-analysis/radiationAnalysisDetector.js` adds the scene-beam stop to the anchor events
    - Parity: a `sceneBeam` branch in `scripts/parity/caseCommands.js` and the case generator (the Property 6 extension); rebuild the Wasm; `capture-start.js --check` reports every existing cell unchanged
    - Design Component 28, D30, OD30
    - _Requirements: 52.1, 52.2, 52.3, 52.4, 52.5, 52.7_

  - [x] 15.6 Add the Detector_Plot source attribution
    - `src/sim/radiationDetector.js` gains `attributedHit(hit, nuclide)` reading `radiationStore().links`; `radiationAnalysisDetector.js` adds the counts-from choice (all hits, or one nuclide), defaulting to the curve's nuclide; `src/sim/radiationDetectorNuclide.js` names it
    - Browser check: in neutron_activation, stop the scene beam (task 15.5) and count from ¹²⁸I, so the attributed rate follows the ¹²⁸I Expected_Curve against the free-neutron background
    - Design Component 28, OD31
    - _Requirements: 53.1, 53.2, 53.3, 53.4_

  - [ ]* 15.7 Write the property test for the detector attribution
    - `src/sim/radiationDetector.test.js`
    - **Property 42: The detector's attributed rate follows one nuclide's decays**
    - **Validates: Requirements 53.3, 53.5**

  - [x] 15.8 Record the photolysis targets read-only and deliver them
    - Kernel: `physics/tracks.rs` gains the Photolysis_Record (`photolysis`, `n_photolysis`, written by `physics/bonds.rs::kick_pair`, cleared and sealed like the births; outside `state_hash`); `lib.rs::get_photolysis_hits`, `wasm_photolysis_len`; CLI `--photolysis` prints the `PH` lines only with the flag
    - Worker: `src/sim/simCoreEvents.js` collects it after each step; `radiationDelivery` carries a `photolysis` block (slots → page ids); `simProtocolTracks.js` gains its stride and per-Snapshot cap
    - Parity: a `photolysis` part in `scripts/parity/tracks.js` and the legs; rebuild the Wasm; `capture-start.js --check` reports every existing cell unchanged
    - Design Component 29, D28, OD33
    - _Requirements: 56.1, 56.2, 56.5_

  - [ ]* 15.9 Write the property test for the read-only reads
    - `wasm-kernel/tests/view_only_reads.rs`
    - **Property 43: The emitter, photolysis and nucleus reads change no state**
    - **Validates: Requirements 54.5, 55.3, 56.2, 60.9**

  - [ ]* 15.10 Write the property test for the photolysis record
    - `scripts/parity/photolysis.test.js`
    - **Property 44: The photolysis record lists exactly the kicked slots**
    - **Validates: Requirements 56.1, 56.6**

  - [x] 15.11 Draw the emitter markers
    - `src/sim/emitterMarker.js` (pure: the marker and label from the scene meta and the Light_Source placement) and `src/sim/rendererRadiation.js` / `src/sim/sceneBeam.js` draw a labelled marker at each scene beam and Light_Source (the UV lamp of ozone, the moderated source of neutron_activation); a Light_Source marker draws with the layer off
    - Lab_Gallery and catalog text: `src/data/experimentCatalogSubatomic.js` and `src/data/experimentCatalogPhaseA2.js` (ozone) gain a sentence naming where the light or the beam comes from
    - Design Component 29, OD32
    - _Requirements: 54.1, 54.2, 54.3, 54.4_

  - [x] 15.12 Draw neutrons in flight
    - `src/sim/neutronTrail.js` (pure: the per-id recent-position ring) and `src/sim/rendererParticles.js` draw a brighter neutron with a short fading trail in the normal view; `src/sim/rendererTracksLegend.js` adds the "neutral, no track" line for the chamber view
    - Browser check: a thermal neutron leaves a readable trail at both tablet viewports; the chamber view draws no neutron track
    - Design Component 29, D29, OD34
    - _Requirements: 55.1, 55.2_

  - [x] 15.13 Draw the photon rays from the light source
    - `src/sim/rendererTracks.js` draws a Photon_Ray from the Light_Source Emitter_Marker to each kicked atom at the firing frame, coloured by `src/sim/particlePalette.js` for the photon energy, reading the delivery's `photolysis` block (task 15.8)
    - Browser check: ozone (and a knallgas photon spark) draws rays from the lamp to the split molecules in the UV and visible palette
    - Design Component 29
    - _Requirements: 56.3, 56.4_

  - [x] 15.14 Add the Beam_Target scene
    - Kernel: `wasm-kernel/src/scenes.rs` `beam_target` (`subatomic: true`, an empty target zone, a steady collimated thermal-neutron `Ignition::Beam` with its marker) and the `SCENE_LAYERS` entry `{ decay_scale: 1.0, range_scale: Some(0.0), xs_scale: Some(1e8) }`; `tests/decay_scenes.rs`, `subatomic_flag.rs` and `catalog_smiles.rs` take it
    - Catalog and gallery: `src/data/experimentCatalogSubatomic.js` entry (no `decayClock`, so the page selects Auto on load; the crossSection marker) and the Lab_Gallery card of design Component 30; `capture-start.js --check --add-new` records only the new cells
    - Rebuild the Wasm; confirm every existing cell is unchanged
    - Design Component 30, OD35, OD36
    - _Requirements: 57.1, 57.2, 57.4, 57.5, 57.6, 57.7, 20.1, 20.3_

  - [x] 15.15 Add the Beam_Control
    - `src/pages/sandbox/sandboxFieldBeamControl.js`: a Radiation-group control with the beam kind, the energy presets of the modelled kinds, on/off through the Scene_Beam_Switch (task 15.5), and the aim reused from the Radiation tools; a kind or energy change stops the scene beam and drives the chosen beam through `emitNucleon` (`src/sim/radiationNucleons.js`) along the aim
    - Browser check: toggling the beam, choosing a proton energy, and placing an element with Z_Placement into the beam
    - Design Component 30, OD36
    - _Requirements: 57.3, 58.1, 58.2, 58.3, 58.4_

  - [x] 15.16 Add the Nuclide_Population mode
    - `src/sim/nuclidePopulation.js` (pure: the time-series accumulator from the Snapshot compositions), `src/components/organisms/radiation-analysis/radiationAnalysisPopulation.js` (the mode's `mount`), `radiationAnalysisPopulationDom.js` and `src/sim/radiationPopulationDraw.js`, added to `radiationAnalysisModes.js::MODES` and the tab list in `radiation-analysis.js`; no work while hidden (OD26)
    - Browser check: in beam_target the population of each nuclide grows as the beam makes it; the Illustrative_Marker shows; nothing accumulates while the tab is hidden
    - Design Component 31, OD37
    - _Requirements: 59.1, 59.2, 59.3_

  - [ ]* 15.17 Write the property test for the Nuclide_Population
    - `src/sim/nuclidePopulation.test.js`
    - **Property 45: The Nuclide_Population counts each atom's nuclide once**
    - **Validates: Requirements 59.1, 59.2, 59.4**

  - [x] 15.18 Add the Nucleus_View
    - `src/sim/nucleusLayout.js` (pure: the Z + N nucleon positions in a projected sphere R = 1.2·A^⅓ fm), `src/sim/nucleusView.js` (canvas) and `src/sim/nucleusViewAnim.js` (the fly-in, the α cluster, the β flip with the W sketch, the γ flash, the capture and the breakup), mounted in the Inspector composition section (`inspectorCompPanel.js`) and enlargeable into a `nucleus-view` Floating_Panel; Reduced_Motion and the Illustrative_Marker; draw only while visible; the large-A budget (OD39)
    - Browser check: an atom's nucleus redraws as +p, +n and +e are pressed and as a decay runs; the panel stays within the render budget on ²⁹⁴Og
    - Design Component 32, D31, OD39
    - _Requirements: 60.1, 60.2, 60.3, 60.4, 60.5, 60.6, 60.7, 60.8, 60.9_

  - [ ]* 15.19 Write the property test for the Nucleus_View nucleons
    - `src/sim/nucleusLayout.test.js`
    - **Property 46: The Nucleus_View draws the composition's nucleons**
    - **Validates: Requirements 60.1, 60.7, 60.10**

  - [x] 15.20 Add the nucleon zoom and the quark structure
    - `src/sim/nucleusZoom.js`: tapping a nucleon zooms to its three Valence_Quarks (uud for a proton, udd for a neutron) with colour charges, Gluon_Flux lines and Sea_Quark pairs of zero net flavour, with the PDG mass note (u ≈ 2.16 MeV, d ≈ 4.70 MeV, p 938.272 MeV, n 939.565 MeV) and the "Z p (uud) + N n (udd) = 3A valence quarks" count; point the Developer_Drawer's `#quarkCanvas` at the view and retire `renderQuarkInspector` (`src/sim/inspectorAtom.js`, `inspectorMolecule.js`)
    - Browser check: a tapped proton shows uud and a neutron udd; Reduced_Motion stills the sea and the flux
    - Design Component 32, OD38
    - _Requirements: 61.1, 61.2, 61.3, 61.4, 61.5, 61.6, 61.7_

  - [ ]* 15.21 Write the property test for the quark structure
    - `src/sim/nucleusZoom.test.js`
    - **Property 47: The nucleon zoom shows the right quarks and neutral sea pairs**
    - **Validates: Requirements 61.2, 61.8**

  - [x] 15.22 Update the Phase E roadmap and document the follow-ups
    - `design.md` Future Work item 1 orders quark-level editing after fusion, maps d↔u to a β composition op, and keeps the nucleon as the kernel unit (confinement, string breaking)
    - The docs under `docs/` gain the Nucleus_View, the Beam_Target scene, the emitter markers, the visible neutrons, the photon rays and the Scene_Beam_Switch; mark every new illustrative quantity in the UI and in the docs' exact-versus-illustrative tables
    - Design Component 32, D32
    - _Requirements: 62.1, 62.2, 62.3, 62.4, 62.5, 25.5, 23.1, 23.2_

  - [x] 15.23 Add the Bath_Read and carry the Bath_Target in the Snapshot (first group 15 task)
    - Kernel: `wasm-kernel/src/lib.rs::wasm_get_bath_temp() -> f64` returns `State.bath_temp`, the Bath_Target in K, beside `wasm_set_bath`. It borrows immutably, writes nothing and adds no `State` field. No CLI line is added (design Component 33, "CLI print")
    - Kernel examples in `wasm-kernel/tests/ignition.rs`: methane_burn_3d's `st.bath_temp` is 1500 K before frame 10, 3000 K inside its 2000-frame pulse window and 1500 K after it; a `set_bath` inside the window survives the window's end; peroxide_decomp stays at 220 K before and after its frame-10 Thermal_Ignition
    - Protocol: `src/sim/simProtocolLayout.js` adds `H.BATH_T` (24), `HEADER_LEN` 25, `HEADER_LEN_V2` 24, `VERSION` 3 and `headerLen(version)`; `snapshotLenV1` keeps the version-1 length and `snapshotLen` gives the version-3 length. `src/sim/simProtocolDecode.js` reads the blocks from `headerLen(version)` and gives `bathTemp`, NaN for a version-1 or version-2 Snapshot. Update the header comments of `simProtocol.js` and `simProtocolLayout.js`
    - Worker: `src/sim/simCoreSnapshot.js` reads `wasm.wasm_get_bath_temp?.()` in `gather` and writes it into `H.BATH_T` in `fillHeader`, or NaN without the getter
    - Page: `src/sim/wasmBridgeMirror.js::mirrorScalars` sets `SimState.kernelBathTemp = snap.bathTemp`; `src/store/SimState.js` declares `kernelBathTemp` (K, default NaN). `SimState.bathTemp` and `targetBathTemp` are unchanged
    - Tests: `simProtocol.test.js` (the version-3 header, and a version-2 and a version-1 Snapshot decoding as before with `bathTemp` NaN); the hand-built Snapshots of `inspector-composition.test.js` and `inspector-ionization.test.js`; `simCoreSnapshot.test.js` on the vendored Wasm_Build (peroxide_decomp past frame 10 reads 220 K; methane_burn_3d reads 1500 K before frame 10, 3000 K once its pulse fires, and a `bath` Command's value after it; a fake `wasm` without the getter writes NaN)
    - Rebuild the Wasm; `capture-start.js --check` reports every existing cell unchanged, and the Golden_Test is unchanged
    - Record the interface as built for canvas-first-ui task 45 (export, Snapshot field and index, decoded field, `SimState` name, unit) as "As built (task 15.23)" in design Component 33, with any deviation
    - Design Component 33, D33
    - _Requirements: 63.1, 63.2, 63.3, 63.4, 63.5, 63.6, 63.7, 63.8, 63.9, 63.10, 63.11, 63.12, 63.13_

  - [ ]* 15.24 Write the property test for the Bath_Read
    - `src/sim/simCoreBath.test.js`, on the vendored Wasm_Build through the Sim_Worker core
    - **Property 48: Every Snapshot carries the kernel's bath target, and reading it changes nothing**
    - **Validates: Requirements 63.2, 63.6, 63.8, 63.9, 63.11, 63.14**

- [-] 16. Checkpoint - Phase B follow-ups, round 2
  - Run `node scripts/test.js node|browser`, `cargo test --release --features cli`, `capture-start.js --check` (every existing cell unchanged; the new beam_target cells new), `parity-presets.js baseline` and `--all --scenes beam_target`, `scripts/parity/experiments.js` (the Scene_Beam_Switch and the photolysis-record parity included), the Gate_Tests (15/15), and the elements table check
  - Perf harness: knallgas_3d ≥ 57 fps and water_liquid ≥ 28.5 fps under load, with the emitter markers, the neutron trails, the photon rays and the Nucleus_View on, with an A/B against checkpoint 14 if rows miss
  - Prove the hashes unchanged (Properties 43 and 48): the Emitter_Read, the Photolysis_Record, the Nucleus_View read and the Bath_Read (with the Snapshot's `H.BATH_T` field) change no state hash, Golden_Test output or Start_Hash_Manifest cell (Requirements 54.5, 56.2, 60.9, 63.11)
  - Live check on `/sandbox` at 1024×768 and 768×1024: `SimState.kernelBathTemp` reads 3000 K during methane_burn_3d's pulse and 220 K after peroxide_decomp loads; the ozone UV lamp and its photon rays; neutron_activation's source marker, visible neutrons and, with the scene beam stopped and the plot counting from ¹²⁸I, the Detector_Plot following the ¹²⁸I curve; a ²⁹⁴Og placed under Auto decaying deterministically; a radioactive scene loaded with audio on sounding its first delivery; ²⁸⁶Fl's unmodelled-branch note; the Beam_Target scene with an element placed into the beam and the Nuclide_Population growing; the Nucleus_View redrawing as the subatomic buttons are pressed, and the nucleon zoom
  - Render the radiation clips for the maintainer if the audio changed, and record their levels
  - Write the Size_Record against checkpoint 14's (design Component 14, "Size policy"), and flag a gzip total above its Size_Ceiling without failing (Requirements 26.5, 26.6)
  - Apply the File_Size_Gate (code 150, tests 300, docs 500 lines) to the code, test and doc files in the codebase changed since checkpoint 14 (not `.check/`) and decompose every file over its limit before committing. The gate runs here, not per task (Requirements 25.6–25.8)
  - Report the open decisions OD27–OD40 to the maintainer, and report that the Bath_Read interface of design Component 33 is in place for canvas-first-ui task 45. Commit in logical commits that stage explicit paths, and push without force. Ensure all tests pass, ask the user if questions arise.

- [ ] 5. Phase C: Photons and excitation
  - [~] 5.1 Build the Spectral_Table
    - `scripts/tables/subatomic/build.js` adds the spectral source; `reference/spectra.subatomic.v1.json` (hydrogen marked `rydberg`, strong NIST ASD lines for the others including the sodium D doublet) and `wasm-kernel/src/tables/spectra.inc`; `check.js` covers it
    - _Requirements: 7.2, 7.4, 7.5_

  - [~] 5.2 Implement the Excitation_Engine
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

  - [~] 5.5 Add flame and thermal excitation and the visible palette
    - `excitation.rs`: collisional excitation at high temperature on the `Excite` stream, sodium relaxing near 589 nm, the knallgas flash with the flag on without changing its MD trajectory; the emitted photons draw as Photon_Rays coloured by `src/sim/particlePalette.js` (task 3.29), so sodium's 589 nm shows its spectral yellow; the rate is an Illustrative_Marker
    - _Requirements: 14.4, 15.1, 15.2, 15.4, 15.5, 18.1_

  - [~] 5.6 Add the Photon_Source tool and the photon interactions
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

  - [~] 5.10 Add the Spectrum mode of the Radiation_Analysis, the Spectrometer tool, and the flame scene
    - Amended after checkpoint 4: the Spectrum_Readout is the Radiation_Analysis panel's Spectrum mode (task 13.17, design Component 26), not a separate panel or `spectrumReadout.js`
    - The mode reads the photon births of `src/sim/radiationStore.js`, the accumulator the Energy_Histogram already uses, and draws intensity against wavelength (λ = hc/E, the `particlePalette.js` constant) with the visible-colour strip, per OD4. Emitted photons and, from task 5.6 on, absorbed photons (`PR_ABSORBED` rays) are separate series. Extend Property 36's test to the wavelength view, so each photon counts once in each view
    - The Spectrometer tool in the Radiation context opens the panel in Spectrum mode for the scene, or for a region dragged on the canvas
    - `scenes.rs` `flame_sodium` scene with its catalog entry and gallery card; `capture-start.js --add-new`
    - _Requirements: 14.5, 15.3, 17.6, 20.1, 20.3, 48.1, 48.2, 48.3, 48.4_

  - [~] 5.11 Add emission-line audio tones
    - Amended after checkpoint 4: the tones play on the Radiation_Channel through task 13.10's voice path. A visible or ultraviolet photon, which the Energy_Pitch_Map holds at C4 below 1 keV, takes a pitch from the element's Element_Note or from the line wavelength (Req 19.3). The pitch is quantised, shares the Radiation_Budget and the Radiation_Texture of task 13.12, and follows the Soft_Start and the Calm_Preset; extend Property 30's test to the optical band
    - _Requirements: 19.3, 36.5, 37.1_

  - [~] 5.12 Register the Phase C validation and parity
    - `scripts/validate/tests/subC.js`: Balmer-line, photoelectric-threshold, Compton-shift, and 511 keV annihilation Target_Tests; parity extended to the Phase C scenes; the 15 Gate_Tests stay green
    - _Requirements: 20.4, 20.6, 22.3, 22.4, 22.5, 22.6_

  - [~] 5.13 Document Phase C and mark the illustrative quantities
    - `docs/physics-subatomic-spectra.md` (level sources, the Rydberg exactness, the collisional-excitation rate as illustrative, the exact-versus-illustrative split); Illustrative_Markers in the UI
    - _Requirements: 23.1, 23.2, 25.5_

- [~] 6. Checkpoint - Phase C photons and excitation
  - Flame colours and emission spectra appear; the Balmer, photoelectric-threshold, Compton-shift, and annihilation Target_Tests pass within tolerance; excitation conserves energy (Property 20); the knallgas flash does not change its MD trajectory; Golden_Test, Property 1, and the 15 Gate_Tests pass
  - Write the Size_Record against checkpoint 16's (design Component 14, "Size policy"), adding the Spectral_Table, and flag a gzip total above its Size_Ceiling without failing (Requirements 26.5, 26.6)
  - Apply the File_Size_Gate to the code, test and doc files in the codebase changed since checkpoint 16 (not `.check/`) and decompose every file over its limit before committing. Ensure all tests pass, ask the user if questions arise.

- [ ] 7. Phase D: Electrons and X-rays
  - [~] 7.1 Build the Xray_Table
    - `scripts/tables/subatomic/build.js` adds the Kα/Kβ source (Moseley or X-ray Data Booklet); `reference/xray.subatomic.v1.json` and `wasm-kernel/src/tables/xray.inc`; `check.js` covers it
    - _Requirements: 7.3, 7.4, 7.5_

  - [~] 7.2 Extend the stopping-power table and charged-particle deposition
    - Extend `reference/stopping.subatomic.v1.json` and its include (dry air from task 3.27) with illustrative ESTAR/ASTAR values for water and argon; `particles.rs` deposits electron and positron energy at nearby atoms along the path and spawns secondary (δ) electrons, which leave their own Ionisation_Tracks; labelled illustrative
    - _Requirements: 7.4, 12.5, 13.4_

  - [~] 7.3 Add the Electron_Gun tool and beam input
    - `src/pages/sandbox/sandboxFieldRadiation*.js` Electron_Gun with an energy picker sending `emitElectron`; `wasm_emit_electron`, `emitElectron` worker command; electron particles into the Particle_System
    - _Requirements: 17.3, 18.3_

  - [~] 7.4 Implement the Xray_Engine
    - `wasm-kernel/src/physics/xray.rs`: characteristic Kα/Kβ emission when an inner-shell vacancy is filled (Xray_Table energy) and a bremsstrahlung continuum from a decelerating electron, on the `Xray` stream; single K-shell model per OD7
    - Design Component 8, D9
    - _Requirements: 16.1, 16.2, 16.3_

  - [ ]* 7.5 Write the property test for the Moseley trend
    - `wasm-kernel/tests/xray_moseley.rs`
    - **Property 21: Characteristic Kα rises with Z and follows Moseley**
    - **Validates: Requirements 16.6**

  - [~] 7.6 Add the X-ray-tube scene and the spectrometer display
    - `scenes.rs` `xray_tube` (electron beam onto a target, `subatomic: true`) with its catalog entry and gallery card; the Spectrometer opens the Radiation_Analysis Spectrum mode (task 5.10, amended after checkpoint 4), which shows the bremsstrahlung continuum and the characteristic lines, and the Energy_Histogram shows the same photons on its energy axis; the non-visible palette labels X-ray photons; `capture-start.js --add-new`
    - _Requirements: 16.4, 16.5, 18.2, 20.1, 20.3, 48.1_

  - [~] 7.7 Register the Phase D validation and parity
    - `scripts/validate/tests/subD.js`: the Moseley Kα-trend Target_Test; parity extended to the X-ray scenes; the 15 Gate_Tests stay green
    - _Requirements: 20.4, 20.6, 22.2_

  - [~] 7.8 Verify the performance budgets
    - the perf harness Target_Tests measure `knallgas_3d` (≥ 57 fps) and `water_liquid` (≥ 28.5 fps) with the flag on, and the CLI `water_cluster` and `knallgas_3d` mean frame time (≤ 1.05× start-of-feature); the `alloc.rs` test covers `decay`, `particles`, `excitation`, and `xray`; a flag-off scene shows no added per-frame cost
    - _Requirements: 21.1, 21.2, 21.3, 21.4, 21.5, 21.6_

  - [~] 7.9 Document Phase D, mark illustrative quantities, and check conventions
    - `docs/physics-subatomic-xray.md` (Moseley, bremsstrahlung shape and cross sections as illustrative, the exact-versus-illustrative split); Illustrative_Markers; confirm every added JS/CSS file passes `node scripts/spec.js imports`, and list any file flagged over the File_Size_Gate for checkpoint 8
    - _Requirements: 23.1, 23.2, 25.1, 25.2, 25.3, 25.5, 25.7_

- [~] 8. Checkpoint - Phase D electrons and X-rays
  - The X-ray-tube scene shows the continuum and the characteristic lines; the Moseley Target_Test passes; the performance budgets hold with the flag on and the flag-off cost is unchanged; Golden_Test, Property 1, and the 15 Gate_Tests pass
  - Write the Size_Record against checkpoint 6's (design Component 14, "Size policy"), adding the Xray_Table and the extended stopping-power table, and flag a gzip total above its Size_Ceiling without failing (Requirements 26.5, 26.6)
  - Apply the File_Size_Gate to the code, test and doc files in the codebase changed since checkpoint 6 (not `.check/`) and decompose every file over its limit before committing. Ensure all tests pass, ask the user if questions arise.

- [ ] 9. Phase E: Deferred roadmap only
  - [~] 9.1 Record the deferred roadmap
    - Confirm `design.md` "Future Work" lists the eight deferred items (nucleon/quark structure, the exploding erase with the Binding_Energy_Release, fission/fusion, pair production, tunnelling with the realism-expansion note, spin and Stern–Gerlach, Pauli shell filling, the double slit), their order, the reason for the order, and how the Phase B capture machinery is the foundation for D + T fusion; add a short pointer in `docs/`; no item is implemented
    - _Requirements: 24.1, 24.2, 24.3, 24.4, 24.5_

- [~] 10. Final checkpoint - Ensure all tests pass
  - Run `npm run check`; every stage passes; the Golden_Test, Start_Hash_Test, Property 1, the 15 Gate_Tests, and the parity gates pass; every new scene has its own golden baseline and existing baselines are unchanged
  - Write the final Size_Record against checkpoint 8's and against checkpoint 12's baseline (design Component 14, "Size policy"), and flag a gzip total above its Size_Ceiling without failing (Requirements 26.5, 26.6)
  - Apply the File_Size_Gate to the code, test and doc files in the codebase changed since checkpoint 8 (not `.check/`) and decompose every file over its limit before committing. Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP. Tasks 1.3 (Property 1, the regression net) and 1.15 (Properties 6 and 7, CLI/Wasm/Worker parity and determinism) are intentionally required, because every later phase depends on byte-identical off-trajectories and on parity.
- Property numbering restarts at 1 for this spec. Property tests use `proptest` (256 cases for pure functions, 100 for kernel-state properties, 32 for binary- or worker-spawning properties) and `fast-check` (`numRuns: 200`), each tagged with the feature name, the property number, and its title in a comment.
- Every new process is gated by `State.subatomic`; no task edits `BASELINE`, an existing preset, an existing scene, or the parked realism-expansion physics (its gates G49, G50 and its `leps`/`so-quench` items are untouched). New presets are built as `{ name, subatomic: true, ..BASELINE }`.
- Every new scene needs an Experiment_Catalog entry (parity gate P2) in `src/data/experimentCatalogSubatomic.js` and a Lab_Gallery card; parity and start-hash tooling pick up new scenes from `--list-scenes` and `--add-new`.
- Reference values come only from the sources named in the design research table and the generated JSON; no value is invented. Each Reference_Table entry carries a source and the required uncertainties, checked by `scripts/tables/subatomic/check.js`.
- The open decisions OD1–OD18 in the design carry recommended defaults; a checkpoint may revise one without reworking earlier phases. The maintainer resolved OD17 (the gate scope) and OD18 (the size budgets) after checkpoint 12.
- Tasks within a wave of the dependency graph write disjoint files; tasks that share a file (`scenes.rs`, `config.rs`, `types.rs`, `lib.rs`, `particles.rs`, `decay.rs`, `capture.rs`, `composition.rs`, `composition_api.rs`, `inspectorComp.js`, `toolbarContexts.js`, `rendererTracks.js`, `clearstack.spec.js`, a validation registry file, a catalog split file, the Start_Hash_Manifest) are in different waves.
- **Checkpoint 2 revision.** Tasks 11–12 are the Phase A follow-ups from the maintainer's checkpoint 2 feedback. They are numbered 11–12 because 1–10 are used, and the graph runs them after checkpoint 2 and before Phase B.
  - *Kernel tasks.* 11.1, 11.3, 11.4 and 11.7 change the kernel's nuclide lookup, error codes and names. With no op applied, every existing trajectory, Golden_Test output and Start_Hash_Manifest cell stays byte-identical, because Natural_Mode resolves against the Detailed_Tier first (design D13). Checkpoint 12 re-proves it.
  - *UI-only tasks.* 11.9–11.11 change only the renderer and its committed fit data.
  - *Phase B additions.* Tasks 3.17–3.34 come from the same feedback. They are listed after 3.16 in numeric order, and the graph sets the order: 3.17 (the Ionization_Table) is the first Phase B task, before the ledger (3.1).
  - *Amended tasks.* The texts of the not-started tasks 3.1, 3.2, 3.5, 3.9, 3.13, 3.15, 5.5, 7.2, 7.9, 9.1 and the checkpoints 4, 6, 8 and 10 were amended for it. No completed task (1.1–1.15, checkpoint 2) changed.
- Property numbering continues from 21: Properties 22–29 come from the checkpoint 2 revision (design "Correctness Properties", "Checkpoint 2 revision"). The table checks of Requirements 26 and 30–31 extend Property 9 (task 11.2), and free-neutron decay extends Property 10.
- **File_Size_Gate** (Requirement 25.6–25.9, design Component 20):
  - *Limits.* Code 150 lines (`.js`/`.css`, not tests; `node scripts/spec.js code lines`), tests 300 (`*.test.js`; `node scripts/spec.js tests`), and docs 500 (`.md` outside `.kiro/`; the clearstack `docs` check through the one-liner in the design, because `node scripts/spec.js docs` opens the docs browser).
  - *During a task.* A file over its limit is a flag in the task's as-built notes, not a blocker.
  - *At each checkpoint.* After the tests pass, every file changed since the previous checkpoint that is over its limit is decomposed before the commit.
  - *Scope (OD17, resolved).* The gate covers only code, tests and docs in the codebase. canvas-first-ui task 36.2 excludes `.check/` through clearstack's ignore settings.
  - *Outside the gate.* The `.kiro/specs` documents, Rust files, and `.check/` and other git-ignored scratch files; files that predate the feature and are unchanged stay as they are.
  - *Baseline.* 15 code, 1 test and 9 docs violations before canvas-first-ui task 36.2, and an expected 12, 1 and 3 after it, once the `.check/` entries drop (design Component 20).
  - *Per task.* The import-alias rule (`node scripts/spec.js imports`) stays a check for every task.
- **Post-checkpoint-12 revision** (maintainer decisions OD17 and OD18):
  - *Sizes (OD18, design D21 and Component 14 "Size policy").* The hard Wasm and page-data caps of Requirements 26.5 and 26.6 are retired. From checkpoint 4 on, each checkpoint writes a Size_Record (size, gzip size, and the growth of both since the previous checkpoint) and flags a gzip total above its Size_Ceiling without failing. The default ceilings are 2 MiB gzip for the Wasm_Build and 2 MiB gzip for the Lazy_Page_Data total, and the maintainer can change them.
  - *Between checkpoints.* Any task that rebuilds the Wasm or regenerates a table (for example 3.17, 3.22, 3.27, 5.1, 7.1 and 7.2) records its sizes in its as-built notes and goes on. The former 2,145 B gzip margin does not constrain Phase B.
  - *What stays.* Large page data stays lazily loaded, and the kernel keeps its zero-copy table reads.
  - *Deferred.* Hosting (compressed transfer with gzip or brotli, and long-cache headers) belongs to deployment and has no task here (design Future Work, "Deferred note: hosting").
  - *Amended tasks.* The not-started tasks 3.17 and 3.22 and the checkpoints 4, 6, 8 and 10. No completed task (1.x, 2, 11.x, 12) changed, and no task, requirement or property number changed.
- **Post-checkpoint-4 revision** (Requirements 36–48, design Components 21–26, Properties 30–40, OD19–OD26):
  - *Placement.* Tasks 13–14 are numbered 13 onward because 1–12 are used. The graph runs them after checkpoint 4 and before Phase C, and it sets their order: the list groups each property test under its feature, while the graph runs, for example, the audio task 13.10 beside the kernel task 13.3. Each wave holds at most one task that rebuilds the Wasm_Build (13.1, 13.3, 13.5, 13.7), and no task in that wave reads the vendored build or the CLI binary.
  - *Kernel tasks.* 13.1 (Particle_Births), 13.3 (Z_Placement), 13.5 (the read-only shortest-half-life query) and 13.7 (the superheavy_chain scene) are additive. Every existing trajectory, Golden_Test output and Start_Hash_Manifest cell stays byte-identical; only the scene's 132 cells are new. `wasm_add_atom` is not changed.
  - *UI-only tasks.* 13.10–13.24, apart from the page parts of 13.3, 13.5 and 13.7.
  - *Coordination with canvas-first-ui.* Its 118-element Element_Palette calls `addAtomZ` with the `place` records of task 13.7 for every Z outside the 16 page elements (OD22). Its Inspector Subatomic toggle hosts task 13.7's layer-off note (OD20). Its accordion groups and View group may move the Cloud_Chamber_View toggle; task 13.17's Analysis control stays in the Radiation group.
  - *Amended tasks.* The not-started 5.10 (the Spectrum mode of the Radiation_Analysis), 5.11 (emission tones on the Radiation_Channel), 7.6 (the Spectrometer opens that mode) and checkpoint 6 (sizes and the gate since checkpoint 14). No completed task changed (1.x, 2, 11.x, 12, the completed 3.x and 4), and no task, requirement or property number changed.
  - *Properties.* Numbering continues at 30. Z_Placement and Particle_Birth parity extend Properties 6 and 7, and task 5.10 extends Property 36.
  - *Line limits.* Checkpoint 14 applies the File_Size_Gate. A file over its limit during a group 13 task is a flag in its as-built notes, not a blocker (Requirements 25.6–25.8).
- **Post-checkpoint-14 revision** (Requirements 49–62, design Components 27–32, Properties 41–47, OD27–OD40):
  - *Placement.* Tasks 15–16 are numbered 15 onward because 1–14 are used. The graph runs them after checkpoint 14 and before Phase C, so task 5.1 waits on checkpoint 16. Each wave holds at most one task that rebuilds the Wasm_Build (15.23, 15.5, 15.8, 15.14), and no task in that wave reads the vendored build or the CLI binary.
  - *Kernel tasks.* 15.23 (the Bath_Read), 15.5 (the Scene_Beam_Switch), 15.8 (the Photolysis_Record and its delivery) and 15.14 (the beam_target scene) are additive: every existing trajectory, Golden_Test output and Start_Hash_Manifest cell stays byte-identical; only beam_target's cells are new, and `scene_beam_on` and the Photolysis_Record are outside `state_hash`. The Bath_Read reads the existing `bath_temp` and writes nothing.
  - *Bath_Read amendment (2026-12-17, Requirement 63, design Component 33 and D33, Property 48).* The maintainer chose a read-only kernel export of the Bath_Target over canvas-first-ui's page model of the scene's thermal pulse, which was wrong in methane_burn_3d and peroxide_decomp. Task 15.23 is numbered after 15.22 but runs alone in the first group 15 wave, right after checkpoint 14, because canvas-first-ui task 45 waits on it. It rebuilds the Wasm and writes `lib.rs`, which 15.5 and 15.8 also write, in later waves. Its property test 15.24 runs in the next wave with 15.1, 15.3 and 15.4, none of which rebuilds the Wasm. The interface canvas-first-ui reads is `wasm_get_bath_temp()`, the Snapshot field `H.BATH_T` (index 24, layout version 3), the decoded `snap.bathTemp` and the mirror `SimState.kernelBathTemp`, all in kelvin, NaN when absent.
  - *View-only tasks.* 15.1, 15.3, 15.4, 15.6, 15.11–15.13 and 15.15–15.22 change the page only. The emitter markers, the neutron trails, the photon rays and the Nucleus_View are proven to change no hash at checkpoint 16 (Property 43).
  - *Coordination.* canvas-first-ui round 3 builds the 118-element Element_Palette (task 41), the accordion Radiation group (task 38) and the Subatomic_Switch (task 39.3); the Beam_Control and the Beam_Target placement use `addAtomZ` through that palette when it lands and the Place tool until then. guided-labs may load the beam_target scene and send the Scene_Beam_Switch; this spec owns both. canvas-first-ui task 45 reads `SimState.kernelBathTemp` from task 15.23 and confirms that 15.23 has landed before it starts.
  - *Amended task.* Checkpoint 6 now sizes and gates against checkpoint 16. No completed task changed, and no earlier task, requirement or property number changed.
  - *Properties.* Numbering continues at 41 (Properties 41–47, and 48 from the Bath_Read amendment). The Scene_Beam_Switch parity extends Property 6.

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
    { "id": 14, "tasks": ["11.1"] },
    { "id": 15, "tasks": ["11.3"] },
    { "id": 16, "tasks": ["11.2", "11.4"] },
    { "id": 17, "tasks": ["11.5", "11.6"] },
    { "id": 18, "tasks": ["11.7"] },
    { "id": 19, "tasks": ["11.8", "11.9"] },
    { "id": 20, "tasks": ["11.10"] },
    { "id": 21, "tasks": ["11.11", "11.12"] },
    { "id": 22, "tasks": ["12"] },
    { "id": 23, "tasks": ["3.17"] },
    { "id": 24, "tasks": ["3.1"] },
    { "id": 25, "tasks": ["3.18", "3.2"] },
    { "id": 26, "tasks": ["3.3", "3.4"] },
    { "id": 27, "tasks": ["3.5"] },
    { "id": 28, "tasks": ["3.6"] },
    { "id": 29, "tasks": ["3.7", "3.8"] },
    { "id": 30, "tasks": ["3.21"] },
    { "id": 31, "tasks": ["3.19"] },
    { "id": 32, "tasks": ["3.20", "3.22"] },
    { "id": 33, "tasks": ["3.9"] },
    { "id": 34, "tasks": ["3.10"] },
    { "id": 35, "tasks": ["3.23"] },
    { "id": 36, "tasks": ["3.24"] },
    { "id": 37, "tasks": ["3.25", "3.26"] },
    { "id": 38, "tasks": ["3.27"] },
    { "id": 39, "tasks": ["3.11"] },
    { "id": 40, "tasks": ["3.12"] },
    { "id": 41, "tasks": ["3.13"] },
    { "id": 42, "tasks": ["3.28"] },
    { "id": 43, "tasks": ["3.29"] },
    { "id": 44, "tasks": ["3.30", "3.31"] },
    { "id": 45, "tasks": ["3.32"] },
    { "id": 46, "tasks": ["3.33"] },
    { "id": 47, "tasks": ["3.14"] },
    { "id": 48, "tasks": ["3.15"] },
    { "id": 49, "tasks": ["3.16", "3.34"] },
    { "id": 50, "tasks": ["4"] },
    { "id": 51, "tasks": ["13.1"] },
    { "id": 52, "tasks": ["13.3", "13.10"] },
    { "id": 53, "tasks": ["13.2", "13.4", "13.11", "13.12"] },
    { "id": 54, "tasks": ["13.5", "13.13"] },
    { "id": 55, "tasks": ["13.7", "13.14", "13.15"] },
    { "id": 56, "tasks": ["13.6", "13.8", "13.9", "13.17"] },
    { "id": 57, "tasks": ["13.16", "13.18"] },
    { "id": 58, "tasks": ["13.19", "13.20"] },
    { "id": 59, "tasks": ["13.21", "13.22"] },
    { "id": 60, "tasks": ["13.23", "13.24"] },
    { "id": 61, "tasks": ["14"] },
    { "id": 62, "tasks": ["15.23"] },
    { "id": 63, "tasks": ["15.1", "15.3", "15.4", "15.24"] },
    { "id": 64, "tasks": ["15.2"] },
    { "id": 65, "tasks": ["15.5"] },
    { "id": 66, "tasks": ["15.6"] },
    { "id": 67, "tasks": ["15.7"] },
    { "id": 68, "tasks": ["15.8"] },
    { "id": 69, "tasks": ["15.9", "15.10"] },
    { "id": 70, "tasks": ["15.11", "15.12", "15.13"] },
    { "id": 71, "tasks": ["15.14"] },
    { "id": 72, "tasks": ["15.15", "15.16"] },
    { "id": 73, "tasks": ["15.17"] },
    { "id": 74, "tasks": ["15.18"] },
    { "id": 75, "tasks": ["15.19"] },
    { "id": 76, "tasks": ["15.20"] },
    { "id": 77, "tasks": ["15.21"] },
    { "id": 78, "tasks": ["15.22"] },
    { "id": 79, "tasks": ["16"] },
    { "id": 80, "tasks": ["5.1"] },
    { "id": 81, "tasks": ["5.2"] },
    { "id": 82, "tasks": ["5.3", "5.4"] },
    { "id": 83, "tasks": ["5.5"] },
    { "id": 84, "tasks": ["5.6"] },
    { "id": 85, "tasks": ["5.7", "5.8", "5.9"] },
    { "id": 86, "tasks": ["5.10"] },
    { "id": 87, "tasks": ["5.11"] },
    { "id": 88, "tasks": ["5.12"] },
    { "id": 89, "tasks": ["5.13"] },
    { "id": 90, "tasks": ["6"] },
    { "id": 91, "tasks": ["7.1"] },
    { "id": 92, "tasks": ["7.2"] },
    { "id": 93, "tasks": ["7.3"] },
    { "id": 94, "tasks": ["7.4"] },
    { "id": 95, "tasks": ["7.5"] },
    { "id": 96, "tasks": ["7.6"] },
    { "id": 97, "tasks": ["7.7"] },
    { "id": 98, "tasks": ["7.8"] },
    { "id": 99, "tasks": ["7.9"] },
    { "id": 100, "tasks": ["8"] },
    { "id": 101, "tasks": ["9.1"] },
    { "id": 102, "tasks": ["10"] }
  ]
}
```
