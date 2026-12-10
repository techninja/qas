# Requirements Document

## Introduction

This feature builds on three completed or parked specs in this repository: `.kiro/specs/physics-platform-buildout/` (the kernel, validation, and parity tooling), `.kiro/specs/realism-expansion/` (reactive chemistry, charges, and the first sketch of a composition/decay model, parked at task 5.41), and `.kiro/specs/canvas-first-ui/` (the canvas-first front end, done through checkpoint 33). It makes an atom be described by its actual contents — protons, neutrons, and electrons — and uses a change to those contents as the one mechanism for transmutation, ionisation, and capture. On that foundation it adds the confirmed, if illustrative, behaviours of atomic and subatomic matter: radioactive decay with emitted particles, electronic excitation and emission spectra, the photoelectric effect, Compton scattering, and characteristic and bremsstrahlung X-rays, each surfaced through the existing UI (Inspector, tools, Lab_Gallery, audio, particle rendering).

The maintainer's direction: describe an atom by its contents and allow mutation of elements via radiation; get as many confirmed atomic and subatomic behaviours in as possible without losing iteration speed; and, once nucleons exist, make an "exploding erase" that releases binding energy and affects neighbours (the canvas-first-ui spec deferred that erase to this spec). The maintainer is away and has approved proceeding; the open decisions are recorded in the design with a recommended default and alternatives.

The guiding rules carried from the previous specs are binding here:

- **Opt-in per scene.** Every new behaviour is gated by a scene-level **Subatomic_Layer** flag. While the flag is off, the kernel state, the Golden_Test output, and the start-of-feature state hashes stay byte-identical to the values at the start of this feature. New behaviour changes only scenes that opt in, and those scenes get their own golden baselines.
- **Kernel is the single source of truth.** A deterministic Rust/Wasm kernel (`wasm-kernel/`) owns the physics; the CLI_Harness (`qas_sim`), the Wasm_Build, and the Sim_Worker run the same source and stay bitwise equal. The Sandbox_UI reads Snapshots and sends Commands only.
- **Determinism.** Every stochastic process (decay, radiation emission and interaction, thermal excitation) draws from a counter-based Random_Stream keyed by seed, frame, substep, slot, and draw index, sampled at frame boundaries, so CLI/Wasm/Worker parity holds and no per-pair-per-step work is added for rare events.
- **Iteration speed.** The layer costs nothing when off and keeps the existing render and simulation budgets when on, through event-driven processing at frame boundaries, capped particle counts, and reuse of the existing neighbour structures.
- **Honesty.** Every illustrative simplification is labelled in the UI, as the orbital clouds already are, and the design states what is exact and what is illustrative.

This feature does not resume or change the parked realism-expansion physics (its open gates G49 and G50) and does not depend on folding its parked presets; the design records how the two coexist. The realism-expansion spec sketched a composition/decay model as its Phase C (its Requirements 27–34); that work was never built (realism is parked at task 5.41, before its Phase C). This spec supersedes and completes that sketch as a UI-coupled, opt-in feature, reusing its Random_Stream design (`wasm-kernel/src/physics/rng.rs`, already built at realism task 1.6).

The work is one spec in five phases, in this order, each ending with a checkpoint that stops for the maintainer:

1. **Phase A — Composition foundation.** The Atom_Composition model (Z, N, e), the Subatomic_Layer flag, derived identity and chemistry, the unsupported-element fallback, the Snapshot and Inspector composition display, and zero change to existing presets.
2. **Phase B — Decay and particles.** The Decay_Engine, the Decay_Clock, the Particle_System and its transport and interaction cross sections, the radiation-to-MD coupling, the tritium and decay-chain scenes, the Geiger audio channel, and the radioactive-source tool.
3. **Phase C — Photons and excitation.** Electronic energy levels, absorption and spontaneous emission, emission colours, the spectrum readout, flame and thermal excitation, the photon-source (lamp/laser) tool, and the flame scenes.
4. **Phase D — Electrons and X-rays.** Free-electron and positron transport, ionisation by charged particles, the photoelectric effect, Compton scattering, characteristic Kα/Kβ and bremsstrahlung X-rays, the electron-gun and X-ray-tube scenes, and the spectrometer.
5. **Phase E — Deferred roadmap only.** Record the later phases (nucleon/quark structure, fission/fusion, the exploding erase, pair production, tunnelling, spin and Stern–Gerlach, Pauli shell filling, the double slit) without building them.

Out of scope for this spec: a full relativistic or quantum-field treatment; building any Phase E item; and GPU acceleration (recorded as future work by the previous specs). Every data table committed by this spec stays small and sourced.

## Glossary

- **QAS**: The Quantum Atomic Sandbox application in this repository.
- **Physics_Kernel**: The Rust crate in `wasm-kernel/`, the single source of truth for forces, integration, bonds, charges, and the new composition, decay, particle, excitation, and X-ray processes.
- **CLI_Harness**: The native `qas_sim` binary built from `wasm-kernel/src/bin/qas_sim.rs` and `wasm-kernel/src/bin/qas_sim/`.
- **Wasm_Build**: The `wasm-pack` build of the Physics_Kernel copied to `src/vendor/wasm-kernel/` by `scripts/build-wasm.js`.
- **Sim_Worker**: The Web Worker (`src/sim/simWorker.js`, `src/sim/simCore*.js`) that steps the Wasm_Build on its own loop, independent of rendering.
- **Command_Channel**: The Sim_Worker command protocol (`src/sim/simProtocol*.js`, `src/sim/simCore*Cmds.js`) through which the Sandbox_UI sends frame-stamped Commands.
- **Snapshot**: One read-only simulation frame the Sim_Worker publishes through the triple buffer (`src/sim/simProtocol*.js`), carrying atom ids, positions, velocities, bonds, Observables, and the fields this feature adds.
- **Observables**: The per-frame scalar block in a Snapshot (`st.obs`, `OBS_*` in `wasm-kernel/src/physics/types.rs`).
- **Scene_Catalog**: The Rust scene definitions in `wasm-kernel/src/scenes.rs` and `wasm-kernel/src/layout.rs`.
- **Experiment_Catalog**: The display metadata in `src/data/experimentCatalog*.js`.
- **Sandbox_UI**: The sandbox page in `src/pages/sandbox/` and its controls, components, and renderer modules.
- **Inspector**: The Sandbox_UI panel showing properties of the selected atom or molecule (`src/sim/inspectorAtom.js`, `src/sim/inspectorMolecule.js`, `src/sim/inspectorPanel.js`).
- **Lab_Gallery**: The full-canvas visual experiment picker (`src/sim/labGallery.js`, canvas-first-ui Requirement 14).
- **Developer_Drawer**: The advanced panel of developer-oriented controls (canvas-first-ui Requirement 15).
- **Interaction_Context**: One of the labelled, tinted Toolbar groups that hold the Tools (canvas-first-ui Requirement 38): Explore, Push/pull, and Build; this feature adds Radiation.
- **Tool**: A selectable pointer-interaction mode of the Sandbox_UI; exactly one Tool is active at a time.
- **Tool_Chip** / **Mode_Chip**: The Toolbar_Handle chip showing the active Tool while the Toolbar is hidden, and the on-canvas chip naming an active editing mode (canvas-first-ui Requirements 37, 38).
- **Mixer_Channel**: One Audio_Mixer channel for a single sound source, with its own level fader, mute, and meter (canvas-first-ui Requirement 33; `src/utils/audioChannels.js`).
- **Element_Note**: The note assigned to an element from its periodic-table position (canvas-first-ui Requirement 33).
- **Golden_Test**: The Rust test comparing CLI_Harness output under preset `legacy-40a8639` with the recorded files in `wasm-kernel/tests/golden/`.
- **Start_Hash_Test**: The Rust test `wasm-kernel/tests/start_hashes.rs` that replays every recorded scene × preset cell and compares the final state hash and standard output against `wasm-kernel/tests/golden/start/manifest.json` (realism-expansion task 1.4).
- **Start_Hash_Manifest**: The file `wasm-kernel/tests/golden/start/manifest.json` written by `scripts/golden/capture-start.js`, holding per cell the final state hash and the SHA-256 of standard output, with an `allowed_changes` list.
- **Parity_Gates**: The validation gates comparing the CLI_Harness, the Wasm_Build, and the Sim_Worker (`scripts/diag/parity-presets.js`, `scripts/parity/`, `scripts/validate.js --gates-only`).
- **Validation_Suite**: `scripts/validate.js` with its registry `scripts/validate/registry.js` and `scripts/validate/tests/`.
- **Gate_Test**: A Validation_Suite test whose failure makes the Validation_Suite exit non-zero (15 pass at the start of this feature).
- **Target_Test**: A Validation_Suite test that reports its metric and status without affecting the exit code.
- **KernelConfig_Preset**: A named `KernelConfig` in `PRESETS` (`wasm-kernel/src/physics/config.rs`).
- **Element_Table**: The per-element property table the Physics_Kernel looks up by element index (`EL_TABLE` and `EL_SYMS` in `wasm-kernel/src/scenes.rs` and `wasm-kernel/src/layout.rs`; `src/data/elements*.js`): the 16 elements H, C, N, O, F, Na, Mg, P, S, Cl, Ar, K, Ca, Fe, Br, I at the start of this feature, with mass, LJ `epsilon`/`sigma`, valence, isotopes, and charge parameters.
- **Subatomic_Layer**: The scene-level flag that enables this feature's processes for one scene. While off, the scene's trajectory, Golden_Test output, and start-of-feature state hash are unchanged. A scene opts in through its Scene_Catalog definition and through the KernelConfig_Preset selected for it.
- **Atom_Composition**: The per-atom triple (Z protons, N neutrons, e electrons) stored in the Physics_Kernel, from which element, isotope, mass, and net charge are derived.
- **Nuclide**: One (Z, N) pair with an explicit neutron count.
- **Nuclide_Table**: The committed, sourced table of Nuclides with atomic mass, half-life, decay modes, branching ratios, Q-values, and emitted-particle energies, generated from one JSON source (`reference/nuclides.subatomic.v1.json`).
- **Natural_Mode**: An Atom_Composition whose neutron count N is the element's most abundant stable isotope and whose electron count e gives the scene-assigned net charge; a Natural_Mode atom keeps the Element_Table standard mass, so existing scenes are byte-identical.
- **Composition_API**: The Physics_Kernel functions, CLI_Harness options, and Wasm_Build exports that change Z, N, or e of one atom by one unit, and the Irradiate action.
- **Composition_Event**: A record of one change to an Atom_Composition: frame, slot, old and new composition, cause, and energy change.
- **Unsupported_Element**: An element whose Z has no Element_Table force-field row; it is represented with the Unsupported_Fallback.
- **Unsupported_Fallback**: The defined behaviour of an Unsupported_Element: an inert Lennard-Jones-only interaction (noble flag set, no Morse bonds) with a marker so the UI and tests can label it.
- **Random_Stream**: A counter-based random sequence (`wasm-kernel/src/physics/rng.rs`) keyed by scene seed, a stream id, frame, substep, slot, and draw index; a pure function of its key, so streams never perturb each other or the legacy thermostat and plasma generators.
- **Decay_Engine**: The Physics_Kernel component that decides and applies radioactive decays (`wasm-kernel/src/physics/decay.rs`).
- **Decay_Event**: One radioactive decay: frame, substep, slot, parent Nuclide, daughter Nuclide, mode (α, β⁻, β⁺, EC, γ), Q-value, and emitted particles.
- **Decay_Log**: The fixed-capacity per-frame buffer of Decay_Events exposed to the CLI_Harness and the Wasm_Build.
- **Decay_Clock**: The decay time-scale factor s ≥ 1 that multiplies every decay constant λ, so half-lives far beyond simulated time can be shown; s = 1 means real half-lives.
- **Radiation_Particle**: A photon, free electron, positron, or alpha particle tracked by the Particle_System, kept separate from the atom structure-of-arrays.
- **Particle_System**: The Physics_Kernel component that stores Radiation_Particles in a preallocated, capped buffer and moves them ballistically (`wasm-kernel/src/physics/particles.rs`).
- **Particle_Interaction**: One modelled radiation interaction at a frame boundary: photoabsorption and the photoelectric effect, Compton scattering, ionisation by a charged particle, electron capture by an ion, or pair annihilation.
- **Impulse_Channel**: The existing kernel velocity-impulse path (`add_impulse` in `wasm-kernel/src/physics/bonds.rs`; the Impulse_Command of canvas-first-ui Requirement 12) that this feature reuses to transfer radiation momentum and energy to atoms.
- **Excitation_Engine**: The Physics_Kernel component that holds discrete electronic energy levels per element, applies absorption and spontaneous emission with lifetimes, and emits photons (`wasm-kernel/src/physics/excitation.rs`).
- **Spectral_Table**: The committed, sourced table of discrete electronic energy levels and strong emission lines per element, with hydrogen computed exactly from the Rydberg formula and other elements from strong NIST ASD lines (`reference/spectra.subatomic.v1.json`).
- **Spectrum_Readout**: The Sandbox_UI panel that accumulates and displays the emission spectrum of a scene as intensity against wavelength.
- **Xray_Engine**: The Physics_Kernel component that emits characteristic Kα/Kβ photons when an inner-shell vacancy is filled and a bremsstrahlung continuum from decelerating electrons (`wasm-kernel/src/physics/xray.rs`).
- **Xray_Table**: The committed, sourced table of characteristic Kα/Kβ line energies per element, from Moseley's law and tabulated X-ray data.
- **Radiation_Context**: The Radiation Interaction_Context in the Toolbar, holding the Photon_Source, Electron_Gun, Radioactive_Source, Geiger_Counter, and Spectrometer tools and the Irradiate action.
- **Photon_Source**: The Radiation_Context tool that emits photons of a chosen wavelength (a lamp or laser with a wavelength picker).
- **Electron_Gun**: The Radiation_Context tool that emits a beam of free electrons of a chosen kinetic energy.
- **Radioactive_Source**: The Radiation_Context tool that places or marks an atom as a chosen radioactive Nuclide.
- **Geiger_Counter**: The Radiation_Context tool that counts Radiation_Particles passing through a region and drives the Geiger_Channel.
- **Spectrometer**: The Radiation_Context tool that opens the Spectrum_Readout for the scene or a selected region.
- **Irradiate**: The Composition_API action on a selected atom that applies a chosen Particle_Interaction (for example ionise, excite, or capture) to that atom.
- **Geiger_Channel**: The Audio_Mixer Mixer_Channel added by this feature that plays one click per detected Radiation_Particle through the Geiger_Counter.
- **Particle_Palette**: The Sandbox_UI colour mapping that draws photons by wavelength across the visible band and by a distinct non-visible palette for ultraviolet, X-ray, and gamma, and draws electrons and alphas as distinct sprites with short trails.
- **Binding_Energy_Release**: The energy released by the deferred exploding erase, equal to the nuclear mass defect of the erased atom from the Nuclide_Table (Phase E, recorded only).
- **Reference_Table**: Any committed data table with per-value sources and uncertainties: the Nuclide_Table, the Spectral_Table, the Xray_Table, and the stopping-power / cross-section tables.
- **Illustrative_Marker**: The UI label and the design annotation that mark a modelled quantity as illustrative rather than exact.

## Requirements

### Requirement 1: Subatomic Layer Flag and Backward Compatibility

**User Story:** As a maintainer, I want every new behaviour gated by an opt-in per-scene flag, so that existing scenes, presets, and validated results cannot change by a single bit.

#### Acceptance Criteria

1. THE Physics_Kernel SHALL provide a Subatomic_Layer flag set per scene in the Scene_Catalog definition and in the KernelConfig_Preset selected for a scene.
2. WHILE the Subatomic_Layer flag is off for a scene, THE Physics_Kernel SHALL produce the same final state hash and standard output for that scene, preset, seed, and frame count as the Physics_Kernel produced at the start of this feature.
3. THE Golden_Test SHALL pass against the golden files recorded before this feature, with preset `legacy-40a8639`.
4. THE Start_Hash_Test SHALL pass for every scene × preset cell recorded in the Start_Hash_Manifest before this feature, except cells added to `allowed_changes` for a scene whose Subatomic_Layer flag is on.
5. WHILE the Subatomic_Layer flag is off, THE Physics_Kernel step loop SHALL call no Decay_Engine, Particle_System, Excitation_Engine, or Xray_Engine function.
6. THE Physics_Kernel SHALL accept every scene definition, Element_Table, and pair-table format accepted at the start of this feature.
7. WHEN a new scene with the Subatomic_Layer flag on is added, THE QAS repository SHALL record that scene's cells in the Start_Hash_Manifest as new cells rather than as changes to existing cells.

### Requirement 2: Atom Composition Model

**User Story:** As a student, I want each atom described by its protons, neutrons, and electrons, so that its element, isotope, mass, and charge follow from its real contents.

#### Acceptance Criteria

1. THE Physics_Kernel SHALL store an Atom_Composition (Z, N, e) for every atom slot in a preallocated buffer sized to the scene's Atom_Capacity.
2. THE Physics_Kernel SHALL derive the element index, the Element_Table row, the isotope, the mass, and the net integer charge of every atom from its Atom_Composition, with element = f(Z), net charge = Z − e, and mass from the Nuclide_Table atomic mass for an explicit N or from the Element_Table standard mass for Natural_Mode.
3. WHEN a scene defines no composition for an atom, THE Physics_Kernel SHALL assign Natural_Mode for that atom, keeping the atom's start-of-feature mass and charge.
4. WHEN an Atom_Composition changes, THE Physics_Kernel SHALL update the derived element, mass, charge, and force-field parameters of that atom before the next force evaluation without heap allocation.
5. THE Physics_Kernel SHALL represent an electron configuration or shell occupancy for an atom from its electron count e and element, so that the Inspector and the Excitation_Engine read a consistent occupancy.
6. THE CLI_Harness SHALL print Z, N, e, net charge, and the nuclide symbol per atom in a per-atom detail output.
7. FOR ALL Atom_Compositions the Physics_Kernel accepts, encoding the composition into the Snapshot layout and decoding the Snapshot SHALL yield the same Atom_Composition (round-trip property).

### Requirement 3: Composition-Driven Identity and Chemistry Mutation

**User Story:** As a student, I want changing an atom's protons, neutrons, or electrons to transmute, ionise, or capture, so that chemistry follows the new identity.

#### Acceptance Criteria

1. THE Composition_API SHALL provide six operations on one atom slot: add electron, remove electron, add proton, remove proton, add neutron, remove neutron.
2. WHEN a Composition_API operation changes Z, THE Physics_Kernel SHALL change the atom's element to f(Z) and re-evaluate the atom's bonds and force-field parameters by the new element from the next force evaluation.
3. WHEN a Composition_API operation changes e, THE Physics_Kernel SHALL change the atom's net integer charge by the opposite amount while keeping the existing partial-charge model for the atom.
4. WHEN a Composition_API operation changes the mass of an atom, THE Physics_Kernel SHALL keep the atom's momentum unchanged and record the resulting kinetic-energy change as external work in the Observables.
5. WHEN a Composition_API operation is applied, THE Physics_Kernel SHALL write one Composition_Event with the energy change from the Nuclide_Table masses, ionization energies, or electron affinities.
6. IF a Composition_API operation would produce Z < 1, N < 0, e < 0, or a (Z, N) pair absent from the Nuclide_Table, THEN THE Physics_Kernel SHALL leave the atom unchanged and return an error code naming the reason.
7. THE CLI_Harness SHALL accept timestamped Composition_API operations as a `--tickle <frame>:<slot>:<op>` option and apply each at the start of the stated frame.
8. FOR ALL atoms, applying an add operation followed by the matching remove operation SHALL restore the Atom_Composition and the external-work total within 1e-9 kJ/mol (round-trip property).

### Requirement 4: Unsupported Element Fallback

**User Story:** As a developer, I want any proton count to be representable, so that transmutation never produces an atom the kernel cannot handle.

#### Acceptance Criteria

1. WHERE an atom's Z has no Element_Table force-field row, THE Physics_Kernel SHALL treat the atom as an Unsupported_Element with the Unsupported_Fallback: an inert Lennard-Jones-only interaction with the noble flag set and no Morse bonds.
2. THE Physics_Kernel SHALL set a per-atom Unsupported_Element marker that the Snapshot carries, so the Inspector and tests can label the atom.
3. FOR ALL Z from 1 to the largest Z the Nuclide_Table covers, THE Physics_Kernel SHALL represent an atom of that Z either with an Element_Table row or with the Unsupported_Fallback, and SHALL never panic or produce a non-finite position, velocity, or force for such an atom.
4. WHEN an Unsupported_Element later becomes a supported element through a further Composition_API operation, THE Physics_Kernel SHALL restore the Element_Table force-field parameters for that atom.

### Requirement 5: Composition in Snapshots, Inspector, and Parity

**User Story:** As a student, I want to see an atom's protons, neutrons, electrons, nuclide, and stability in the Inspector, so that I can read what the atom is.

#### Acceptance Criteria

1. THE Snapshot SHALL carry Z, N, e, the net integer charge, and the Unsupported_Element marker for every atom.
2. THE Snapshot layout version SHALL increase, and THE Sim_Worker SHALL still decode a previous-version Snapshot that carries no composition fields.
3. WHEN a user selects an atom, THE Inspector SHALL show the atom's protons, neutrons, electrons, nuclide symbol (for example ¹⁴C), and stability (stable, or the decay mode and half-life for a radioactive Nuclide).
4. WHEN a user presses an add or remove button for an electron, proton, or neutron in the Inspector, THE Sandbox_UI SHALL send one Composition_API Command for the selected atom to the Sim_Worker and SHALL change no atom property on the main thread.
5. THE Sandbox_UI SHALL read every displayed composition, nuclide, and stability value from Sim_Worker Snapshots and call no Physics_Kernel function on the main thread.
6. FOR ALL scenes, seeds, presets, and frame counts, the Z, N, e, and net charge fields of the final Snapshot from the Wasm_Build SHALL be bitwise equal to those from the CLI_Harness for the same inputs.

### Requirement 6: Determinism and Counter-Based Random Streams

**User Story:** As a physics developer, I want every stochastic process seeded and reproducible, so that a test result never depends on the run and the browser matches the CLI.

#### Acceptance Criteria

1. THE Physics_Kernel SHALL draw every random number for decay, radiation emission, radiation interaction, and thermal excitation from a Random_Stream keyed by scene seed, stream id, frame, substep, slot, and draw index.
2. THE Physics_Kernel SHALL make every decay, emission, and interaction decision at a frame boundary rather than per atom pair per step.
3. FOR ALL scenes, seeds, and frame counts, running the CLI_Harness twice with the same inputs SHALL produce byte-identical output, including the Decay_Log, Composition_Events, and the Radiation_Particle buffer (determinism).
4. FOR ALL scenes, the legacy thermostat and plasma-break random sequences SHALL be identical whether or not the Subatomic_Layer flag is on (stream independence).
5. FOR ALL scenes, seeds, presets, and frame counts, the final state hash, the Decay_Log, the Composition_Events, and the Radiation_Particle buffer from the Wasm_Build SHALL be bitwise equal to those from the CLI_Harness (model-based parity property).
6. THE Physics_Kernel SHALL compute every transcendental function used by a stochastic decision with the same `libm` implementation in the CLI_Harness and the Wasm_Build.

### Requirement 7: Committed Reference Tables and Sources

**User Story:** As a physics developer, I want every nuclide, spectral line, and X-ray energy backed by a cited source, so that pass and fail mean agreement with measured data.

#### Acceptance Criteria

1. THE Nuclide_Table SHALL record for every Nuclide the atomic mass, half-life, decay modes, branching ratios, Q-values, emitted-particle energies, and a source citation (for example NUBASE2020, AME2020, or NNDC/ENSDF) with a DOI or URL, and the uncertainty of each half-life, mass, and Q-value.
2. THE Spectral_Table SHALL record for every energy level and emission line the element, the level energies or wavelength, and a source citation (NIST ASD for tabulated lines, or the Rydberg formula for hydrogen) with a DOI or URL.
3. THE Xray_Table SHALL record for every characteristic Kα and Kβ line the element, the energy, and a source citation (Moseley's law or a tabulated X-ray data booklet) with a DOI or URL.
4. THE QAS repository SHALL generate the Physics_Kernel copy of every Reference_Table from one JSON source per table, with a check that fails when the generated Rust include file differs from the JSON source.
5. IF a Reference_Table entry lacks a source or a required uncertainty, THEN THE QAS test suite SHALL fail with the entry id.
6. FOR ALL Nuclide_Table entries with a decay mode, the daughter Nuclide SHALL appear in the Nuclide_Table and the decay SHALL conserve proton-plus-neutron count and charge when emitted particles are included (invariant).
7. THE QAS repository SHALL keep every Reference_Table small, committing only the Nuclides, lines, and energies used by a scene, a tool, or a validation target plus their decay daughters.

### Requirement 8: Nuclear Decay Modes and Deterministic Sampling

**User Story:** As a student, I want unstable nuclei to decay with the correct half-lives and products, so that radioactivity is part of the simulation.

#### Acceptance Criteria

1. WHILE an atom holds a Nuclide with a finite half-life and the Subatomic_Layer flag is on, THE Decay_Engine SHALL decide once per frame boundary whether the atom decays, with probability 1 − exp(−λ·s·Δt_frame), where λ = ln 2 / t½, s is the Decay_Clock factor, and Δt_frame is the frame length.
2. THE Decay_Engine SHALL support the modes α, β⁻, β⁺, electron capture (EC), and isomeric γ transition.
3. WHEN a decay occurs, THE Decay_Engine SHALL select the mode by the Nuclide_Table branching ratios, change the Atom_Composition to the daughter Nuclide, create the mode's emitted Radiation_Particles, and write one Decay_Event to the Decay_Log.
4. WHEN an α decay occurs, THE Decay_Engine SHALL emit a helium-4 nucleus Radiation_Particle that becomes a helium atom as it picks up electrons through the electron-capture Particle_Interaction.
5. WHEN a β⁻ decay occurs, THE Decay_Engine SHALL emit an electron Radiation_Particle and record an antineutrino as escaped energy.
6. WHEN a β⁺ decay occurs, THE Decay_Engine SHALL emit a positron Radiation_Particle that annihilates into two 511 keV photon Radiation_Particles on stopping.
7. WHEN an isomeric γ transition occurs, THE Decay_Engine SHALL emit a photon Radiation_Particle of the transition energy.
8. IF the Decay_Log reaches its capacity within one frame, THEN THE Decay_Engine SHALL continue decaying atoms, count the unlogged Decay_Events, and report the count in an Observables overflow counter.
9. THE CLI_Harness SHALL accept a `--decay-scale <s>` option and print every Decay_Event in an events output.

### Requirement 9: Decay Clock Time Scale

**User Story:** As an educator, I want a separate decay time-scale, so that half-lives from seconds to billions of years can be shown in a few seconds of simulation.

#### Acceptance Criteria

1. THE Physics_Kernel SHALL hold a Decay_Clock factor s ≥ 1 per scene or run that multiplies every decay constant λ, independent of the molecular-dynamics time step.
2. WHERE the Decay_Clock factor is 1, THE Decay_Engine SHALL use real half-lives.
3. THE Decay_Clock factor SHALL change only the decay rate and SHALL NOT change the molecular-dynamics trajectory of a scene with no decaying atom.
4. WHERE the Decay_Clock factor differs from 1, THE Sandbox_UI and THE CLI_Harness SHALL show the Decay_Clock factor next to every displayed half-life and decay count.
5. FOR ALL scenes with at least 1000 atoms of one radioactive Nuclide, the fitted half-life divided by the Decay_Clock factor SHALL lie within the 3σ binomial band of the Nuclide_Table half-life over a run of many frames (decay-statistics property).

### Requirement 10: Decay Conservation

**User Story:** As a physics developer, I want each decay to conserve the physical bookkeeping, so that the simulation stays trustworthy.

#### Acceptance Criteria

1. FOR ALL Decay_Events, the proton-plus-neutron count of the daughter plus any emitted nucleons SHALL equal that of the parent (baryon-number invariant).
2. FOR ALL Decay_Events, the total charge of the daughter plus the emitted Radiation_Particles SHALL equal the charge of the parent (charge invariant).
3. FOR ALL Decay_Events, the momentum of the daughter atom plus the emitted Radiation_Particles SHALL equal the momentum of the parent atom within 1e-9 relative (momentum invariant).
4. FOR ALL Decay_Events, the total energy including the Q-value, the emitted-particle kinetic energy, and the recoil SHALL be accounted within 1e-6 relative in the Observables energy bookkeeping (energy invariant).
5. WHEN a β⁻ or β⁺ decay occurs, THE Decay_Engine SHALL assign the electron or positron a kinetic energy from the Nuclide_Table spectrum shape and the remainder of the Q-value to the neutrino.

### Requirement 11: Radiation Particle System and Transport

**User Story:** As a developer, I want a lightweight particle system for photons, electrons, positrons, and alphas, so that radiation moves through the scene without slowing the atoms.

#### Acceptance Criteria

1. THE Particle_System SHALL store Radiation_Particles in a preallocated buffer with a stated capacity, separate from the atom structure-of-arrays, each carrying a kind, position, direction, and kinetic energy.
2. WHILE the Subatomic_Layer flag is on, THE Particle_System SHALL move each Radiation_Particle ballistically in a straight line each frame, wrapping through the periodic box.
3. IF the Radiation_Particle buffer reaches its capacity, THEN THE Particle_System SHALL drop further new particles and count the dropped particles in an Observables overflow counter, without heap allocation.
4. WHEN a Radiation_Particle exceeds a stated maximum path length or leaves the domain through a non-periodic face, THE Particle_System SHALL remove the particle and record its energy as escaped energy.
5. WHERE charged-particle field coupling is enabled for a scene, THE Particle_System SHALL deflect charged Radiation_Particles by the stated field model; WHERE it is not enabled, THE Particle_System SHALL move charged Radiation_Particles ballistically (the version-1 default, stated in the design).
6. THE Particle_System step SHALL allocate no heap memory after scene load.

### Requirement 12: Radiation Interaction Cross Sections

**User Story:** As an educator, I want illustrative but correct radiation interactions, so that absorption, scattering, ionisation, capture, and annihilation behave as in the textbook.

#### Acceptance Criteria

1. THE Particle_System SHALL evaluate every Particle_Interaction at a frame boundary using illustrative cross sections stated in the design, not per atom pair per step.
2. WHEN a photon reaches an atom whose binding energy is below the photon energy, THE Particle_System SHALL apply photoabsorption and the photoelectric effect: the atom absorbs the photon and emits an electron Radiation_Particle with kinetic energy equal to the photon energy minus the binding energy.
3. IF a photon energy is below an atom's binding-energy threshold, THEN THE Particle_System SHALL not apply the photoelectric effect to that atom (threshold behaviour).
4. WHEN a photon Compton-scatters from an electron, THE Particle_System SHALL shift the photon wavelength by Δλ = (h/m_e c)(1 − cos θ) for the sampled scattering angle θ and give the recoil to the electron.
5. WHEN a charged Radiation_Particle passes an atom within a stated distance, THE Particle_System SHALL deposit energy and ionise the atom through the Composition_API path when the deposited energy exceeds the atom's current ionization energy.
6. WHEN a slow electron reaches an ion that can bind it, THE Particle_System SHALL apply electron capture, adding one electron to the ion through the Composition_API path.
7. WHEN a positron stops near an electron, THE Particle_System SHALL annihilate the pair and emit two 511 keV photon Radiation_Particles with opposite momenta.

### Requirement 13: Coupling Radiation to Molecular Dynamics

**User Story:** As a physics developer, I want radiation to hand its energy and momentum to the atoms deterministically, so that radiation effects and energy bookkeeping stay closed.

#### Acceptance Criteria

1. WHEN a Particle_Interaction transfers momentum or energy to an atom, THE Physics_Kernel SHALL apply it through the existing Impulse_Channel at the frame boundary.
2. FOR ALL Particle_Interactions, the momentum given to atoms plus the momentum carried away by remaining Radiation_Particles SHALL equal the momentum before the interaction within 1e-9 relative (momentum invariant).
3. FOR ALL frames with the Subatomic_Layer flag on and no thermostat acting, the Observables energy bookkeeping sum of atom kinetic, potential, particle, rest-mass, ionization, and escaped energy SHALL be constant within 1e-6 relative (energy-closure invariant).
4. WHEN energy deposited at an atom remains after ionisation, THE Physics_Kernel SHALL add the remainder to the atom's kinetic energy up to a stated per-atom cap per frame and carry any excess with the Radiation_Particle.
5. FOR ALL frames, no atom SHALL have a non-finite position, velocity, or force after a Particle_Interaction (finiteness invariant).

### Requirement 14: Electronic Excitation and Emission Spectra

**User Story:** As a student, I want atoms to absorb and emit light at their characteristic colours, so that I can see emission spectra.

#### Acceptance Criteria

1. THE Excitation_Engine SHALL hold discrete electronic energy levels per element from the Spectral_Table, with hydrogen levels computed exactly from the Rydberg formula and other elements from their committed strong lines.
2. WHEN a photon of energy matching a level gap within a stated tolerance reaches an atom, THE Excitation_Engine SHALL absorb the photon and raise the atom to the excited level.
3. WHILE an atom is in an excited level, THE Excitation_Engine SHALL return the atom to a lower level after a sampled lifetime and emit a photon Radiation_Particle of the transition energy.
4. WHEN the Excitation_Engine emits a photon in the visible band, THE Particle_Palette SHALL colour the photon by its wavelength.
5. THE Spectrum_Readout SHALL accumulate emitted-photon wavelengths for a scene or a selected region and display intensity against wavelength.
6. FOR ALL hydrogen transitions to the n = 2 level, the emitted wavelength SHALL match the Balmer series from the Rydberg formula within the stated tolerance (Balmer-line property).
7. THE Excitation_Engine SHALL conserve energy between an absorbed or emitted photon and the atom's level change within 1e-6 relative (energy invariant).

### Requirement 15: Flame and Thermal Excitation

**User Story:** As an educator, I want hot atoms to glow their flame colours, so that flame tests and the knallgas flash show the right light.

#### Acceptance Criteria

1. WHILE a scene is hot, THE Excitation_Engine SHALL excite atoms by collision with a probability that increases with temperature, drawn from a Random_Stream at the frame boundary.
2. WHEN a collisionally excited atom relaxes, THE Excitation_Engine SHALL emit a photon on the element's strong lines, so that sodium emits near 589 nm.
3. THE Scene_Catalog SHALL include a flame-test scene that shows the characteristic emission colour of at least sodium.
4. WHERE the knallgas scene has the Subatomic_Layer flag on, THE Excitation_Engine SHALL emit the water and hydrogen flame emission without changing the knallgas scene's molecular-dynamics trajectory.
5. THE collisional-excitation rate SHALL be an Illustrative_Marker quantity labelled in the UI and the design.

### Requirement 16: Characteristic and Bremsstrahlung X-Rays

**User Story:** As a student, I want X-rays from an electron beam onto a target, so that I can see characteristic lines and a continuum.

#### Acceptance Criteria

1. WHEN an inner-shell vacancy in an atom is filled, THE Xray_Engine SHALL emit a characteristic Kα or Kβ photon Radiation_Particle of the Xray_Table energy for that element.
2. THE Xray_Table SHALL give the Kα energy of each covered element by Moseley's law E ≈ 10.2 eV·(Z − 1)² or a tabulated value, cited in the design.
3. WHEN a free electron Radiation_Particle decelerates near an atom, THE Xray_Engine SHALL emit a bremsstrahlung photon Radiation_Particle with an energy sampled from a continuum up to the electron's kinetic energy.
4. THE Scene_Catalog SHALL include an X-ray-tube scene of an electron beam onto a target element.
5. WHEN the Spectrometer displays the X-ray-tube scene, THE Spectrum_Readout SHALL show both the bremsstrahlung continuum and the characteristic lines.
6. FOR ALL covered elements, the Kα energy SHALL rise monotonically with Z and match the Moseley trend within the stated tolerance (Moseley-trend property).

### Requirement 17: Radiation Interaction Context and Instruments

**User Story:** As a user, I want radiation tools in the toolbar, so that I can shine light, fire electrons, place sources, count clicks, and read spectra.

#### Acceptance Criteria

1. THE Toolbar SHALL add a Radiation Interaction_Context alongside Explore, Push/pull, and Build, holding the Photon_Source, Electron_Gun, Radioactive_Source, Geiger_Counter, and Spectrometer tools.
2. THE Photon_Source SHALL emit photons of a wavelength chosen with a wavelength picker, as frame-stamped Commands to the Sim_Worker.
3. THE Electron_Gun SHALL emit a beam of free electrons of a chosen kinetic energy, as frame-stamped Commands to the Sim_Worker.
4. THE Radioactive_Source SHALL place or mark an atom as a chosen radioactive Nuclide through the Composition_API.
5. THE Geiger_Counter SHALL count Radiation_Particles passing through a region and display the count rate.
6. THE Spectrometer SHALL open the Spectrum_Readout for the scene or a selected region.
7. WHEN a user applies the Irradiate action to a selected atom, THE Sandbox_UI SHALL send one Composition_API or Particle_Interaction Command for that atom to the Sim_Worker.
8. THE Radiation_Context tools SHALL follow the canvas-first-ui interaction rules: two-finger Camera gestures work while a Radiation tool is active, the Tool_Chip shows the active Radiation tool while the Toolbar is hidden, and a Mode_Chip names an active emitting mode.

### Requirement 18: Particle Rendering

**User Story:** As a user, I want to see the radiation, so that I can tell photons, electrons, and alphas apart and follow their paths.

#### Acceptance Criteria

1. THE Sandbox_UI SHALL draw every Radiation_Particle from the Snapshot, colouring a visible-band photon by its wavelength through the Particle_Palette.
2. THE Particle_Palette SHALL draw an ultraviolet, X-ray, or gamma photon in a distinct non-visible palette, labelled, since those photons have no visible colour.
3. THE Sandbox_UI SHALL draw electrons and alpha particles as distinct sprites, each with a short motion trail.
4. THE Sandbox_UI SHALL read every Radiation_Particle position and kind from Sim_Worker Snapshots and call no Physics_Kernel function on the main thread.
5. WHILE the Subatomic_Layer flag is off for a scene, THE Sandbox_UI SHALL draw no Radiation_Particles for that scene.

### Requirement 19: Radiation Audio

**User Story:** As a user, I want to hear the radiation, so that the Geiger counter clicks and emission lines sound as tones.

#### Acceptance Criteria

1. THE Audio_Mixer SHALL add a Geiger_Channel Mixer_Channel with its own level fader, mute, and activity meter.
2. WHILE the Geiger_Counter is active and audio is enabled, THE Audio_Engine SHALL play one click on the Geiger_Channel per Radiation_Particle the Geiger_Counter detects.
3. WHEN the Excitation_Engine emits a visible emission line, THE Audio_Engine SHALL play a tone whose pitch follows the element's Element_Note scale or the line's wavelength.
4. THE radiation audio SHALL read Snapshots only and send no Command, and SHALL stay off until the user enables audio (the canvas-first-ui Soft_Start rule).
5. THE Geiger_Channel and the emission-line tones SHALL respect the Audio_Mixer master fader, the Calm_Preset caps, and the voice budget, so that a high count rate does not produce a cacophony.

### Requirement 20: New Scenes, Golden Baselines, and Parity Extension

**User Story:** As a maintainer, I want every new scene proven and guarded, so that the browser shows what the tests validate and existing presets stay frozen.

#### Acceptance Criteria

1. WHEN a scene is added, THE QAS repository SHALL add a Scene_Catalog scene, an Experiment_Catalog entry with the same id in a Subatomic_Layer catalog split file, and a Lab_Gallery card.
2. THE Scene_Catalog SHALL include a tritium-decay scene (T → ³He + e⁻ + ν̄) and a decay-chain scene over the Phase B work.
3. WHEN a scene with the Subatomic_Layer flag on is added, THE QAS repository SHALL record new golden baselines for that scene only and SHALL leave every existing scene's golden output and start-of-feature hash unchanged.
4. WHEN a scene is added, THE Validation_Suite SHALL include the scene in the Parity_Gates comparing the CLI_Harness, the Wasm_Build, and the Sim_Worker.
5. THE `scripts/diag/parity-presets.js` script SHALL accept every KernelConfig_Preset this feature adds and report parity per scene.
6. THE Validation_Suite SHALL keep the 15 Gate_Tests passing (`scripts/validate.js --gates-only`, 15/15) for every phase of this feature.

### Requirement 21: Performance Budgets

**User Story:** As the maintainer, I want the new layer to cost nothing when off and to keep the sandbox fast when on, so that iteration speed is not lost.

#### Acceptance Criteria

1. WHILE the Subatomic_Layer flag is off, THE Physics_Kernel step loop SHALL add no measurable per-frame cost and SHALL allocate no new buffers beyond the composition metadata derived from the element index.
2. WHILE the Subatomic_Layer flag is on for the `knallgas_3d` reference scene on the Reference_Device, THE Canvas_Renderer SHALL sustain at least 57 render frames per second (canvas-first-ui Requirement 18.2 with its 5% tolerance).
3. WHILE the Subatomic_Layer flag is on for the `water_liquid` reference scene on the Reference_Device, THE Canvas_Renderer SHALL sustain at least 28.5 render frames per second (canvas-first-ui Requirement 18.3 with its 5% tolerance).
4. WHEN the Subatomic_Layer flag is on, THE Physics_Kernel SHALL keep the `water_cluster` CLI mean frame time at most 1.05 times its start-of-feature value and the `knallgas_3d` CLI mean frame time with spark at most 1.05 times its start-of-feature value (performance Target_Tests).
5. THE Physics_Kernel SHALL process decay, radiation, and excitation as event-driven work at frame boundaries, with capped Radiation_Particle and Decay_Log counts, no per-pair work for rare events, and reuse of the existing neighbour structures.
6. THE Physics_Kernel step loop SHALL allocate no heap memory after scene load when the Subatomic_Layer flag is on.

### Requirement 22: Validation Targets and Conservation Properties

**User Story:** As a physics developer, I want each illustrative physics checked against measured constants, so that the teaching value is honest.

#### Acceptance Criteria

1. THE Validation_Suite SHALL include a Target_Test that fits a half-life from a decay scene and compares it with the Nuclide_Table value within a stated tolerance.
2. THE Validation_Suite SHALL include a Target_Test that compares the Kα energies against the Moseley trend across the covered elements.
3. THE Validation_Suite SHALL include a Target_Test that compares hydrogen Balmer emission wavelengths with the Rydberg formula.
4. THE Validation_Suite SHALL include a Target_Test for photoelectric threshold behaviour: no electron emission below the binding-energy threshold and emission above it.
5. THE Validation_Suite SHALL include a Target_Test for the Compton wavelength shift against Δλ = (h/m_e c)(1 − cos θ).
6. THE Validation_Suite SHALL include a Target_Test that confirms β⁺ annihilation produces two 511 keV photons with opposite momenta.
7. THE QAS test suite SHALL include property tests for baryon-number conservation (Z + N bookkeeping), charge conservation, per-event energy and momentum bookkeeping, decay statistics matching the half-life within tolerance over many samples, and CLI/Wasm/Worker determinism.

### Requirement 23: Illustrative Honesty

**User Story:** As a learner, I want to know what is exact and what is a simplification, so that I trust the sandbox as a teaching tool.

#### Acceptance Criteria

1. THE Sandbox_UI SHALL mark every illustrative quantity with an Illustrative_Marker, as the orbital clouds are marked.
2. THE design document SHALL list, per modelled process, which quantity is exact (for example hydrogen Rydberg lines, 511 keV annihilation photons, the Compton shift formula) and which is illustrative (for example cross-section magnitudes, collisional-excitation rates, bremsstrahlung shape).
3. WHERE a scene uses the Decay_Clock factor above 1, THE Sandbox_UI SHALL state that the decay time is accelerated by that factor.
4. THE Inspector SHALL label an Unsupported_Element atom so the user knows it carries only the Unsupported_Fallback interaction.

### Requirement 24: Deferred Roadmap

**User Story:** As the maintainer, I want the later physics recorded with reasons and an order, so that the next spec can pick them up without re-deciding.

#### Acceptance Criteria

1. THE design document SHALL record, without building, a roadmap for nucleon and quark structure inside the nucleus, fission and fusion, the exploding erase that releases Binding_Energy_Release to neighbours, pair production, tunnelling, spin and Stern–Gerlach, Pauli shell-filling visualisation, and the double slit.
2. THE design document SHALL note for tunnelling whether the realism-expansion spec already covers it and how this roadmap relates to that work.
3. THE design document SHALL order the deferred items and give a reason for the order.
4. THE deferred items SHALL have no implementation task in this spec's task list.

### Requirement 25: Conventions and Documentation

**User Story:** As a maintainer, I want the work to follow the project rules and keep the docs current, so that the next session starts from accurate information.

#### Acceptance Criteria

1. THE JavaScript and CSS files added or changed by this feature SHALL pass the check-only scopes `node scripts/spec.js code lines`, `node scripts/spec.js tests`, and `node scripts/spec.js imports`, including the 150-line code-file limit and the `#` import-alias rule, with worker-scope files using relative imports.
2. THE Rust kernel files added or changed SHALL stay modular in the style of `wasm-kernel/src/physics/` and keep the `physics::mod` re-export layout.
3. THE component behaviour added by this feature SHALL be covered by tests that run through `node scripts/test.js node` and `node scripts/test.js browser`, and the kernel through `cargo test --release --features cli`.
4. THE work SHALL neither start nor stop the development server on `http://localhost:6342`.
5. WHEN a modelled process (composition, decay, particles, excitation, X-rays) is added, THE QAS repository SHALL document its equations, parameters, sources, and the exact-versus-illustrative split in a file under `docs/`.
