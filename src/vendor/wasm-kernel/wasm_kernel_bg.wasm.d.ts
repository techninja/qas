/* tslint:disable */
/* eslint-disable */
export const memory: WebAssembly.Memory;
export const get_active_slots: () => [number, number];
export const get_atom_kinematics: () => [number, number];
export const get_bond_events: () => [number, number];
export const get_bonds: () => [number, number];
export const get_n_atoms: () => number;
export const get_positions: () => [number, number];
export const step_frame: () => number;
export const wasm_add_atom: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => number;
export const wasm_add_impulse: (a: number, b: number, c: number) => void;
export const wasm_init: () => void;
export const wasm_remove_atom: (a: number) => void;
export const wasm_seed_bond: (a: number, b: number, c: number, d: number, e: number) => void;
export const wasm_set_angles: (a: number, b: number) => void;
export const wasm_set_bath: (a: number, b: number) => void;
export const wasm_set_bounds: (a: number, b: number, c: number, d: number) => void;
export const wasm_set_charge: (a: number, b: number) => void;
export const wasm_set_drag: (a: number, b: number, c: number) => void;
export const wasm_set_element_table: (a: number, b: number) => void;
export const wasm_set_gamma: (a: number) => void;
export const wasm_set_pair_table: (a: number, b: number) => void;
export const wasm_set_trap: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
export const wasm_spark: (a: number, b: number) => void;
export const __wbindgen_externrefs: WebAssembly.Table;
export const __wbindgen_free: (a: number, b: number, c: number) => void;
export const __wbindgen_malloc: (a: number, b: number) => number;
export const __wbindgen_start: () => void;
