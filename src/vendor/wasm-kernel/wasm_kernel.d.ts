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

export function get_positions(): Float64Array;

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
 * Add a velocity impulse to a single atom by slot (pm/fs).
 */
export function wasm_add_impulse(slot: number, dvx: number, dvy: number): void;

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
 * Name of the active KernelConfig_Preset.
 */
export function wasm_get_config(): string;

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

export function wasm_remove_atom(slot: number): void;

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
 * Queue a Composition_API op on atom `slot` for the next frame boundary
 * (subatomic task 1.9, Req 3.1, 3.6; the CLI `--tickle`). `op`: 0 = add
 * electron, 1 = remove electron, 2 = add proton, 3 = remove proton,
 * 4 = add neutron, 5 = remove neutron (`composition_api::Op`). Returns 0
 * when queued, else the `CompError` code with nothing queued: 1 bad slot,
 * 2 bad op, 3 Z < 1, 4 Z above 118, 5 N < 0, 6 e < 0, 7 e > 255,
 * 8 (Z, N) outside the listed N range of Z, 9 Subatomic_Layer off,
 * 10 queue full, 11 a listed Particle_Unbound_Nuclide (task 11.4), 12 an
 * Unbound_Anion (task 3.17: N⁻, a noble-gas anion, any charge −2). The
 * next `step_frame` applies the queued ops in order at its frame boundary.
 */
export function wasm_tickle(slot: number, op: number): number;

/**
 * What the Inspector's teaching reason names when `wasm_tickle(slot, op)`
 * returns 11 (unbound) or 8 (noNuclide) (task 11.4, Req 27.3):
 * `[z, n, listedMin, listedMax, boundMin, boundMax, nearest, sheds]`,
 * the target (Z, N) after the slot's queued ops, the listed and bound
 * ground-state N ranges of Z, the nearest bound N, and +k neutrons or −k
 * protons shed (`composition_api::rejection_hint`), as f64 like
 * `wasm_comp_events`. Empty for any other outcome. Reads the tables only.
 */
export function wasm_tickle_hint(slot: number, op: number): Float64Array;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly get_active_slots: () => [number, number];
    readonly get_atom_formal: () => [number, number];
    readonly get_atom_kinematics: () => [number, number];
    readonly get_atom_props: () => [number, number];
    readonly get_bond_events: () => [number, number];
    readonly get_bonds: () => [number, number];
    readonly get_composition: () => [number, number];
    readonly get_n_atoms: () => number;
    readonly get_positions: () => [number, number];
    readonly obs_ptr: () => number;
    readonly step_frame: () => number;
    readonly transitions_len: () => number;
    readonly transitions_ptr: () => number;
    readonly wasm_add_atom: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => number;
    readonly wasm_add_impulse: (a: number, b: number, c: number) => void;
    readonly wasm_clear_trap: (a: number) => void;
    readonly wasm_comp_events: () => [number, number];
    readonly wasm_fire_ignition: () => number;
    readonly wasm_get_align: () => number;
    readonly wasm_get_config: () => [number, number];
    readonly wasm_get_report_thresholds: () => [number, number];
    readonly wasm_get_scene_meta: (a: number, b: number) => [number, number];
    readonly wasm_get_subatomic: () => number;
    readonly wasm_init: () => void;
    readonly wasm_inject_energy: (a: number, b: number, c: number, d: number) => void;
    readonly wasm_ledger: () => [number, number];
    readonly wasm_list_configs: () => [number, number];
    readonly wasm_load_scene: (a: number, b: number) => number;
    readonly wasm_load_scene_seeded: (a: number, b: number, c: bigint) => number;
    readonly wasm_remove_atom: (a: number) => void;
    readonly wasm_seed_bond: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasm_set_align: (a: number) => void;
    readonly wasm_set_angles: (a: number, b: number) => void;
    readonly wasm_set_bath: (a: number, b: number) => void;
    readonly wasm_set_bounds: (a: number, b: number, c: number, d: number) => void;
    readonly wasm_set_charge: (a: number, b: number) => void;
    readonly wasm_set_config: (a: number, b: number) => [number, number];
    readonly wasm_set_drag: (a: number, b: number, c: number) => void;
    readonly wasm_set_element_table: (a: number, b: number) => void;
    readonly wasm_set_gamma: (a: number) => void;
    readonly wasm_set_group_trap: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number) => number;
    readonly wasm_set_k_iso: (a: number) => void;
    readonly wasm_set_pair_table: (a: number, b: number) => void;
    readonly wasm_set_subatomic: (a: number) => void;
    readonly wasm_set_trap: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number) => number;
    readonly wasm_set_volume_scale: (a: number, b: number, c: number) => number;
    readonly wasm_spark: (a: number, b: number) => void;
    readonly wasm_tickle: (a: number, b: number) => number;
    readonly wasm_tickle_hint: (a: number, b: number) => [number, number];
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
