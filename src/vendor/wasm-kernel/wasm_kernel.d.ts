/* tslint:disable */
/* eslint-disable */

export function get_active_slots(): Uint32Array;

export function get_atom_kinematics(): Float64Array;

export function get_bond_events(): Int32Array;

export function get_bonds(): Float64Array;

export function get_n_atoms(): number;

export function get_positions(): Float64Array;

export function step_frame(): number;

export function wasm_add_atom(x: number, y: number, z: number, vx: number, vy: number, vz: number, mass: number, charge: number, el_idx: number, t_eff: number): number;

/**
 * Add a velocity impulse to a single atom by slot (pm/fs).
 */
export function wasm_add_impulse(slot: number, dvx: number, dvy: number): void;

export function wasm_init(): void;

/**
 * Targeted energy injection.
 * mode: 0=photon (bond-selective), 1=discharge (old spark), 2=collision (uniform kick)
 * el_a/el_b: element indices to target (255=any). energy_kj: kJ/mol per bond/atom.
 */
export function wasm_inject_energy(mode: number, el_a: number, el_b: number, energy_kj: number): void;

export function wasm_remove_atom(slot: number): void;

export function wasm_seed_bond(slot_i: number, slot_j: number, de: number, r0: number, alpha: number): void;

export function wasm_set_angles(data: Float64Array | number[]): void;

export function wasm_set_bath(bath_temp: number, morse_scale: number): void;

export function wasm_set_bounds(width_pm: number, height_pm: number, pad_pm: number, depth_pm: number): void;

export function wasm_set_charge(slot: number, charge: number): void;

export function wasm_set_drag(drag_slot: number, x: number, y: number): void;

export function wasm_set_element_table(data: Float64Array | number[]): void;

export function wasm_set_gamma(gamma: number): void;

/**
 * Isotropic confinement stiffness (kJ/mol/pm²). 0 = pure PBC.
 */
export function wasm_set_k_iso(k_iso: number): void;

export function wasm_set_pair_table(data: Float64Array | number[]): void;

/**
 * Spark ignition — stretches all bonds past Morse inflection, kicks free atoms.
 * cx_pm/cy_pm: canvas center in pm (free atoms kicked toward this point).
 */
export function wasm_spark(cx_pm: number, cy_pm: number): void;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly get_active_slots: () => [number, number];
    readonly get_atom_kinematics: () => [number, number];
    readonly get_bond_events: () => [number, number];
    readonly get_bonds: () => [number, number];
    readonly get_n_atoms: () => number;
    readonly get_positions: () => [number, number];
    readonly step_frame: () => number;
    readonly wasm_add_atom: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => number;
    readonly wasm_add_impulse: (a: number, b: number, c: number) => void;
    readonly wasm_init: () => void;
    readonly wasm_inject_energy: (a: number, b: number, c: number, d: number) => void;
    readonly wasm_remove_atom: (a: number) => void;
    readonly wasm_seed_bond: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasm_set_angles: (a: number, b: number) => void;
    readonly wasm_set_bath: (a: number, b: number) => void;
    readonly wasm_set_bounds: (a: number, b: number, c: number, d: number) => void;
    readonly wasm_set_charge: (a: number, b: number) => void;
    readonly wasm_set_drag: (a: number, b: number, c: number) => void;
    readonly wasm_set_element_table: (a: number, b: number) => void;
    readonly wasm_set_gamma: (a: number) => void;
    readonly wasm_set_k_iso: (a: number) => void;
    readonly wasm_set_pair_table: (a: number, b: number) => void;
    readonly wasm_spark: (a: number, b: number) => void;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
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
