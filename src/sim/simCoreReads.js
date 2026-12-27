/**
 * Sim_Worker core: read-only queries — products, state hash, status (split
 * from simCore.js). Relative imports only (worker scope has no import map).
 * @module sim/simCoreReads
 */
import { productsOf } from './productsOf.js';
import { COMP_F, COMP_FLAG, COMP_STRIDE } from './simProtocolLayout.js';
import { COL, ELEMENTS_ALL } from '../data/elementsAll.js';

/** Kernel element index → symbol (`EL_TABLE` order in the kernel). */
export const EL_SYMBOLS = [
  'H',
  'C',
  'N',
  'O',
  'F',
  'Na',
  'Mg',
  'P',
  'S',
  'Cl',
  'Ar',
  'K',
  'Ca',
  'Fe',
  'Br',
  'I',
];
/**
 * Every kernel element index → symbol (`layout::EL_SYMS`): the 16 above,
 * then He, Li, Be, B, Ne (subatomic task 1.4), which only a Composition_API
 * op or a stopped α (task 3.21) can put in a scene. Product_Counts name atoms by it, as `qas_sim
 * --molecules` does (task 1.14), except an Unsupported_Element, which sits on
 * the Ne host row and is named by its composition Z (task 11.7, Req 28.6).
 */
export const KERNEL_SYMBOLS = [...EL_SYMBOLS, 'He', 'Li', 'Be', 'B', 'Ne'];
/** get_bonds stride */
export const WB = 5;

/**
 * Formula → count over the reported-bond graph (the `molecules.rs` rule):
 * each atom by its kernel element row, an Unsupported_Element (Snapshot
 * composition flag) by the element of its Z, as `molecules.rs::sym`.
 */
export function products(wasm) {
  const slots = wasm.get_active_slots();
  const props = wasm.get_atom_props();
  const bonds = wasm.get_bonds();
  const comp = wasm.get_composition?.() ?? [];
  const el = new Map();
  for (let si = 0; si < slots.length; si++) {
    const c = si * COMP_STRIDE;
    el.set(
      slots[si],
      comp[c + COMP_F.FLAGS] & COMP_FLAG.UNSUPPORTED
        ? (ELEMENTS_ALL[comp[c + COMP_F.Z] - 1]?.[COL.SYMBOL] ?? '?')
        : (KERNEL_SYMBOLS[props[si * 3 + 2]] ?? '?'),
    );
  }
  const edges = [];
  for (let b = 0; b < bonds.length / WB; b++) edges.push([bonds[b * WB], bonds[b * WB + 1]]);
  return productsOf(slots, (s) => el.get(s), edges);
}

/** FNV-1a over x,y,z, then vx,vy,vz of the active slots, then element ids (`qas_sim --state-hash`). */
export function stateHash(wasm) {
  let h = 0xcbf29ce484222325n;
  const P = 0x100000001b3n;
  const M = 0xffffffffffffffffn;
  const eat = (bytes) => {
    for (let i = 0; i < bytes.length; i++) h = ((h ^ BigInt(bytes[i])) * P) & M;
  };
  const kin = wasm.get_atom_kinematics();
  const props = wasm.get_atom_props();
  const n = kin.length / 6;
  const f = new Float64Array(1);
  const fb = new Uint8Array(f.buffer);
  for (const off of [0, 3]) {
    for (let s = 0; s < n; s++) {
      for (let d = 0; d < 3; d++) {
        f[0] = kin[s * 6 + off + d];
        eat(fb);
      }
    }
  }
  const u = new BigUint64Array(1);
  const ub = new Uint8Array(u.buffer);
  for (let s = 0; s < n; s++) {
    u[0] = BigInt(props[s * 3 + 2]);
    eat(ub);
  }
  return h.toString(16).padStart(16, '0');
}

/** Loop and counter status of the core. */
export function status(st, pending) {
  return {
    epoch: st.epoch,
    frame: st.frame,
    paused: st.paused,
    speed: st.speed,
    slowmo: st.slowmo,
    config: st.config,
    configs: st.configs.slice(),
    align: st.align,
    stepsPerSec: st.stepsPerSec,
    formed: st.formed,
    broken: st.broken,
    pending,
  };
}
