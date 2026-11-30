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

export function get_n_atoms(): number;

export function get_positions(): Float64Array;

/**
 * Pointer to the Observables `[f64; OBS_LEN]` in wasm memory:
 * `[frame, T_K, P_bar, KE, PE, E_tot, n_trans, n_bonds, overflow, qeq_fail,
 * frag_changes]` (the browser views read the first 9)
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
 * Reset the simulation state. The active KernelConfig_Preset is kept.
 */
export function wasm_init(): void;

/**
 * Targeted energy injection.
 * mode: 0=photon (bond-selective), 1=discharge (old spark), 2=collision (uniform kick)
 * el_a/el_b: element indices to target (255=any). energy_kj: kJ/mol per bond/atom.
 */
export function wasm_inject_energy(mode: number, el_a: number, el_b: number, energy_kj: number): void;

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
 * Isotropic confinement stiffness (kJ/mol/pm²). 0 = pure PBC.
 */
export function wasm_set_k_iso(k_iso: number): void;

export function wasm_set_pair_table(data: Float64Array | number[]): void;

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

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly get_active_slots: () => [number, number];
    readonly get_atom_formal: () => [number, number];
    readonly get_atom_kinematics: () => [number, number];
    readonly get_atom_props: () => [number, number];
    readonly get_bond_events: () => [number, number];
    readonly get_bonds: () => [number, number];
    readonly get_n_atoms: () => number;
    readonly get_positions: () => [number, number];
    readonly obs_ptr: () => number;
    readonly step_frame: () => number;
    readonly transitions_len: () => number;
    readonly transitions_ptr: () => number;
    readonly wasm_add_atom: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => number;
    readonly wasm_add_impulse: (a: number, b: number, c: number) => void;
    readonly wasm_fire_ignition: () => number;
    readonly wasm_get_align: () => number;
    readonly wasm_get_config: () => [number, number];
    readonly wasm_get_report_thresholds: () => [number, number];
    readonly wasm_get_scene_meta: (a: number, b: number) => [number, number];
    readonly wasm_init: () => void;
    readonly wasm_inject_energy: (a: number, b: number, c: number, d: number) => void;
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
    readonly wasm_set_k_iso: (a: number) => void;
    readonly wasm_set_pair_table: (a: number, b: number) => void;
    readonly wasm_set_volume_scale: (a: number, b: number, c: number) => number;
    readonly wasm_spark: (a: number, b: number) => void;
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
