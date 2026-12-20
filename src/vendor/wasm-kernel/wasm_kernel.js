/* @ts-self-types="./wasm_kernel.d.ts" */

/**
 * @returns {Uint32Array}
 */
export function get_active_slots() {
    const ret = wasm.get_active_slots();
    var v1 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
    return v1;
}

/**
 * Formal_Charge (design D9) per active slot in slot order, as f64.
 * Every value is NaN while `formal_dirty` is set: an atom edit since
 * the last `qeq::assign_formal`, recomputed at the next Charge_Model
 * solve. Read-only; feeds the snapshot and the Inspector (Req 9.3).
 * @returns {Float64Array}
 */
export function get_atom_formal() {
    const ret = wasm.get_atom_formal();
    var v1 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v1;
}

/**
 * @returns {Float64Array}
 */
export function get_atom_kinematics() {
    const ret = wasm.get_atom_kinematics();
    var v1 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v1;
}

/**
 * Returns [mass, charge, el_idx] per active slot in slot order.
 * @returns {Float64Array}
 */
export function get_atom_props() {
    const ret = wasm.get_atom_props();
    var v1 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v1;
}

/**
 * @returns {Int32Array}
 */
export function get_bond_events() {
    const ret = wasm.get_bond_events();
    var v1 = getArrayI32FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
    return v1;
}

/**
 * @returns {Float64Array}
 */
export function get_bonds() {
    const ret = wasm.get_bonds();
    var v1 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v1;
}

/**
 * `[slot, particle_id]` of every live atom the kernel made from a
 * Radiation_Particle, in slot order (subatomic task 3.21; the
 * `qas_sim --particles` BORN lines). The Sim_Worker gives such an atom
 * the page id `BORN_ID_BASE + particle_id` (`simCoreState.js`).
 * @returns {Float64Array}
 */
export function get_born_atoms() {
    const ret = wasm.get_born_atoms();
    var v1 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v1;
}

/**
 * Atom_Composition per active slot in slot order (the order of
 * `get_atom_props`), `composition::SNAP_COMP_STRIDE` (5) f64 each:
 * `[z, n, ne, net, flags]` (subatomic task 1.11, Req 2.7, 5.1). `n` is
 * resolved (a Natural_Mode atom's nuclide N), `net` = Z − e, `flags` the
 * `composition::SNAP_*` bits: 1 unsupported, 2 Natural_Mode,
 * 4 radioactive, 8 isomer, 16 in neither tier of the Nuclide_Table,
 * 32 estimated mass or half-life. Read-only, with the layer on or off;
 * feeds the Snapshot v2 composition block.
 * @returns {Float64Array}
 */
export function get_composition() {
    const ret = wasm.get_composition();
    var v1 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v1;
}

/**
 * @returns {number}
 */
export function get_n_atoms() {
    const ret = wasm.get_n_atoms();
    return ret >>> 0;
}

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
 * @returns {Float64Array}
 */
export function get_particle_births() {
    const ret = wasm.get_particle_births();
    var v1 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v1;
}

/**
 * The live Radiation_Particles (subatomic task 3.5, Req 11.1, 34.1),
 * `particles::PARTICLE_STRIDE` (6) f64 each, in ascending id: `[id, kind,
 * x, y, z, ke_kev]` with kind 0 photon, 1 electron, 2 positron, 3 alpha,
 * 4 neutron, 5 proton, positions in pm and the kinetic energy in keV.
 * The Snapshot particle block and the `qas_sim --particles` P lines.
 * Empty while the layer is off.
 * @returns {Float64Array}
 */
export function get_particles() {
    const ret = wasm.get_particles();
    var v1 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v1;
}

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
 * @returns {Float64Array}
 */
export function get_photolysis_hits() {
    const ret = wasm.get_photolysis_hits();
    var v1 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v1;
}

/**
 * The last frame's Photon_Rays (task 3.27, Req 35.1),
 * `tracks::RAY_STRIDE` (8) f64 each: `[x0, y0, z0, x1, y1, z1, e_ev,
 * flags]`, the emission point, where the photon left the box, its
 * energy in eV and flags 1 escaped, 2 absorbed, 4 scattered, 8 one of an
 * annihilation's two photons; at most 256 a frame (more counted in
 * `ray_overflow`). The Snapshot ray block and the `--tracks` PR lines.
 * @returns {Float64Array}
 */
export function get_photon_rays() {
    const ret = wasm.get_photon_rays();
    var v1 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v1;
}

/**
 * @returns {Float64Array}
 */
export function get_positions() {
    const ret = wasm.get_positions();
    var v1 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v1;
}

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
 * @returns {Float64Array}
 */
export function get_track_verts() {
    const ret = wasm.get_track_verts();
    var v1 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v1;
}

/**
 * Pointer to the Observables `[f64; OBS_LEN]` in wasm memory:
 * `[frame, T_K, P_bar, KE, PE, E_tot, n_trans, n_bonds, overflow, qeq_fail,
 * frag_changes, ext_work]` (the browser snapshot carries all of them)
 * (energies in kJ/mol, P NaN when depth is 0). Updated by `step_frame`.
 * @returns {number}
 */
export function obs_ptr() {
    const ret = wasm.obs_ptr();
    return ret >>> 0;
}

/**
 * @returns {number}
 */
export function step_frame() {
    const ret = wasm.step_frame();
    return ret >>> 0;
}

/**
 * Number of Transition_Pairs (not f64s) written by the last frame.
 * @returns {number}
 */
export function transitions_len() {
    const ret = wasm.transitions_len();
    return ret >>> 0;
}

/**
 * Pointer to the Transition_Pair buffer `[i, j, bo]` (f64, stride 3) in
 * wasm memory. Read `transitions_len()` pairs after each `step_frame`.
 * The pointer changes after `wasm_init` / scene load (new State).
 * @returns {number}
 */
export function transitions_ptr() {
    const ret = wasm.transitions_ptr();
    return ret >>> 0;
}

/**
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} vx
 * @param {number} vy
 * @param {number} vz
 * @param {number} mass
 * @param {number} charge
 * @param {number} el_idx
 * @param {number} t_eff
 * @returns {number}
 */
export function wasm_add_atom(x, y, z, vx, vy, vz, mass, charge, el_idx, t_eff) {
    const ret = wasm.wasm_add_atom(x, y, z, vx, vy, vz, mass, charge, el_idx, t_eff);
    return ret >>> 0;
}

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
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} vx
 * @param {number} vy
 * @param {number} vz
 * @param {number} protons
 * @param {number} neutrons
 * @param {number} charge
 * @param {number} t_eff
 * @returns {number}
 */
export function wasm_add_atom_z(x, y, z, vx, vy, vz, protons, neutrons, charge, t_eff) {
    const ret = wasm.wasm_add_atom_z(x, y, z, vx, vy, vz, protons, neutrons, charge, t_eff);
    return ret;
}

/**
 * Add a velocity impulse to a single atom by slot (pm/fs).
 * @param {number} slot
 * @param {number} dvx
 * @param {number} dvy
 */
export function wasm_add_impulse(slot, dvx, dvy) {
    wasm.wasm_add_impulse(slot, dvx, dvy);
}

/**
 * Atoms the kernel made from stopped protons and α particles since the
 * load (subatomic task 3.21, `particle_stop::settle`): a counter the
 * Sim_Worker reads after each step, and reads `get_born_atoms` only
 * when it changes.
 * @returns {number}
 */
export function wasm_atoms_born() {
    const ret = wasm.wasm_atoms_born();
    return ret;
}

/**
 * Particle_Births of the last frame (task 13.1): the Sim_Worker reads
 * `get_particle_births` only when this is not 0.
 * @returns {number}
 */
export function wasm_birth_len() {
    const ret = wasm.wasm_birth_len();
    return ret >>> 0;
}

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
 * @returns {Float64Array}
 */
export function wasm_capture_log() {
    const ret = wasm.wasm_capture_log();
    var v1 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v1;
}

/**
 * The Capture_Table row of (Z, N) (task 3.22, Sears 1992): `[sigma_b,
 * channel, flags]` with channel 0 (n,γ), 1 (n,p), 2 (n,α), 3 fission and
 * flags 1 upper limit, 2 no uncertainty stated, 4 a mono-isotopic
 * element row; empty for a nuclide with no row. Reads the table only.
 * @param {number} z
 * @param {number} n
 * @returns {Float64Array}
 */
export function wasm_capture_row(z, n) {
    const ret = wasm.wasm_capture_row(z, n);
    var v1 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v1;
}

/**
 * The capture counters since the load (task 3.23, the capture part of
 * the Observables, outside `st.obs`): `[xs_scale, captured, encounters,
 * other_channel, limit, breakups, capped, unspawned, log_overflow,
 * protons, below_barrier]` (`captured` counts both kinds, `protons` the
 * proton captures and `below_barrier` the proton encounters at or below
 * the Coulomb_Barrier, task 3.24), then the last Capture_Event
 * (`wasm_capture_log` layout; zeros before the first capture). The
 * `qas_sim` `[capture]` line.
 * @returns {Float64Array}
 */
export function wasm_capture_stats() {
    const ret = wasm.wasm_capture_stats();
    var v1 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v1;
}

/**
 * Clear Trap `trap_id` (single or group). The atoms keep their position
 * and velocity. An out-of-range or inactive id does nothing.
 * @param {number} trap_id
 */
export function wasm_clear_trap(trap_id) {
    wasm.wasm_clear_trap(trap_id);
}

/**
 * The last frame's Composition_Events, `COMP_EVENT_STRIDE` (10) f64 each:
 * `[frame, slot, z0, n0, ne0, z1, n1, ne1, cause, dE_kj]` (N resolved,
 * cause 0 = user; an electron op's dE is ∓ its Ionization_Table energy,
 * task 3.17). Empty while the layer is off.
 * @returns {Float64Array}
 */
export function wasm_comp_events() {
    const ret = wasm.wasm_comp_events();
    var v1 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v1;
}

/**
 * The Coulomb_Barrier (keV) of a proton on the nucleus of charge `z` and
 * mass number `a` (task 3.24, Req 32.1): V_C = 1.44 MeV·fm·Z/R with
 * R = 1.2·(1 + A^⅓) fm, 10 553 keV for ¹²⁷I. A proton is captured only
 * above it. Reads nothing; the Inspector's barrier line.
 * @param {number} z
 * @param {number} a
 * @returns {number}
 */
export function wasm_coulomb_barrier_kev(z, a) {
    const ret = wasm.wasm_coulomb_barrier_kev(z, a);
    return ret;
}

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
 * @returns {Float64Array}
 */
export function wasm_decay_log() {
    const ret = wasm.wasm_decay_log();
    var v1 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v1;
}

/**
 * The shortest-lived Decaying_Nuclide present (subatomic task 13.5, Req
 * 42.6; `decay::shortest`): `[t_half_s, row, count, z, n, isomer]`, its
 * half-life in s, its Full_Tier row, the atoms that hold it and its (Z,
 * N, isomer); `[0, −1, 0]` when no atom holds one or the layer is off. A
 * radioactive Nuclide with no modelled mode (²⁸²Cn) does not count. The
 * page's Auto_Clock reads it through the worker `decayInfo`. Writes
 * nothing.
 * @returns {Float64Array}
 */
export function wasm_decay_shortest() {
    const ret = wasm.wasm_decay_shortest();
    var v1 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v1;
}

/**
 * Emit one Electron_Gun electron at (x, y, z) pm along the chosen beam
 * direction with kinetic energy `ke_kev` (task 7.3, Req 17.3). The
 * Particle_System normalises the direction and applies its existing
 * capacity, deposition, stopping and track rules. Returns the particle
 * id or the same negative refusal code as `wasm_spawn_particle`.
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} dx
 * @param {number} dy
 * @param {number} dz
 * @param {number} ke_kev
 * @returns {number}
 */
export function wasm_emit_electron(x, y, z, dx, dy, dz, ke_kev) {
    const ret = wasm.wasm_emit_electron(x, y, z, dx, dy, dz, ke_kev);
    return ret;
}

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
 * @param {number} kind
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} dx
 * @param {number} dy
 * @param {number} dz
 * @param {number} spectrum
 * @param {number} ke_kev
 * @param {number} count
 * @returns {number}
 */
export function wasm_emit_nucleon(kind, x, y, z, dx, dy, dz, spectrum, ke_kev, count) {
    const ret = wasm.wasm_emit_nucleon(kind, x, y, z, dx, dy, dz, spectrum, ke_kev, count);
    return ret;
}

/**
 * Emit one Photon_Source photon at (x, y, z) pm with the chosen vacuum
 * wavelength in nm (task 5.6, Req 17.2). A zero direction is a lamp:
 * the kernel chooses a deterministic keyed isotropic direction. A
 * non-zero direction is a laser aim. Returns the particle id or the
 * same negative refusal code as `wasm_spawn_particle`.
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} dx
 * @param {number} dy
 * @param {number} dz
 * @param {number} wavelength_nm
 * @returns {number}
 */
export function wasm_emit_photon(x, y, z, dx, dy, dz, wavelength_nm) {
    const ret = wasm.wasm_emit_photon(x, y, z, dx, dy, dz, wavelength_nm);
    return ret;
}

/**
 * Fire the loaded built-in scene's own ignition through
 * `SceneDef::fire_ignition`, the same call as the CLI `--spark`/
 * `--spark-at` (Spark, Photolysis, or ThermalPulse). Returns false
 * when the state was not loaded by `wasm_load_scene`.
 * @returns {boolean}
 */
export function wasm_fire_ignition() {
    const ret = wasm.wasm_fire_ignition();
    return ret !== 0;
}

/**
 * Whether Plane_Alignment is enabled.
 * @returns {boolean}
 */
export function wasm_get_align() {
    const ret = wasm.wasm_get_align();
    return ret !== 0;
}

/**
 * The Bath_Read (subatomic-expansion Req 63.1; design Component 33):
 * the Bath_Target `State.bath_temp` in K, as the scene load, a `bath`
 * Command or a Thermal_Pulse left it. Borrows immutably and writes
 * nothing, so no state hash moves (Req 63.11).
 * @returns {number}
 */
export function wasm_get_bath_temp() {
    const ret = wasm.wasm_get_bath_temp();
    return ret;
}

/**
 * Name of the active KernelConfig_Preset.
 * @returns {string}
 */
export function wasm_get_config() {
    let deferred1_0;
    let deferred1_1;
    try {
        const ret = wasm.wasm_get_config();
        deferred1_0 = ret[0];
        deferred1_1 = ret[1];
        return getStringFromWasm0(ret[0], ret[1]);
    } finally {
        wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
}

/**
 * The Cross_Section_Scale.
 * @returns {number}
 */
export function wasm_get_cross_section_scale() {
    const ret = wasm.wasm_get_cross_section_scale();
    return ret;
}

/**
 * The Decay_Clock factor.
 * @returns {number}
 */
export function wasm_get_decay_scale() {
    const ret = wasm.wasm_get_decay_scale();
    return ret;
}

/**
 * The Range_Scale.
 * @returns {number}
 */
export function wasm_get_range_scale() {
    const ret = wasm.wasm_get_range_scale();
    return ret;
}

/**
 * Bond_Reporter thresholds of the active preset as `[report_off, report_on]`.
 * @returns {Float64Array}
 */
export function wasm_get_report_thresholds() {
    const ret = wasm.wasm_get_report_thresholds();
    var v1 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v1;
}

/**
 * Return scene metadata JSON string (bath_temp, gamma, domain, ignition, n_atoms).
 * @param {string} id
 * @returns {string}
 */
export function wasm_get_scene_meta(id) {
    let deferred2_0;
    let deferred2_1;
    try {
        const ptr0 = passStringToWasm0(id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasm_get_scene_meta(ptr0, len0);
        deferred2_0 = ret[0];
        deferred2_1 = ret[1];
        return getStringFromWasm0(ret[0], ret[1]);
    } finally {
        wasm.__wbindgen_free(deferred2_0, deferred2_1, 1);
    }
}

/**
 * Whether the Subatomic_Layer is on.
 * @returns {boolean}
 */
export function wasm_get_subatomic() {
    const ret = wasm.wasm_get_subatomic();
    return ret !== 0;
}

/**
 * Reset the simulation state, including every Trap and External_Work
 * (a fresh `State`). The active KernelConfig_Preset is kept.
 */
export function wasm_init() {
    wasm.wasm_init();
}

/**
 * Targeted energy injection.
 * mode: 0=photon (bond-selective), 1=discharge (old spark), 2=collision (uniform kick)
 * el_a/el_b: element indices to target (255=any). energy_kj: kJ/mol per bond/atom.
 * @param {number} mode
 * @param {number} el_a
 * @param {number} el_b
 * @param {number} energy_kj
 */
export function wasm_inject_energy(mode, el_a, el_b, energy_kj) {
    wasm.wasm_inject_energy(mode, el_a, el_b, energy_kj);
}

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
 * @returns {Float64Array}
 */
export function wasm_interact_log() {
    const ret = wasm.wasm_interact_log();
    var v1 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v1;
}

/**
 * The energy ledger's last row (subatomic task 3.1, `ledger::LEDGER_LEN`
 * = 18 f64, the `qas_sim --ledger` `LG` line): `[atom_ke, pe,
 * particle_ke, rest_mass, ionization, escaped, medium, thermostat,
 * external, ledger_sum, ledger_drift_max, comp_overflow, queue_full,
 * stale, decay_overflow, particle_overflow, track_overflow,
 * ray_overflow]`, energies in kJ/mol. Empty while the layer is off or
 * before its first frame. Not in the Snapshot: the worker's `ledger`
 * read returns it.
 * @returns {Float64Array}
 */
export function wasm_ledger() {
    const ret = wasm.wasm_ledger();
    var v1 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v1;
}

/**
 * Names of every KernelConfig_Preset in `PRESETS` order, as a JSON array
 * of strings (`PRESETS[0]` is the default). Feeds the UI preset selector.
 * @returns {string}
 */
export function wasm_list_configs() {
    let deferred1_0;
    let deferred1_1;
    try {
        const ret = wasm.wasm_list_configs();
        deferred1_0 = ret[0];
        deferred1_1 = ret[1];
        return getStringFromWasm0(ret[0], ret[1]);
    } finally {
        wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
}

/**
 * Load a built-in scene by id. Returns true on success; false for an
 * unknown id or when the active preset rejects the box (an Ewald box
 * that needs more than the preset's kmax), which leaves the state empty.
 * @param {string} id
 * @returns {boolean}
 */
export function wasm_load_scene(id) {
    const ptr0 = passStringToWasm0(id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.wasm_load_scene(ptr0, len0);
    return ret !== 0;
}

/**
 * Load a built-in scene by id with the layout seed `seed` instead of
 * the catalog seed (the CLI `--seed`). Returns true on success (see
 * `wasm_load_scene`).
 * @param {string} id
 * @param {bigint} seed
 * @returns {boolean}
 */
export function wasm_load_scene_seeded(id, seed) {
    const val2 = BigInt.asIntN(64, seed);
    const ptr0 = passStringToWasm0(id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.wasm_load_scene_seeded(ptr0, len0, val2);
    return ret !== 0;
}

/**
 * Photolysis hits of the last frame (task 15.8): the Sim_Worker reads
 * `get_photolysis_hits` only when this is not 0, which it is on every
 * frame but a firing one.
 * @returns {number}
 */
export function wasm_photolysis_len() {
    const ret = wasm.wasm_photolysis_len();
    return ret >>> 0;
}

/**
 * @param {number} slot
 */
export function wasm_remove_atom(slot) {
    wasm.wasm_remove_atom(slot);
}

/**
 * The Scene_Beam_Switch (subatomic task 15.5, Req 52.1–52.3;
 * `beam::set_scene_beam`, the worker and Commands_File `sceneBeam`):
 * the loaded scene's `Ignition::Beam` emits from the next frame boundary
 * on, or (`on` false) not at all; nothing else changes, and the Spark
 * still fires its burst. Every load and `wasm_init` turn it on. Returns
 * whether the loaded scene has a beam. Not in `state_hash`.
 * @param {boolean} on
 * @returns {boolean}
 */
export function wasm_scene_beam(on) {
    const ret = wasm.wasm_scene_beam(on);
    return ret !== 0;
}

/**
 * @param {number} slot_i
 * @param {number} slot_j
 * @param {number} de
 * @param {number} r0
 * @param {number} alpha
 */
export function wasm_seed_bond(slot_i, slot_j, de, r0, alpha) {
    wasm.wasm_seed_bond(slot_i, slot_j, de, r0, alpha);
}

/**
 * Enable or disable Plane_Alignment (Req 15.5). Kept across scene loads
 * and `wasm_init`; `wasm_set_config` resets it to the preset's value.
 * @param {boolean} on
 */
export function wasm_set_align(on) {
    wasm.wasm_set_align(on);
}

/**
 * @param {Float64Array | number[]} data
 */
export function wasm_set_angles(data) {
    const ptr0 = passArrayF64ToWasm0(data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    wasm.wasm_set_angles(ptr0, len0);
}

/**
 * @param {number} bath_temp
 * @param {number} morse_scale
 */
export function wasm_set_bath(bath_temp, morse_scale) {
    wasm.wasm_set_bath(bath_temp, morse_scale);
}

/**
 * @param {number} width_pm
 * @param {number} height_pm
 * @param {number} pad_pm
 * @param {number} depth_pm
 */
export function wasm_set_bounds(width_pm, height_pm, pad_pm, depth_pm) {
    wasm.wasm_set_bounds(width_pm, height_pm, pad_pm, depth_pm);
}

/**
 * @param {number} slot
 * @param {number} charge
 */
export function wasm_set_charge(slot, charge) {
    wasm.wasm_set_charge(slot, charge);
}

/**
 * Select a KernelConfig_Preset by name (e.g. `baseline`, `legacy-40a8639`).
 * Throws an error listing the valid names when `name` is unknown; the
 * active config is then unchanged.
 * @param {string} name
 */
export function wasm_set_config(name) {
    const ptr0 = passStringToWasm0(name, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.wasm_set_config(ptr0, len0);
    if (ret[1]) {
        throw takeFromExternrefTable0(ret[0]);
    }
}

/**
 * Set the Cross_Section_Scale k (subatomic task 3.23, Req 31.4, 31.7;
 * the CLI `--cross-section-scale`): every capture cross section is
 * multiplied by k, nothing else changes; 0 turns capture off. Returns
 * false, changing nothing, for a negative or non-finite k. The next
 * scene load or `wasm_init` sets it back to 1 (the tabulated values).
 * @param {number} k
 * @returns {boolean}
 */
export function wasm_set_cross_section_scale(k) {
    const ret = wasm.wasm_set_cross_section_scale(k);
    return ret !== 0;
}

/**
 * Set the Decay_Clock factor s (subatomic task 3.2, D11, the CLI
 * `--decay-scale`): every decay constant is multiplied by s, nothing
 * else changes; 0 turns decays off. Returns false, changing nothing, for
 * a negative or non-finite s. The next scene load or `wasm_init` sets it
 * back to 1 (real half-lives).
 * @param {number} s
 * @returns {boolean}
 */
export function wasm_set_decay_scale(s) {
    const ret = wasm.wasm_set_decay_scale(s);
    return ret !== 0;
}

/**
 * @param {number} drag_slot
 * @param {number} x
 * @param {number} y
 */
export function wasm_set_drag(drag_slot, x, y) {
    wasm.wasm_set_drag(drag_slot, x, y);
}

/**
 * Set the element table: `EL_STRIDE` (8) values per element in
 * `EL_TABLE` order: lj_eps, lj_sig, reaxV, reaxKover, reaxCsat, maxBonds,
 * uffX1 (pm), uffD1 (kJ/mol). A pre-G1 stride-6 table is widened with the
 * built-in UFF columns.
 * @param {Float64Array | number[]} data
 */
export function wasm_set_element_table(data) {
    const ptr0 = passArrayF64ToWasm0(data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    wasm.wasm_set_element_table(ptr0, len0);
}

/**
 * @param {number} gamma
 */
export function wasm_set_gamma(gamma) {
    wasm.wasm_set_gamma(gamma);
}

/**
 * Set or update group Trap `trap_id` on the atoms `member_slots` (a
 * whole molecule, from a JS `Uint32Array`): the capped spring acts on
 * their centre of mass and is shared in proportion to mass (Req 6.7,
 * 12.1). Out-of-range, inactive, and repeated slots are dropped and at
 * most `MAX_TRAP_MEMBERS` are kept. Returns true when the trap was set;
 * false, with nothing changed, when no member is left or
 * `traps::set_group_trap` rejects the arguments. The optional `c`,
 * `vtx`, `vty` damp the centre-of-mass velocity, as for `wasm_set_trap`.
 * @param {number} trap_id
 * @param {Uint32Array | number[]} member_slots
 * @param {number} k
 * @param {number} cap
 * @param {number} tx
 * @param {number} ty
 * @param {number | null} [c]
 * @param {number | null} [vtx]
 * @param {number | null} [vty]
 * @returns {boolean}
 */
export function wasm_set_group_trap(trap_id, member_slots, k, cap, tx, ty, c, vtx, vty) {
    const val2 = +trap_id;
    const val3 = +k;
    const val4 = +cap;
    const val5 = +tx;
    const val6 = +ty;
    const val7 = +(isLikeNone(c) ? 0 : c);
    const val8 = +(isLikeNone(vtx) ? 0 : vtx);
    const val9 = +(isLikeNone(vty) ? 0 : vty);
    const ptr0 = passArray32ToWasm0(member_slots, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.wasm_set_group_trap(val2, ptr0, len0, val3, val4, val5, val6, !isLikeNone(c), val7, !isLikeNone(vtx), val8, !isLikeNone(vty), val9);
    return ret !== 0;
}

/**
 * Isotropic confinement stiffness (kJ/mol/pm²). 0 = pure PBC.
 * @param {number} k_iso
 */
export function wasm_set_k_iso(k_iso) {
    wasm.wasm_set_k_iso(k_iso);
}

/**
 * @param {Float64Array | number[]} data
 */
export function wasm_set_pair_table(data) {
    const ptr0 = passArrayF64ToWasm0(data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    wasm.wasm_set_pair_table(ptr0, len0);
}

/**
 * Set the Range_Scale R_s (task 3.27, Req 34.2; the CLI
 * `--range-scale`): the chamber gas is dry air of density ρ·R_s, so
 * every charged-particle range is divided by R_s; 0 turns the slowing
 * and the scattering off. Returns false, changing nothing, for a
 * negative or non-finite r. The next scene load or `wasm_init` sets it
 * back to 7.25·10⁷ (a 5 MeV α stops in 500 pm).
 * @param {number} r
 * @returns {boolean}
 */
export function wasm_set_range_scale(r) {
    const ret = wasm.wasm_set_range_scale(r);
    return ret !== 0;
}

/**
 * Turn the Subatomic_Layer on or off for the loaded scene
 * (subatomic-expansion D1, the CLI `--subatomic`). The next scene load
 * or `wasm_init` sets it again from the scene and the preset. Turning it
 * off drops the queued Composition ops and this frame's
 * Composition_Events (`composition_api::set_layer`).
 * @param {boolean} on
 */
export function wasm_set_subatomic(on) {
    wasm.wasm_set_subatomic(on);
}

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
 * @param {number} trap_id
 * @param {number} slot
 * @param {number} k
 * @param {number} cap
 * @param {number} tx
 * @param {number} ty
 * @param {number | null} [c]
 * @param {number | null} [vtx]
 * @param {number | null} [vty]
 * @returns {boolean}
 */
export function wasm_set_trap(trap_id, slot, k, cap, tx, ty, c, vtx, vty) {
    const ret = wasm.wasm_set_trap(trap_id, slot, k, cap, tx, ty, !isLikeNone(c), isLikeNone(c) ? 0 : c, !isLikeNone(vtx), isLikeNone(vtx) ? 0 : vtx, !isLikeNone(vty), isLikeNone(vty) ? 0 : vty);
    return ret !== 0;
}

/**
 * Rescale the periodic domain and every atom position by (sx, sy, sz)
 * (Req 14.3). Fractional coordinates are kept; velocities are not
 * scaled. Factors are relative to the current box. Returns false and
 * leaves the state unchanged when a factor is non-finite or ≤ 0, or the
 * new box would exceed the preallocated cell-list capacity.
 * @param {number} sx
 * @param {number} sy
 * @param {number} sz
 * @returns {boolean}
 */
export function wasm_set_volume_scale(sx, sy, sz) {
    const ret = wasm.wasm_set_volume_scale(sx, sy, sz);
    return ret !== 0;
}

/**
 * Spark ignition — stretches all bonds past Morse inflection, kicks free atoms.
 * cx_pm/cy_pm: canvas center in pm (free atoms kicked toward this point).
 * @param {number} cx_pm
 * @param {number} cy_pm
 */
export function wasm_spark(cx_pm, cy_pm) {
    wasm.wasm_spark(cx_pm, cy_pm);
}

/**
 * Spawn one Radiation_Particle of `kind` (codes as `get_particles`) at
 * (x, y, z) pm, moving along (dx, dy, dz) (normalised here) with kinetic
 * energy `ke_kev` (subatomic task 3.5; the CLI `--particle`, the worker
 * `particle` command). The outside supplies its rest and kinetic energy
 * to the ledger. It moves from the next frame boundary on. Returns its
 * per-run id, or −code: 1 bad kind, 2 non-finite position, 3 zero or
 * non-finite direction, 4 energy not finite and > 0, 5 layer off,
 * 6 buffer full (dropped and counted in the ledger's `particle_overflow`).
 * @param {number} kind
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} dx
 * @param {number} dy
 * @param {number} dz
 * @param {number} ke_kev
 * @returns {number}
 */
export function wasm_spawn_particle(kind, x, y, z, dx, dy, dz, ke_kev) {
    const ret = wasm.wasm_spawn_particle(kind, x, y, z, dx, dy, dz, ke_kev);
    return ret;
}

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
 * @param {number} slot
 * @param {number} op
 * @returns {number}
 */
export function wasm_tickle(slot, op) {
    const ret = wasm.wasm_tickle(slot, op);
    return ret;
}

/**
 * What the Inspector explains when nucleon op `op` on `slot` lands on a
 * Particle_Unbound_Nuclide (task 3.19; task 11.4 gave it for the
 * rejection), read before `wasm_tickle` queues it:
 * `[z, n, listedMin, listedMax, boundMin, boundMax, nearest, sheds]`,
 * the target (Z, N) after the slot's queued ops, the listed and bound
 * ground-state N ranges of Z, the nearest bound N, and +k neutrons or −k
 * protons shed (`composition_api::unbound_hint`), as f64 like
 * `wasm_comp_events`. Empty for any other op. Reads the tables only.
 * @param {number} slot
 * @param {number} op
 * @returns {Float64Array}
 */
export function wasm_tickle_hint(slot, op) {
    const ret = wasm.wasm_tickle_hint(slot, op);
    var v1 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v1;
}

/**
 * Track vertices plus Photon_Rays of the last frame (task 3.27): the
 * Sim_Worker reads the two blocks only when this is not 0.
 * @returns {number}
 */
export function wasm_track_len() {
    const ret = wasm.wasm_track_len();
    return ret >>> 0;
}

/**
 * The track counters since the load (task 3.27): `[range_scale, verts,
 * rays, vert_overflow, ray_overflow, thermalised, annihilated, births,
 * birth_overflow, photolysis_hits, photolysis_overflow]` (the stopped
 * electrons that joined the medium, the stopped positrons that
 * annihilated; the Particle_Births recorded and dropped, task 13.1; the
 * photolysis hits recorded and dropped, task 15.8); the `qas_sim
 * --tracks --births` `[tracks]` line and the `--photolysis`
 * `[photolysis]` line.
 * @returns {Float64Array}
 */
export function wasm_track_stats() {
    const ret = wasm.wasm_track_stats();
    var v1 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v1;
}
function __wbg_get_imports() {
    const import0 = {
        __proto__: null,
        __wbindgen_generic_0000000000000001: function(arg0, arg1) {
            // Cast intrinsic for `Ref(String) -> Externref`.
            const ret = getStringFromWasm0(arg0, arg1);
            return ret;
        },
        __wbindgen_init_externref_table: function() {
            const table = wasm.__wbindgen_externrefs;
            table.set(0, undefined);
            table.set(1024, undefined);
            table.set(1025, null);
            table.set(1026, true);
            table.set(1027, false);
        },
    };
    return {
        __proto__: null,
        "./wasm_kernel_bg.js": import0,
    };
}

function getArrayF64FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getFloat64ArrayMemory0().subarray(ptr / 8, ptr / 8 + len);
}

function getArrayI32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getInt32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

function getArrayU32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getUint32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

let cachedFloat64ArrayMemory0 = null;
function getFloat64ArrayMemory0() {
    if (cachedFloat64ArrayMemory0 === null || cachedFloat64ArrayMemory0.byteLength === 0) {
        cachedFloat64ArrayMemory0 = new Float64Array(wasm.memory.buffer);
    }
    return cachedFloat64ArrayMemory0;
}

let cachedInt32ArrayMemory0 = null;
function getInt32ArrayMemory0() {
    if (cachedInt32ArrayMemory0 === null || cachedInt32ArrayMemory0.byteLength === 0) {
        cachedInt32ArrayMemory0 = new Int32Array(wasm.memory.buffer);
    }
    return cachedInt32ArrayMemory0;
}

function getStringFromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return decodeText(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}

let cachedUint32ArrayMemory0 = null;
function getUint32ArrayMemory0() {
    if (cachedUint32ArrayMemory0 === null || cachedUint32ArrayMemory0.byteLength === 0) {
        cachedUint32ArrayMemory0 = new Uint32Array(wasm.memory.buffer);
    }
    return cachedUint32ArrayMemory0;
}

let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
    if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
        cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
    }
    return cachedUint8ArrayMemory0;
}

function isLikeNone(x) {
    return x === undefined || x === null;
}

function passArray32ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 4, 4) >>> 0;
    getUint32ArrayMemory0().set(arg, ptr / 4);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passArrayF64ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 8, 8) >>> 0;
    getFloat64ArrayMemory0().set(arg, ptr / 8);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passStringToWasm0(arg, malloc, realloc) {
    if (realloc === undefined) {
        const buf = cachedTextEncoder.encode(arg);
        const ptr = malloc(buf.length, 1) >>> 0;
        getUint8ArrayMemory0().subarray(ptr, ptr + buf.length).set(buf);
        WASM_VECTOR_LEN = buf.length;
        return ptr;
    }

    let len = arg.length;
    let ptr = malloc(len, 1) >>> 0;

    const mem = getUint8ArrayMemory0();

    let offset = 0;

    for (; offset < len; offset++) {
        const code = arg.charCodeAt(offset);
        if (code > 0x7F) break;
        mem[ptr + offset] = code;
    }
    if (offset !== len) {
        if (offset !== 0) {
            arg = arg.slice(offset);
        }
        ptr = realloc(ptr, len, len = offset + arg.length * 3, 1) >>> 0;
        const view = getUint8ArrayMemory0().subarray(ptr + offset, ptr + len);
        const ret = cachedTextEncoder.encodeInto(arg, view);

        offset += ret.written;
        ptr = realloc(ptr, len, offset, 1) >>> 0;
    }

    WASM_VECTOR_LEN = offset;
    return ptr;
}

function takeFromExternrefTable0(idx) {
    const value = wasm.__wbindgen_externrefs.get(idx);
    wasm.__externref_table_dealloc(idx);
    return value;
}

let cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
cachedTextDecoder.decode();
const MAX_SAFARI_DECODE_BYTES = 2146435072;
let numBytesDecoded = 0;
function decodeText(bytes) {
    numBytesDecoded += bytes.length;
    if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
        cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
        cachedTextDecoder.decode();
        numBytesDecoded = bytes.length;
    }
    return cachedTextDecoder.decode(bytes);
}

const cachedTextEncoder = new TextEncoder();

if (!('encodeInto' in cachedTextEncoder)) {
    cachedTextEncoder.encodeInto = function (arg, view) {
        const buf = cachedTextEncoder.encode(arg);
        view.set(buf);
        return {
            read: arg.length,
            written: buf.length
        };
    };
}

let WASM_VECTOR_LEN = 0;

let wasmModule, wasmInstance, wasm;
function __wbg_finalize_init(instance, module) {
    wasmInstance = instance;
    wasm = instance.exports;
    wasmModule = module;
    cachedFloat64ArrayMemory0 = null;
    cachedInt32ArrayMemory0 = null;
    cachedUint32ArrayMemory0 = null;
    cachedUint8ArrayMemory0 = null;
    wasm.__wbindgen_start();
    return wasm;
}

async function __wbg_load(module, imports) {
    if (typeof Response === 'function' && module instanceof Response) {
        if (!module.ok) {
            throw new Error(`failed to fetch Wasm: ${module.status} ${module.statusText} fetching '${module.url}'`);
        }

        if (typeof WebAssembly.instantiateStreaming === 'function') {
            try {
                return await WebAssembly.instantiateStreaming(module, imports);
            } catch (e) {
                const validResponse = expectedResponseType(module.type);

                if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
                    console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);

                } else { throw e; }
            }
        }

        const bytes = await module.arrayBuffer();
        return await WebAssembly.instantiate(bytes, imports);
    } else {
        const instance = await WebAssembly.instantiate(module, imports);

        if (instance instanceof WebAssembly.Instance) {
            return { instance, module };
        } else {
            return instance;
        }
    }

    function expectedResponseType(type) {
        switch (type) {
            case 'basic': case 'cors': case 'default': return true;
        }
        return false;
    }
}

function initSync(module) {
    if (wasm !== undefined) return wasm;


    if (module !== undefined) {
        if (Object.getPrototypeOf(module) === Object.prototype) {
            ({module} = module)
        } else {
            console.warn('using deprecated parameters for `initSync()`; pass a single object instead')
        }
    }

    const imports = __wbg_get_imports();
    if (!(module instanceof WebAssembly.Module)) {
        module = new WebAssembly.Module(module);
    }
    const instance = new WebAssembly.Instance(module, imports);
    return __wbg_finalize_init(instance, module);
}

let __wbg_init_promise;
async function __wbg_init(module_or_path) {
    if (wasm !== undefined) return wasm;
    if (__wbg_init_promise === undefined) {
        __wbg_init_promise = __wbg_init_once(module_or_path);
        __wbg_init_promise.catch(() => { __wbg_init_promise = undefined; });
    }
    return __wbg_init_promise;
}

async function __wbg_init_once(module_or_path) {

    if (module_or_path !== undefined) {
        if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
            ({module_or_path} = module_or_path)
        } else {
            console.warn('using deprecated parameters for the initialization function; pass a single object instead')
        }
    }

    if (module_or_path === undefined) {
        module_or_path = new URL('wasm_kernel_bg.wasm', import.meta.url);
    }
    const imports = __wbg_get_imports();

    if (typeof module_or_path === 'string' || (typeof Request === 'function' && module_or_path instanceof Request) || (typeof URL === 'function' && module_or_path instanceof URL)) {
        module_or_path = fetch(module_or_path);
    }

    const { instance, module } = await __wbg_load(await module_or_path, imports);

    return __wbg_finalize_init(instance, module);
}

export { initSync, __wbg_init as default };
