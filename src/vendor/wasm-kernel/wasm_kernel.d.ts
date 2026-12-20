/* tslint:disable */
/* eslint-disable */

export function get_active_slots(): Uint32Array;

/**
 * Formal_Charge (design D9) per active slot in slot order, as f64.
 * Every value is NaN while `formal_dirty` is set: an atom edit since
 * the last `qeq::assign_formal`, recomputed at the next Charge_Model
 * solve. Read-only; feeds the snapshot and the Inspector (Req 9.3).
 */
export function get_atom_formal(): Float64Array;

export function get_atom_kinematics(): Float64Array;

/**
 * Returns [mass, charge, el_idx] per active slot in slot order.
 */
export function get_atom_props(): Float64Array;

export function get_bond_events(): Int32Array;

export function get_bonds(): Float64Array;

/**
 * `[slot, particle_id]` of every live atom the kernel made from a
 * Radiation_Particle, in slot order (subatomic task 3.21; the
 * `qas_sim --particles` BORN lines). The Sim_Worker gives such an atom
 * the page id `BORN_ID_BASE + particle_id` (`simCoreState.js`).
 */
export function get_born_atoms(): Float64Array;

/**
 * Atom_Composition per active slot in slot order (the order of
 * `get_atom_props`), `composition::SNAP_COMP_STRIDE` (5) f64 each:
 * `[z, n, ne, net, flags]` (subatomic task 1.11, Req 2.7, 5.1). `n` is
 * resolved (a Natural_Mode atom's nuclide N), `net` = Z − e, `flags` the
 * `composition::SNAP_*` bits: 1 unsupported, 2 Natural_Mode,
 * 4 radioactive, 8 isomer, 16 in neither tier of the Nuclide_Table,
 * 32 estimated mass or half-life. Read-only, with the layer on or off;
 * feeds the Snapshot v2 composition block.
 */
export function get_composition(): Float64Array;

export function get_n_atoms(): number;

/**
 * The last frame's Particle_Births (subatomic task 13.1, Req 44.3),
 * `tracks::BIRTH_STRIDE` (6) f64 each: `[id, kind, ke_kev, x, y, z]`,
 * one per Radiation_Particle spawned in the step or between it and the
 * frame before (a `wasm_spawn_particle` or `wasm_emit_nucleon` spawn),
 * in spawn order, with the kind codes of `get_particles`, the kinetic
 * energy at birth in keV and the birth point in box coordinates (pm); at
 * most 1024 a frame (more counted in `birth_overflow`). The Sim_Worker's
 * Radiation_Delivery and the `qas_sim --births` PB lines. Empty while
 * the layer is off.
 */
export function get_particle_births(): Float64Array;

/**
 * The live Radiation_Particles (subatomic task 3.5, Req 11.1, 34.1),
 * `particles::PARTICLE_STRIDE` (6) f64 each, in ascending id: `[id, kind,
 * x, y, z, ke_kev]` with kind 0 photon, 1 electron, 2 positron, 3 alpha,
 * 4 neutron, 5 proton, positions in pm and the kinetic energy in keV.
 * The Snapshot particle block and the `qas_sim --particles` P lines.
 * Empty while the layer is off.
 */
export function get_particles(): Float64Array;

/**
 * The last frame's Photolysis_Record (subatomic task 15.8, Req 56.1),
 * `tracks::PHOTOLYSIS_STRIDE` (5) f64 each: `[i, j, e_kj, source,
 * frame]`, one per pair `bonds::kick_pair` kicked between the frame
 * before and the end of the step (a photolysis ignition, a photon-mode
 * Spark, `wasm_inject_energy` mode 0), in kick order: the two kernel
 * slots (the kick is along i → j), the photon energy in kJ/mol, the
 * source (1 photolysis, 2 photon-mode ignition) and the frame count at
 * the kick (the firing frame); at most 1024 a frame (more counted). Kept
 * with the Subatomic_Layer on or off. The Sim_Worker's Radiation_Delivery
 * and the `qas_sim --photolysis` PH lines. Not in `state_hash`.
 */
export function get_photolysis_hits(): Float64Array;

/**
 * The last frame's Photon_Rays (task 3.27, Req 35.1),
 * `tracks::RAY_STRIDE` (8) f64 each: `[x0, y0, z0, x1, y1, z1, e_ev,
 * flags]`, the emission point, where the photon left the box, its
 * energy in eV and flags 1 escaped, 2 absorbed, 4 scattered, 8 one of an
 * annihilation's two photons; at most 256 a frame (more counted in
 * `ray_overflow`). The Snapshot ray block and the `--tracks` PR lines.
 */
export function get_photon_rays(): Float64Array;

export function get_positions(): Float64Array;

/**
 * The last frame's track vertices (subatomic task 3.27, Req 34.1),
 * `tracks::TRACK_STRIDE` (6) f64 each: `[id, x, y, z, ke_kev, flags]`,
 * per charged Radiation_Particle in walk order, box coordinates in pm,
 * flags 1 start, 2 end, 4 break (a periodic face: not joined to the
 * vertex before), 8 annihilation, 16 capture, plus the particle's kind
 * code times 256 (`tracks::TV_KIND_SHIFT`, task 3.28); at most 1024 a frame
 * (more counted in the ledger's `track_overflow`). The Snapshot track
 * block (through the Sim_Worker) and the `qas_sim --tracks` TV lines.
 * Empty while the layer is off.
 */
export function get_track_verts(): Float64Array;

/**
 * Pointer to the Observables `[f64; OBS_LEN]` in wasm memory:
 * `[frame, T_K, P_bar, KE, PE, E_tot, n_trans, n_bonds, overflow, qeq_fail,
 * frag_changes, ext_work]` (the browser snapshot carries all of them)
 * (energies in kJ/mol, P NaN when depth is 0). Updated by `step_frame`.
 */
export function obs_ptr(): number;

export function step_frame(): number;

/**
 * Number of Transition_Pairs (not f64s) written by the last frame.
 */
export function transitions_len(): number;

/**
 * Pointer to the Transition_Pair buffer `[i, j, bo]` (f64, stride 3) in
 * wasm memory. Read `transitions_len()` pairs after each `step_frame`.
 * The pointer changes after `wasm_init` / scene load (new State).
 */
export function transitions_ptr(): number;

export function wasm_add_atom(x: number, y: number, z: number, vx: number, vy: number, vz: number, mass: number, charge: number, el_idx: number, t_eff: number): number;

/**
 * Z_Placement (subatomic task 13.3, Req 41; design Component 23): add
 * one atom from its proton count `protons`, neutron count `neutrons`
 * (−1: Natural_Mode, the natural nuclide of Z) and net integer charge
 * `charge`, at the lowest free slot, with its element, force-field
 * columns, mass and Atom_Composition derived now, layer on or off
 * (`atom_add::place_z`). Returns the slot, or −code with nothing
 * changed: 14 a non-finite position, velocity or `t_eff` or a neutron
 * count below −1, 3 Z < 1, 4 Z above 118, 8 an N outside the listed
 * ground states of Z, 11 a listed Particle_Unbound_Nuclide, 6 a charge
 * above Z, 7 more than 255 electrons, 12 an Unbound_Anion, 13 no free
 * slot. `wasm_add_atom` is unchanged.
 */
export function wasm_add_atom_z(x: number, y: number, z: number, vx: number, vy: number, vz: number, protons: number, neutrons: number, charge: number, t_eff: number): number;

/**
 * Add a velocity impulse to a single atom by slot (pm/fs).
 */
export function wasm_add_impulse(slot: number, dvx: number, dvy: number): void;

/**
 * Atoms the kernel made from stopped protons and α particles since the
 * load (subatomic task 3.21, `particle_stop::settle`): a counter the
 * Sim_Worker reads after each step, and reads `get_born_atoms` only
 * when it changes.
 */
export function wasm_atoms_born(): number;

/**
 * Particle_Births of the last frame (task 13.1): the Sim_Worker reads
 * `get_particle_births` only when this is not 0.
 */
export function wasm_birth_len(): number;

/**
 * The last frame's Capture_Events (subatomic task 3.23, Req 31.5),
 * `capture::CX_STRIDE` (22) f64 each: `[frame, particle, kind, slot, z0,
 * n0, z1, n1, b_pm, e_rel_ev, sigma_b, p, s_kev, e_star_kev, n_gamma,
 * first_photon, e1_kev, e2_kev, e3_kev, recoil_kev, medium_kev, flags]`
 * (particle and first_photon per-run ids, −1 for none; for a proton,
 * kind 5, e_rel_ev is its centre-of-mass energy and sigma_b σ_pγ, task
 * 3.24; flags 1 capped, 2 unspawned, 4 breakup, 8 split, 16 scaled, 32
 * element row). The
 * `qas_sim --events` NC lines. Empty while the layer is off.
 */
export function wasm_capture_log(): Float64Array;

/**
 * The Capture_Table row of (Z, N) (task 3.22, Sears 1992): `[sigma_b,
 * channel, flags]` with channel 0 (n,γ), 1 (n,p), 2 (n,α), 3 fission and
 * flags 1 upper limit, 2 no uncertainty stated, 4 a mono-isotopic
 * element row; empty for a nuclide with no row. Reads the table only.
 */
export function wasm_capture_row(z: number, n: number): Float64Array;

/**
 * The capture counters since the load (task 3.23, the capture part of
 * the Observables, outside `st.obs`): `[xs_scale, captured, encounters,
 * other_channel, limit, breakups, capped, unspawned, log_overflow,
 * protons, below_barrier]` (`captured` counts both kinds, `protons` the
 * proton captures and `below_barrier` the proton encounters at or below
 * the Coulomb_Barrier, task 3.24), then the last Capture_Event
 * (`wasm_capture_log` layout; zeros before the first capture). The
 * `qas_sim` `[capture]` line.
 */
export function wasm_capture_stats(): Float64Array;

/**
 * Clear Trap `trap_id` (single or group). The atoms keep their position
 * and velocity. An out-of-range or inactive id does nothing.
 */
export function wasm_clear_trap(trap_id: number): void;

/**
 * The last frame's Composition_Events, `COMP_EVENT_STRIDE` (10) f64 each:
 * `[frame, slot, z0, n0, ne0, z1, n1, ne1, cause, dE_kj]` (N resolved,
 * cause 0 = user; an electron op's dE is ∓ its Ionization_Table energy,
 * task 3.17). Empty while the layer is off.
 */
export function wasm_comp_events(): Float64Array;

/**
 * The Coulomb_Barrier (keV) of a proton on the nucleus of charge `z` and
 * mass number `a` (task 3.24, Req 32.1): V_C = 1.44 MeV·fm·Z/R with
 * R = 1.2·(1 + A^⅓) fm, 10 553 keV for ¹²⁷I. A proton is captured only
 * above it. Reads nothing; the Inspector's barrier line.
 */
export function wasm_coulomb_barrier_kev(z: number, a: number): number;

/**
 * The last frame's Decay_Events (subatomic task 3.2, Req 8.3, 8.9),
 * `decay::DECAY_EVENT_STRIDE` (19) f64 each: `[frame, sub, slot, z0, n0,
 * z1, n1, parent, daughter, mode, q_kev, level_kev, flags, n_particles,
 * first_particle, nu_kev, recoil_kev, medium_kev, parent_particle]`
 * (task 3.21: a free neutron's decay has slot −1 and its particle id in
 * parent_particle, an atom's −1 there; parent and daughter
 * Full_Tier rows; mode 0 α, 1 β⁻, 2 β⁺, 3 EC, 4 γ, 5–8 1–4 n, 9–11 1–3 p,
 * 12 d, 13 t, 14 ³He, 15 p + α; flags `decay::DF_*`; the step's particles
 * have the consecutive ids from first_particle, −1 for none; task 3.6
 * added the neutrino, recoil and medium energies in keV), the `qas_sim
 * --events` DE lines. Empty while the layer is off or when nothing decayed.
 */
export function wasm_decay_log(): Float64Array;

/**
 * The shortest-lived Decaying_Nuclide present (subatomic task 13.5, Req
 * 42.6; `decay::shortest`): `[t_half_s, row, count, z, n, isomer]`, its
 * half-life in s, its Full_Tier row, the atoms that hold it and its (Z,
 * N, isomer); `[0, −1, 0]` when no atom holds one or the layer is off. A
 * radioactive Nuclide with no modelled mode (²⁸²Cn) does not count. The
 * page's Auto_Clock reads it through the worker `decayInfo`. Writes
 * nothing.
 */
export function wasm_decay_shortest(): Float64Array;

/**
 * Emit one Electron_Gun electron at (x, y, z) pm along the chosen beam
 * direction with kinetic energy `ke_kev` (task 7.3, Req 17.3). The
 * Particle_System normalises the direction and applies its existing
 * capacity, deposition, stopping and track rules. Returns the particle
 * id or the same negative refusal code as `wasm_spawn_particle`.
 */
export function wasm_emit_electron(x: number, y: number, z: number, dx: number, dy: number, dz: number, ke_kev: number): number;

/**
 * Emit a burst of `count` neutrons (kind 4) or protons (5) at (x, y, z)
 * pm (subatomic task 3.32, Req 33.1–33.3; the CLI `--beam`, the worker
 * and Commands_File `emitNucleon`, the Neutron_Source): along (dx, dy,
 * dz), or each in its own isotropic direction when it is zero, with
 * energies from `spectrum` (0 mono at `ke_kev`, 1 the thermal
 * Maxwellian at the bath temperature, 2 the illustrative Am-Be shape),
 * drawn by the kernel on the `Particle` stream (`physics::beam`). Each
 * is booked like a `wasm_spawn_particle` spawn and moves from the next
 * frame boundary on. Returns the number spawned (a full buffer drops the
 * rest and counts them), or −code: 1 a kind other than neutron or proton,
 * 2 non-finite position, 3 non-finite direction, 4 an unknown spectrum or
 * a mono energy not finite and > 0, 5 layer off.
 */
export function wasm_emit_nucleon(kind: number, x: number, y: number, z: number, dx: number, dy: number, dz: number, spectrum: number, ke_kev: number, count: number): number;

/**
 * Emit one Photon_Source photon at (x, y, z) pm with the chosen vacuum
 * wavelength in nm (task 5.6, Req 17.2). A zero direction is a lamp:
 * the kernel chooses a deterministic keyed isotropic direction. A
 * non-zero direction is a laser aim. Returns the particle id or the
 * same negative refusal code as `wasm_spawn_particle`.
 */
export function wasm_emit_photon(x: number, y: number, z: number, dx: number, dy: number, dz: number, wavelength_nm: number): number;

/**
 * Fire the loaded built-in scene's own ignition through
 * `SceneDef::fire_ignition`, the same call as the CLI `--spark`/
 * `--spark-at` (Spark, Photolysis, or ThermalPulse). Returns false
 * when the state was not loaded by `wasm_load_scene`.
 */
export function wasm_fire_ignition(): boolean;

/**
 * Whether Plane_Alignment is enabled.
 */
export function wasm_get_align(): boolean;

/**
 * The Bath_Read (subatomic-expansion Req 63.1; design Component 33):
 * the Bath_Target `State.bath_temp` in K, as the scene load, a `bath`
 * Command or a Thermal_Pulse left it. Borrows immutably and writes
 * nothing, so no state hash moves (Req 63.11).
 */
export function wasm_get_bath_temp(): number;

/**
 * Name of the active KernelConfig_Preset.
 */
export function wasm_get_config(): string;

/**
 * The Cross_Section_Scale.
 */
export function wasm_get_cross_section_scale(): number;

/**
 * The Decay_Clock factor.
 */
export function wasm_get_decay_scale(): number;

/**
 * The Range_Scale.
 */
export function wasm_get_range_scale(): number;

/**
 * Bond_Reporter thresholds of the active preset as `[report_off, report_on]`.
 */
export function wasm_get_report_thresholds(): Float64Array;

/**
 * Return scene metadata JSON string (bath_temp, gamma, domain, ignition, n_atoms).
 */
export function wasm_get_scene_meta(id: string): string;

/**
 * Whether the Subatomic_Layer is on.
 */
export function wasm_get_subatomic(): boolean;

/**
 * Reset the simulation state, including every Trap and External_Work
 * (a fresh `State`). The active KernelConfig_Preset is kept.
 */
export function wasm_init(): void;

/**
 * Targeted energy injection.
 * mode: 0=photon (bond-selective), 1=discharge (old spark), 2=collision (uniform kick)
 * el_a/el_b: element indices to target (255=any). energy_kj: kJ/mol per bond/atom.
 */
export function wasm_inject_energy(mode: number, el_a: number, el_b: number, energy_kj: number): void;

/**
 * The last frame's Interaction_Events (subatomic task 3.9, Req 12.5,
 * 12.6, 13.4, 13.5), `interact::IX_STRIDE` (15) f64 each: `[frame, type,
 * particle, kind, slot, z, q0, b_pm, deposit_kev, bind_kev, secondary,
 * secondary_kev, recoil_kev, medium_kev, flags]` with type 1 ionization,
 * 2 capture, 3 detachment (an Unbound_Anion's electron), 4 guard;
 * particle and secondary are per-run particle ids (−1 for none), kind a
 * particle kind code (−1 for a detachment), q0 the atom's charge before;
 * flags 1 capped (the excess to `medium`), 2 unspawned, 4 non-finite.
 * The `qas_sim --events` IX lines. Empty while the layer is off.
 */
export function wasm_interact_log(): Float64Array;

/**
 * The energy ledger's last row (subatomic task 3.1, `ledger::LEDGER_LEN`
 * = 18 f64, the `qas_sim --ledger` `LG` line): `[atom_ke, pe,
 * particle_ke, rest_mass, ionization, escaped, medium, thermostat,
 * external, ledger_sum, ledger_drift_max, comp_overflow, queue_full,
 * stale, decay_overflow, particle_overflow, track_overflow,
 * ray_overflow]`, energies in kJ/mol. Empty while the layer is off or
 * before its first frame. Not in the Snapshot: the worker's `ledger`
 * read returns it.
 */
export function wasm_ledger(): Float64Array;

/**
 * Names of every KernelConfig_Preset in `PRESETS` order, as a JSON array
 * of strings (`PRESETS[0]` is the default). Feeds the UI preset selector.
 */
export function wasm_list_configs(): string;

/**
 * Load a built-in scene by id. Returns true on success; false for an
 * unknown id or when the active preset rejects the box (an Ewald box
 * that needs more than the preset's kmax), which leaves the state empty.
 */
export function wasm_load_scene(id: string): boolean;

/**
 * Load a built-in scene by id with the layout seed `seed` instead of
 * the catalog seed (the CLI `--seed`). Returns true on success (see
 * `wasm_load_scene`).
 */
export function wasm_load_scene_seeded(id: string, seed: bigint): boolean;

/**
 * Photolysis hits of the last frame (task 15.8): the Sim_Worker reads
 * `get_photolysis_hits` only when this is not 0, which it is on every
 * frame but a firing one.
 */
export function wasm_photolysis_len(): number;

export function wasm_remove_atom(slot: number): void;

/**
 * The Scene_Beam_Switch (subatomic task 15.5, Req 52.1–52.3;
 * `beam::set_scene_beam`, the worker and Commands_File `sceneBeam`):
 * the loaded scene's `Ignition::Beam` emits from the next frame boundary
 * on, or (`on` false) not at all; nothing else changes, and the Spark
 * still fires its burst. Every load and `wasm_init` turn it on. Returns
 * whether the loaded scene has a beam. Not in `state_hash`.
 */
export function wasm_scene_beam(on: boolean): boolean;

export function wasm_seed_bond(slot_i: number, slot_j: number, de: number, r0: number, alpha: number): void;

/**
 * Enable or disable Plane_Alignment (Req 15.5). Kept across scene loads
 * and `wasm_init`; `wasm_set_config` resets it to the preset's value.
 */
export function wasm_set_align(on: boolean): void;

export function wasm_set_angles(data: Float64Array | number[]): void;

export function wasm_set_bath(bath_temp: number, morse_scale: number): void;

export function wasm_set_bounds(width_pm: number, height_pm: number, pad_pm: number, depth_pm: number): void;

export function wasm_set_charge(slot: number, charge: number): void;

/**
 * Select a KernelConfig_Preset by name (e.g. `baseline`, `legacy-40a8639`).
 * Throws an error listing the valid names when `name` is unknown; the
 * active config is then unchanged.
 */
export function wasm_set_config(name: string): void;

/**
 * Set the Cross_Section_Scale k (subatomic task 3.23, Req 31.4, 31.7;
 * the CLI `--cross-section-scale`): every capture cross section is
 * multiplied by k, nothing else changes; 0 turns capture off. Returns
 * false, changing nothing, for a negative or non-finite k. The next
 * scene load or `wasm_init` sets it back to 1 (the tabulated values).
 */
export function wasm_set_cross_section_scale(k: number): boolean;

/**
 * Set the Decay_Clock factor s (subatomic task 3.2, D11, the CLI
 * `--decay-scale`): every decay constant is multiplied by s, nothing
 * else changes; 0 turns decays off. Returns false, changing nothing, for
 * a negative or non-finite s. The next scene load or `wasm_init` sets it
 * back to 1 (real half-lives).
 */
export function wasm_set_decay_scale(s: number): boolean;

export function wasm_set_drag(drag_slot: number, x: number, y: number): void;

/**
 * Set the element table: `EL_STRIDE` (8) values per element in
 * `EL_TABLE` order: lj_eps, lj_sig, reaxV, reaxKover, reaxCsat, maxBonds,
 * uffX1 (pm), uffD1 (kJ/mol). A pre-G1 stride-6 table is widened with the
 * built-in UFF columns.
 */
export function wasm_set_element_table(data: Float64Array | number[]): void;

export function wasm_set_gamma(gamma: number): void;

/**
 * Set or update group Trap `trap_id` on the atoms `member_slots` (a
 * whole molecule, from a JS `Uint32Array`): the capped spring acts on
 * their centre of mass and is shared in proportion to mass (Req 6.7,
 * 12.1). Out-of-range, inactive, and repeated slots are dropped and at
 * most `MAX_TRAP_MEMBERS` are kept. Returns true when the trap was set;
 * false, with nothing changed, when no member is left or
 * `traps::set_group_trap` rejects the arguments. The optional `c`,
 * `vtx`, `vty` damp the centre-of-mass velocity, as for `wasm_set_trap`.
 */
export function wasm_set_group_trap(trap_id: number, member_slots: Uint32Array | number[], k: number, cap: number, tx: number, ty: number, c?: number | null, vtx?: number | null, vty?: number | null): boolean;

/**
 * Isotropic confinement stiffness (kJ/mol/pm²). 0 = pure PBC.
 */
export function wasm_set_k_iso(k_iso: number): void;

export function wasm_set_pair_table(data: Float64Array | number[]): void;

/**
 * Set the Range_Scale R_s (task 3.27, Req 34.2; the CLI
 * `--range-scale`): the chamber gas is dry air of density ρ·R_s, so
 * every charged-particle range is divided by R_s; 0 turns the slowing
 * and the scattering off. Returns false, changing nothing, for a
 * negative or non-finite r. The next scene load or `wasm_init` sets it
 * back to 7.25·10⁷ (a 5 MeV α stops in 500 pm).
 */
export function wasm_set_range_scale(r: number): boolean;

/**
 * Turn the Subatomic_Layer on or off for the loaded scene
 * (subatomic-expansion D1, the CLI `--subatomic`). The next scene load
 * or `wasm_init` sets it again from the scene and the preset. Turning it
 * off drops the queued Composition ops and this frame's
 * Composition_Events (`composition_api::set_layer`).
 */
export function wasm_set_subatomic(on: boolean): void;

/**
 * Set or update single Trap `trap_id` (0..MAX_TRAPS) on atom `slot`
 * (canvas-first-ui Req 12.1): spring constant `k` (kJ/mol/pm²),
 * Force_Cap `cap` (kJ/mol/pm), target (tx, ty) in pm. A negative
 * `slot` clears the trap, like `wasm_clear_trap`. Returns true when the
 * trap was set; false after a clear, or when `traps::set_trap` rejects
 * the arguments (trap id out of range, inactive slot, non-finite or
 * negative k, cap, or target), which changes nothing. `wasm_init`,
 * scene load, and the worker `clear` (`wasm_init`) drop every trap.
 *
 * The trailing damping coefficient `c` (u/fs, ≥ 0) and target velocity
 * (`vtx`, `vty`) in pm/fs are optional (Req 12.7, 27.4): a JS call that
 * omits them (or passes `undefined`/`null`) gets 0, the undamped trap
 * exactly as before. A negative or non-finite damping value is rejected.
 */
export function wasm_set_trap(trap_id: number, slot: number, k: number, cap: number, tx: number, ty: number, c?: number | null, vtx?: number | null, vty?: number | null): boolean;

/**
 * Rescale the periodic domain and every atom position by (sx, sy, sz)
 * (Req 14.3). Fractional coordinates are kept; velocities are not
 * scaled. Factors are relative to the current box. Returns false and
 * leaves the state unchanged when a factor is non-finite or ≤ 0, or the
 * new box would exceed the preallocated cell-list capacity.
 */
export function wasm_set_volume_scale(sx: number, sy: number, sz: number): boolean;

/**
 * Spark ignition — stretches all bonds past Morse inflection, kicks free atoms.
 * cx_pm/cy_pm: canvas center in pm (free atoms kicked toward this point).
 */
export function wasm_spark(cx_pm: number, cy_pm: number): void;

/**
 * Spawn one Radiation_Particle of `kind` (codes as `get_particles`) at
 * (x, y, z) pm, moving along (dx, dy, dz) (normalised here) with kinetic
 * energy `ke_kev` (subatomic task 3.5; the CLI `--particle`, the worker
 * `particle` command). The outside supplies its rest and kinetic energy
 * to the ledger. It moves from the next frame boundary on. Returns its
 * per-run id, or −code: 1 bad kind, 2 non-finite position, 3 zero or
 * non-finite direction, 4 energy not finite and > 0, 5 layer off,
 * 6 buffer full (dropped and counted in the ledger's `particle_overflow`).
 */
export function wasm_spawn_particle(kind: number, x: number, y: number, z: number, dx: number, dy: number, dz: number, ke_kev: number): number;

/**
 * Queue a Composition_API op on atom `slot` for the next frame boundary
 * (subatomic task 1.9, Req 3.1, 3.6; the CLI `--tickle`). `op`: 0 = add
 * electron, 1 = remove electron, 2 = add proton, 3 = remove proton,
 * 4 = add neutron, 5 = remove neutron (`composition_api::Op`). Returns 0
 * when queued, else the `CompError` code with nothing queued: 1 bad slot,
 * 2 bad op, 3 Z < 1, 4 Z above 118, 5 N < 0, 6 e < 0, 7 e > 255,
 * 9 Subatomic_Layer off, 10 queue full, 12 an Unbound_Anion (task 3.17:
 * N⁻, a noble-gas anion, any charge −2). Codes 8 and 11 (a (Z, N)
 * outside the listed range, a listed resonance; task 11.4) are no longer
 * returned: from task 3.19 such an op is queued, and Unbound_Breakup
 * takes the nucleus apart at the boundary that applies it. The next
 * `step_frame` applies the queued ops in order at its frame boundary.
 */
export function wasm_tickle(slot: number, op: number): number;

/**
 * What the Inspector explains when nucleon op `op` on `slot` lands on a
 * Particle_Unbound_Nuclide (task 3.19; task 11.4 gave it for the
 * rejection), read before `wasm_tickle` queues it:
 * `[z, n, listedMin, listedMax, boundMin, boundMax, nearest, sheds]`,
 * the target (Z, N) after the slot's queued ops, the listed and bound
 * ground-state N ranges of Z, the nearest bound N, and +k neutrons or −k
 * protons shed (`composition_api::unbound_hint`), as f64 like
 * `wasm_comp_events`. Empty for any other op. Reads the tables only.
 */
export function wasm_tickle_hint(slot: number, op: number): Float64Array;

/**
 * Track vertices plus Photon_Rays of the last frame (task 3.27): the
 * Sim_Worker reads the two blocks only when this is not 0.
 */
export function wasm_track_len(): number;

/**
 * The track counters since the load (task 3.27): `[range_scale, verts,
 * rays, vert_overflow, ray_overflow, thermalised, annihilated, births,
 * birth_overflow, photolysis_hits, photolysis_overflow]` (the stopped
 * electrons that joined the medium, the stopped positrons that
 * annihilated; the Particle_Births recorded and dropped, task 13.1; the
 * photolysis hits recorded and dropped, task 15.8); the `qas_sim
 * --tracks --births` `[tracks]` line and the `--photolysis`
 * `[photolysis]` line.
 */
export function wasm_track_stats(): Float64Array;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly get_active_slots: () => [number, number];
    readonly get_atom_formal: () => [number, number];
    readonly get_atom_kinematics: () => [number, number];
    readonly get_atom_props: () => [number, number];
    readonly get_bond_events: () => [number, number];
    readonly get_bonds: () => [number, number];
    readonly get_born_atoms: () => [number, number];
    readonly get_composition: () => [number, number];
    readonly get_n_atoms: () => number;
    readonly get_particle_births: () => [number, number];
    readonly get_particles: () => [number, number];
    readonly get_photolysis_hits: () => [number, number];
    readonly get_photon_rays: () => [number, number];
    readonly get_positions: () => [number, number];
    readonly get_track_verts: () => [number, number];
    readonly obs_ptr: () => number;
    readonly step_frame: () => number;
    readonly transitions_len: () => number;
    readonly transitions_ptr: () => number;
    readonly wasm_add_atom: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => number;
    readonly wasm_add_atom_z: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => number;
    readonly wasm_add_impulse: (a: number, b: number, c: number) => void;
    readonly wasm_atoms_born: () => number;
    readonly wasm_birth_len: () => number;
    readonly wasm_capture_log: () => [number, number];
    readonly wasm_capture_row: (a: number, b: number) => [number, number];
    readonly wasm_capture_stats: () => [number, number];
    readonly wasm_clear_trap: (a: number) => void;
    readonly wasm_comp_events: () => [number, number];
    readonly wasm_coulomb_barrier_kev: (a: number, b: number) => number;
    readonly wasm_decay_log: () => [number, number];
    readonly wasm_decay_shortest: () => [number, number];
    readonly wasm_emit_electron: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => number;
    readonly wasm_emit_nucleon: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => number;
    readonly wasm_emit_photon: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => number;
    readonly wasm_fire_ignition: () => number;
    readonly wasm_get_align: () => number;
    readonly wasm_get_bath_temp: () => number;
    readonly wasm_get_config: () => [number, number];
    readonly wasm_get_cross_section_scale: () => number;
    readonly wasm_get_decay_scale: () => number;
    readonly wasm_get_range_scale: () => number;
    readonly wasm_get_report_thresholds: () => [number, number];
    readonly wasm_get_scene_meta: (a: number, b: number) => [number, number];
    readonly wasm_get_subatomic: () => number;
    readonly wasm_init: () => void;
    readonly wasm_inject_energy: (a: number, b: number, c: number, d: number) => void;
    readonly wasm_interact_log: () => [number, number];
    readonly wasm_ledger: () => [number, number];
    readonly wasm_list_configs: () => [number, number];
    readonly wasm_load_scene: (a: number, b: number) => number;
    readonly wasm_load_scene_seeded: (a: number, b: number, c: bigint) => number;
    readonly wasm_photolysis_len: () => number;
    readonly wasm_remove_atom: (a: number) => void;
    readonly wasm_scene_beam: (a: number) => number;
    readonly wasm_seed_bond: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasm_set_align: (a: number) => void;
    readonly wasm_set_angles: (a: number, b: number) => void;
    readonly wasm_set_bath: (a: number, b: number) => void;
    readonly wasm_set_bounds: (a: number, b: number, c: number, d: number) => void;
    readonly wasm_set_charge: (a: number, b: number) => void;
    readonly wasm_set_config: (a: number, b: number) => [number, number];
    readonly wasm_set_cross_section_scale: (a: number) => number;
    readonly wasm_set_decay_scale: (a: number) => number;
    readonly wasm_set_drag: (a: number, b: number, c: number) => void;
    readonly wasm_set_element_table: (a: number, b: number) => void;
    readonly wasm_set_gamma: (a: number) => void;
    readonly wasm_set_group_trap: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number) => number;
    readonly wasm_set_k_iso: (a: number) => void;
    readonly wasm_set_pair_table: (a: number, b: number) => void;
    readonly wasm_set_range_scale: (a: number) => number;
    readonly wasm_set_subatomic: (a: number) => void;
    readonly wasm_set_trap: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number) => number;
    readonly wasm_set_volume_scale: (a: number, b: number, c: number) => number;
    readonly wasm_spark: (a: number, b: number) => void;
    readonly wasm_spawn_particle: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => number;
    readonly wasm_tickle: (a: number, b: number) => number;
    readonly wasm_tickle_hint: (a: number, b: number) => [number, number];
    readonly wasm_track_len: () => number;
    readonly wasm_track_stats: () => [number, number];
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
