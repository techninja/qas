/**
 * Atom and bond objects built from Sim_Worker snapshots (split from wasmBridge.js).
 * @module sim/wasmBridgeEntities
 */

import { getBondParams, computePaulingIonicPercent } from '#data/bondHelpers.js';
import { KERNEL_SYMBOLS } from '#sim/simCoreReads.js';
import { bridge } from '#sim/wasmBridgeState.js';

/** Atomic number by symbol, in kernel element order. */
const ZOF = {
  H: 1,
  C: 6,
  N: 7,
  O: 8,
  F: 9,
  Na: 11,
  Mg: 12,
  P: 15,
  S: 16,
  Cl: 17,
  Ar: 18,
  K: 19,
  Ca: 20,
  Fe: 26,
  Br: 35,
  I: 53,
  He: 2,
  Li: 3,
  Be: 4,
  B: 5,
  Ne: 10,
};

/**
 * Atom object for a new id in a snapshot: a scene or page atom, or one the
 * kernel made from a stopped proton or α (subatomic task 3.21, an H⁺ or a
 * He²⁺, whose id the worker gave it). `el` is the kernel element index, so
 * He and the other rows past the 16 of `elementTable.js` are named too.
 */
export function newAtom(id, el, mass, charge) {
  // Like the pre-worker scene mirror there is no `electrons` field, so scene
  // atoms keep their look (drawAtom draws orbital splats only when
  // electrons > 0) and their render cost. `neutrons` feeds the inspector.
  const symbol = KERNEL_SYMBOLS[el] ?? '?';
  return {
    id,
    symbol,
    mass,
    charge,
    neutrons: Math.max(0, Math.round(mass) - (ZOF[symbol] ?? 1)),
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    phase: Math.random() * Math.PI * 2,
    cooldown: 0,
    wasmSlot: -1,
  };
}

/** Cached (or new) bond object for a snapshot bond, with its "a-b" key. */
export function bondFor(a, b, De, r0, alpha, byId) {
  const key = a < b ? `${a}-${b}` : `${b}-${a}`;
  let bd = bridge.bondCache.get(key);
  if (!bd) {
    const A = byId.get(a),
      B = byId.get(b);
    const p = A && B ? getBondParams(A.symbol, B.symbol) : { r0 };
    bd = {
      a,
      b,
      De,
      r0_pm: r0,
      alpha,
      eqDist: p.r0 ?? r0,
      ionicPct: A && B ? computePaulingIonicPercent(A.symbol, B.symbol) : 0,
    };
  }
  return [key, bd];
}
