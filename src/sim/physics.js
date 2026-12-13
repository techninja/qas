/**
 * Per-animation-frame page update. The Sim_Worker steps the kernel on its
 * own loop; this module only mirrors the newest snapshot (wasmBridge.js),
 * runs the render-only phase/ionisation animation, the reaction watcher on
 * new snapshots, and dispatches the EHT solve to its own worker on a
 * throttle. Nothing here can slow the sim.
 * @module sim/physics
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { getAtomBonds } from '#sim/atomManager.js';
import { checkAndRunActivatedReactions } from '#sim/reactionRules.js';
import { ehtClusters, transitionEdges } from '#sim/ehtSolver.js';
import { stepPhysicsWasm, wasmReady, wasmTransitionFrame, wasmSlotToId } from '#sim/wasmBridge.js';

/** Minimum time between EHT solves (ms). */
const EHT_EVERY_MS = 150;
/** @type {Worker | null} */
let _eht = null;
let _ehtBusy = false;
let _ehtLast = 0;
let _ehtId = 0;

function ehtWorker() {
  if (_eht || typeof Worker === 'undefined') return _eht;
  _eht = new Worker(new URL('./ehtWorker.js', import.meta.url), { type: 'module' });
  _eht.addEventListener('message', (e) => {
    _ehtBusy = false;
    const r = e.data;
    if (r.error || r.id !== _ehtId) return;
    SimState.atomDensity = r.density;
    SimState.orbitalCoeffs = r.coeffs;
    SimState.bondOrders = new Map(r.bondOrders);
    SimState.ehtAtomIds = r.atomIds;
  });
  _eht.addEventListener('error', () => (_ehtBusy = false));
  return _eht;
}

/** Send the largest bonded cluster (≤ 8 non-noble atoms) to the EHT worker. */
function dispatchEht(now) {
  if (_ehtBusy || now - _ehtLast < EHT_EVERY_MS) return;
  const w = ehtWorker();
  if (!w) return;
  const trans = transitionEdges(wasmTransitionFrame(), wasmSlotToId);
  const largest = ehtClusters(SimState.bonds, trans)[0];
  if (!largest) return;
  const atoms = SimState.atoms
    .filter((a) => largest.has(a.id) && ELEMENTS[a.symbol]?.maxBonds > 0)
    .slice(0, 8)
    .map(({ id, symbol, x, y, z }) => ({ id, symbol, x, y, z }));
  if (atoms.length < 2) return;
  _ehtBusy = true;
  _ehtLast = now;
  w.postMessage({ id: ++_ehtId, atoms });
}

/** Render-only phase animation and ionisation display state. */
function animate() {
  const tempRatio = SimState.bathTemp / 298;
  for (const atom of SimState.atoms) {
    atom.phase +=
      (SimState.bathTemp <= 5 ? 0.015 : 0.04 + Math.min(0.28, tempRatio * 0.03)) +
      (1 / Math.sqrt(atom.mass)) * 0.04;
    // An element the page table lacks (the He²⁺ a stopped α becomes, subatomic
    // task 3.21) keeps its charge: its composition is what the page shows.
    const el = ELEMENTS[atom.symbol];
    if (!el) continue;
    if (SimState.bathTemp > 3800 && atom.symbol !== 'Ar') {
      if (atom.charge <= 0) {
        atom.charge = 1;
        atom.electrons = Math.max(0, el.Z - 1);
      }
    } else if (
      SimState.bathTemp < 2800 &&
      atom.symbol !== 'Ar' &&
      getAtomBonds(atom.id).length === 0
    ) {
      if (atom.charge > 0 && atom.symbol !== 'H') {
        atom.charge = 0;
        atom.electrons = el.Z;
      }
    }
  }
}

/**
 * Called once per animation frame. Signature kept for callers; width and
 * height are unused.
 * @param {number} [_width] @param {number} [_height]
 * @returns {boolean} true when a new snapshot was mirrored
 */
export function stepPhysics(_width, _height) {
  if (!wasmReady()) return false;
  const fresh = stepPhysicsWasm();
  if (!SimState.paused) animate();
  // Polls the newest snapshot even when none arrived this frame (sim paused).
  checkAndRunActivatedReactions(fresh);
  if (!fresh) return false;
  dispatchEht(typeof performance !== 'undefined' ? performance.now() : Date.now());
  return true;
}
