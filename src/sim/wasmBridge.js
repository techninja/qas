/**
 * Wasm physics bridge — replaces O(N²) pairwise LJ+Coulomb with Rust kernel.
 * Bond forces, Verlet, EHT, and bond formation stay in JS.
 * @module sim/wasmBridge
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';

const ATOM_STRIDE = 12; // x y vx vy vz z mass charge epsilon sigma_px IP maxBonds

let _wasm = null;
let _ready = false;

export async function initWasm() {
  try {
    const mod = await import('#wasm-kernel');
    await mod.default();
    _wasm = mod;
    _ready = true;
    console.info('[wasmBridge] Wasm kernel loaded ✅');
  } catch (e) {
    console.warn('[wasmBridge] Wasm unavailable, JS physics active:', e.message);
  }
}

export const wasmReady = () => _ready;

/**
 * Apply pairwise LJ+Coulomb forces via Wasm, write velocities back to SimState atoms.
 * Positions are read-only — Verlet stays in JS.
 * @param {number} _width unused, kept for call-site symmetry
 * @param {number} _height unused
 */
export function stepPhysicsWasm(_width, _height) {
  if (!_ready) return false;

  const atoms = SimState.atoms;
  const bonds = SimState.bonds;
  const na = atoms.length;

  const atomBuf = new Float64Array(na * ATOM_STRIDE);
  for (let i = 0; i < na; i++) {
    const a = atoms[i];
    const el = ELEMENTS[a.symbol];
    const base = i * ATOM_STRIDE;
    atomBuf[base + 0] = a.x;
    atomBuf[base + 1] = a.y;
    atomBuf[base + 2] = a.vx;
    atomBuf[base + 3] = a.vy;
    atomBuf[base + 4] = a.vz ?? 0;
    atomBuf[base + 5] = a.z ?? 0;
    atomBuf[base + 6] = a.mass;
    atomBuf[base + 7] = a.charge;
    atomBuf[base + 8] = el.epsilon ?? 0.1;
    atomBuf[base + 9] = el.sigma ?? 150; // pm, no conversion
    atomBuf[base + 10] = el.IP ?? 10;
    atomBuf[base + 11] = el.maxBonds ?? 0;
  }

  // Pack bonded pairs as flat u32 index pairs
  const idToIdx = new Map(atoms.map((a, i) => [a.id, i]));
  const pairBuf = new Uint32Array(bonds.length * 2);
  for (let i = 0; i < bonds.length; i++) {
    pairBuf[i * 2 + 0] = idToIdx.get(bonds[i].a) ?? 0;
    pairBuf[i * 2 + 1] = idToIdx.get(bonds[i].b) ?? 0;
  }

  const result = _wasm.apply_pair_forces(atomBuf, pairBuf, na);

  // Write back only velocities — positions updated by JS Verlet
  for (let i = 0; i < na; i++) {
    atoms[i].vx = result[i * ATOM_STRIDE + 2];
    atoms[i].vy = result[i * ATOM_STRIDE + 3];
    atoms[i].vz = result[i * ATOM_STRIDE + 4];
  }

  return true;
}
