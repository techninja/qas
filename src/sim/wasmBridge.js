/**
 * Wasm physics bridge — loads wasm-kernel and exposes stepPhysicsWasm().
 * Falls back silently to JS physics if Wasm is unavailable.
 * @module sim/wasmBridge
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { getAtomBonds } from '#sim/atomManager.js';

const ATOM_STRIDE = 10;
const BOND_STRIDE = 5;

let _wasm = null;
let _ready = false;

/** Attempt to load the Wasm kernel. Called once at startup. */
export async function initWasm() {
  try {
    const mod = await import('#wasm-kernel');
    await mod.default(); // wasm-bindgen init
    _wasm = mod;
    _ready = true;
    console.info('[wasmBridge] Wasm kernel loaded ✅');
  } catch (e) {
    console.warn('[wasmBridge] Wasm unavailable, JS physics active:', e.message);
  }
}

export const wasmReady = () => _ready;

/**
 * Run one physics step via Wasm kernel.
 * Packs SimState atoms+bonds into flat f64 arrays, calls step_physics, unpacks.
 * @param {number} width canvas px width
 * @param {number} height canvas px height
 * @param {number} pxPerPm pixel-to-pm scale (default 0.56)
 */
export function stepPhysicsWasm(width, height, pxPerPm = 0.56) {
  if (!_ready) return false;

  const atoms = SimState.atoms;
  const bonds = SimState.bonds;
  const na = atoms.length;
  const nb = bonds.length;

  // Pack atoms
  const atomBuf = new Float64Array(na * ATOM_STRIDE);
  for (let i = 0; i < na; i++) {
    const a = atoms[i];
    const el = ELEMENTS[a.symbol];
    const base = i * ATOM_STRIDE;
    atomBuf[base + 0] = a.x / pxPerPm;   // px → pm
    atomBuf[base + 1] = a.y / pxPerPm;
    atomBuf[base + 2] = a.vx / pxPerPm;  // px/step → pm/step (dt=1 below)
    atomBuf[base + 3] = a.vy / pxPerPm;
    atomBuf[base + 4] = a.mass;
    atomBuf[base + 5] = a.charge;
    atomBuf[base + 6] = el.epsilon ?? 0.1;
    atomBuf[base + 7] = el.sigma ?? 150;
    atomBuf[base + 8] = el.IP ?? 10;
    atomBuf[base + 9] = el.maxBonds ?? 0;
  }

  // Pack bonds — look up atom indices by id
  const idToIdx = new Map(atoms.map((a, i) => [a.id, i]));
  const bondBuf = new Float64Array(nb * BOND_STRIDE);
  for (let i = 0; i < nb; i++) {
    const bd = bonds[i];
    const base = i * BOND_STRIDE;
    bondBuf[base + 0] = idToIdx.get(bd.a) ?? 0;
    bondBuf[base + 1] = idToIdx.get(bd.b) ?? 0;
    bondBuf[base + 2] = bd.De ?? 400;
    bondBuf[base + 3] = bd.r0_pm ?? 150;
    bondBuf[base + 4] = bd.alpha ?? 1.8;
  }

  _wasm.step_physics(
    atomBuf, bondBuf,
    na, nb,
    1.0,                          // dt = 1 step (velocities already in px/step)
    width / pxPerPm,              // canvas width in pm
    height / pxPerPm,
    42 / pxPerPm,                 // pad in pm
    SimState.morseScale,
  );

  // Unpack positions + velocities back to px
  for (let i = 0; i < na; i++) {
    const a = atoms[i];
    const base = i * ATOM_STRIDE;
    a.x = atomBuf[base + 0] * pxPerPm;
    a.y = atomBuf[base + 1] * pxPerPm;
    a.vx = atomBuf[base + 2] * pxPerPm;
    a.vy = atomBuf[base + 3] * pxPerPm;
  }

  return true;
}
