/**
 * Wasm physics bridge — BAOAB Langevin integrator (Morse + LJ + Coulomb + angles, 6 substeps/frame).
 * Wasm owns all physics. JS owns: bond formation/breaking, EHT, rendering.
 * @module sim/wasmBridge
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { physicsDebugFrame } from '#sim/physicsDebug.js';

// x y  vx vy  fx fy  mass charge  uffD1 uffX1  t_eff
const ATOM_STRIDE = 11;
// frames over which thermostat re-engages after a throw (smooth blend)
const THROW_COAST_FRAMES = 40; // ~0.67s at 60fps
/** @type {Map<number, number>} atomId → remaining coast frames */
const _throwCoast = new Map();
// a_idx b_idx De r0 alpha
const BOND_STRIDE = 5;
// center j k cos_theta0 sin2_theta0 ktheta
const ANGLE_STRIDE = 6;

/**
 * Build UFF angle triplet buffer for Wasm.
 * Returns Float64Array of [center, j, k, cosθ0, sin2θ0, kθ] per triplet.
 */
function _buildAngleBuf(atoms, bonds, idToIdx) {
  const triplets = [];
  for (const b of atoms) {
    const elB = ELEMENTS[b.symbol];
    if (!elB.uffTheta0 || elB.maxBonds < 2) continue;
    const bBonds = bonds.filter((bd) => bd.a === b.id || bd.b === b.id);
    if (bBonds.length < 2) continue;
    const bi = idToIdx.get(b.id);
    if (bi === undefined) continue;

    const neighbors = bBonds.map((bd) => ({
      atom: atoms[idToIdx.get(bd.a === b.id ? bd.b : bd.a)],
      r0_A: (bd.r0_pm ?? 150) / 100,
    })).filter((n) => n.atom);

    const theta0 = elB.uffTheta0 * Math.PI / 180;
    const cos0 = Math.cos(theta0);
    const sin2 = Math.max(0, 1 - cos0 * cos0);

    for (let i = 0; i < neighbors.length; i++) {
      for (let j = i + 1; j < neighbors.length; j++) {
        const { atom: a, r0_A: r_BA } = neighbors[i];
        const { atom: c, r0_A: r_BC } = neighbors[j];
        const ai = idToIdx.get(a.id), ci = idToIdx.get(c.id);
        if (ai === undefined || ci === undefined) continue;

        const r_AC = Math.sqrt(r_BA ** 2 + r_BC ** 2 - 2 * r_BA * r_BC * cos0);
        const beta = 2779.0 / (r_BA * r_BC);
        const elA = ELEMENTS[a.symbol], elC = ELEMENTS[c.symbol];
        const ktheta = beta * (elA.uffZStar * elC.uffZStar / r_AC ** 5) *
          (3 * r_BA * r_BC * sin2 - r_AC ** 2 * cos0) * 0.05;
        // 0.05 scale: UFF ktheta=1939 gives angle/bond force ratio ~0.47 at 20deg.
        // Target ratio ~0.02-0.05 (real H2O bend/stretch freq ratio^2 = (1595/3657)^2 = 0.19,
        // but in 2D without out-of-plane relief the restoring must be much softer).
        // 0.05 → ratio ~0.03, prevents mechanical strain breaks at 298K.

        triplets.push(bi, ai, ci, cos0, sin2, ktheta);
      }
    }
  }
  return new Float64Array(triplets);
}

let _wasm = null;
let _ready = false;
let _frameCount = 0;

export async function initWasm() {
  try {
    const mod = await import('#wasm-kernel');
    await mod.default();
    _wasm = mod;
    _ready = true;
    const wasmResp = await fetch('/vendor/wasm-kernel/wasm_kernel_bg.wasm');
    const wasmBuf = await wasmResp.arrayBuffer();
    const hashBuf = await crypto.subtle.digest('SHA-256', wasmBuf);
    const hash = Array.from(new Uint8Array(hashBuf)).slice(0, 4).map((b) => b.toString(16).padStart(2, '0')).join('');
    console.info(`[wasmBridge] BAOAB kernel loaded ✅ wasm-sha256-prefix=${hash}`);
  } catch (e) {
    console.error('[wasmBridge] Wasm failed to load — simulation unavailable:', e.message);
  }
}

export const wasmReady = () => _ready;

/**
 * Run one frame of BAOAB integration (6 × 0.25 fs substeps) via Wasm.
 * Writes positions and velocities back to SimState atoms.
 */
export function stepPhysicsWasm() {
  if (!_ready) return false;

  const atoms = SimState.atoms;
  const bonds = SimState.bonds;
  const na = atoms.length;
  if (na === 0) return true;

  const atomBuf = new Float64Array(na * ATOM_STRIDE);
  for (let i = 0; i < na; i++) {
    const a = atoms[i];
    const el = ELEMENTS[a.symbol];
    const b = i * ATOM_STRIDE;
    atomBuf[b + 0] = a.x;
    atomBuf[b + 1] = a.y;
    atomBuf[b + 2] = a.vx;
    atomBuf[b + 3] = a.vy;
    atomBuf[b + 4] = 0; atomBuf[b + 5] = 0; // fx fy
    atomBuf[b + 6] = a.mass;
    atomBuf[b + 7] = a.charge;
    atomBuf[b + 8] = el.uffD1 ?? 0.1;
    atomBuf[b + 9] = el.uffX1 ?? 150;
    // t_eff: smoothly blend from atom's KE temp → bathTemp over coast window.
    // At coast=FRAMES: t_eff = KE_temp (thermostat neutral, preserves velocity).
    // At coast=0: t_eff = bathTemp (full re-equilibration).
    // Linear blend avoids the hard cliff that caused sudden deceleration.
    const coast = _throwCoast.get(a.id) ?? 0;
    if (coast > 0) {
      const frac = coast / THROW_COAST_FRAMES;
      const v2 = a.vx * a.vx + a.vy * a.vy;
      const tKE = (v2 * a.mass) / (2 * 0.0083144626);
      atomBuf[b + 10] = SimState.bathTemp + frac * (tKE - SimState.bathTemp);
    } else {
      atomBuf[b + 10] = SimState.bathTemp;
    }
  }

  const idToIdx = new Map(atoms.map((a, i) => [a.id, i]));
  const angleBuf = _buildAngleBuf(atoms, bonds, idToIdx);

  const bondBuf = new Float64Array(bonds.length * BOND_STRIDE);
  for (let i = 0; i < bonds.length; i++) {
    const bd = bonds[i];
    const b = i * BOND_STRIDE;
    bondBuf[b + 0] = idToIdx.get(bd.a) ?? 0;
    bondBuf[b + 1] = idToIdx.get(bd.b) ?? 0;
    bondBuf[b + 2] = bd.De ?? 400;
    bondBuf[b + 3] = bd.r0_pm ?? bd.eqDist ?? 150;
    bondBuf[b + 4] = bd.alpha ?? 1.8;
  }

  const result = _wasm.baoab_step(
    atomBuf,
    bondBuf,
    angleBuf,
    na,
    SimState.bathTemp,
    SimState.morseScale ?? 1.0,
    BigInt(_frameCount++),
  );

  physicsDebugFrame(atoms, bonds, result, idToIdx, SimState.bathTemp);

  for (let i = 0; i < na; i++) {
    const a = atoms[i];
    if (a.id === SimState.draggingAtomId) continue;
    const b = i * ATOM_STRIDE;
    a.x  = result[b + 0];
    a.y  = result[b + 1];
    a.vx = result[b + 2];
    a.vy = result[b + 3];
    // Decrement coast counter
    const rem = _throwCoast.get(a.id);
    if (rem !== undefined) {
      if (rem <= 1) _throwCoast.delete(a.id);
      else _throwCoast.set(a.id, rem - 1);
    }
  }

  return true;
}

/** Register atom ids as freshly thrown — suspends thermostat for THROW_COAST_FRAMES. */
export function registerThrow(ids) {
  for (const id of ids) _throwCoast.set(id, THROW_COAST_FRAMES);
}
