/**
 * Physics step — Wasm owns integration, forces, boundary, bond sync.
 * JS handles: phase animation, ionisation state, EHT, reaction watcher.
 * @module sim/physics
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { getAtomBonds } from '#sim/atomManager.js';
import { checkAndRunActivatedReactions } from '#sim/reactionRules.js';
import { solveEHT } from '#sim/ehtSolver.js';
import { stepPhysicsWasm, wasmReady, wasmSpark, wasmInjectEnergy } from '#sim/wasmBridge.js';

/** @param {number} width @param {number} height */
export function stepPhysics(width, height) {
  if (SimState.paused) return;

  const tempRatio = SimState.bathTemp / 298;

  // Phase animation + ionisation — always runs (rendering only, no physics)
  for (const atom of SimState.atoms) {
    atom.phase +=
      (SimState.bathTemp <= 5 ? 0.015 : 0.04 + Math.min(0.28, tempRatio * 0.03)) +
      (1 / Math.sqrt(atom.mass)) * 0.04;
    if (SimState.bathTemp > 3800 && atom.symbol !== 'Ar') {
      if (atom.charge <= 0) {
        atom.charge = 1;
        atom.electrons = Math.max(0, ELEMENTS[atom.symbol].Z - 1);
      }
    } else if (
      SimState.bathTemp < 2800 &&
      atom.symbol !== 'Ar' &&
      getAtomBonds(atom.id).length === 0
    ) {
      if (atom.charge > 0 && atom.symbol !== 'H') {
        atom.charge = 0;
        atom.electrons = ELEMENTS[atom.symbol].Z;
      }
    }
  }

  if (!wasmReady()) return;

  // Pending ignition — fires at the prescribed frame after scene load (Trigger mode)
  if (SimState.pendingIgnition) {
    const ig = SimState.pendingIgnition;
    ig._frame = (ig._frame ?? 0) + 1;
    // Log SimState bath/gamma every frame until ignition so we can catch any overwrite
    if (ig._frame <= (ig.frame ?? 10) + 1) {
      console.log(`[ignition-watch] _frame=${ig._frame} SimState.bathTemp=${SimState.bathTemp} SimState.gamma=${SimState.gamma?.toFixed(4)}`);
    }
    if (ig._frame >= (ig.frame ?? 10)) {
      console.log('[ignition] firing at _frame', ig._frame, '| type:', ig.type, '| mode:', ig.mode, '| el_a:', ig.el_a, '| el_b:', ig.el_b, '| energy_kj:', ig.energy_kj);
      if (ig.type === 'spark') {
        if (ig.mode === 'photon' || ig.mode === 'collision') {
          wasmInjectEnergy(ig.mode, ig.el_a ?? null, ig.el_b ?? null, ig.energy_kj ?? 0);
        } else {
          const canvas = document.getElementById('simCanvas');
          const cx = (canvas?.width  ?? 720) * 0.5 / (SimState.pxPerPm || 0.56);
          const cy = (canvas?.height ?? 460) * 0.5 / (SimState.pxPerPm || 0.56);
          wasmSpark(cx, cy);
        }
      }
      SimState.pendingIgnition = null;
    }
  }

  // Slow-motion scheduler: measure step_frame() wall time, EMA-smooth,
  // drop timeScale so physics runs at budget/actual of real speed.
  const _BUDGET_MS = 12.0;
  const t0 = performance.now();
  stepPhysicsWasm();
  const dt = performance.now() - t0;
  SimState.stepMs = SimState.stepMs * 0.9 + dt * 0.1;
  SimState.timeScale = Math.min(1.0, _BUDGET_MS / Math.max(SimState.stepMs, 0.1));

  if (!SimState.experimentCompleted) checkAndRunActivatedReactions();

  // EHT solver — every 5 steps, largest bonded cluster, skip noble gases
  SimState.ehtStep = (SimState.ehtStep + 1) % 5;
  if (SimState.ehtStep === 0 && SimState.bonds.length > 0) {
    const visited  = new Set();
    const clusters = [];
    for (const bond of SimState.bonds) {
      if (visited.has(bond.a) && visited.has(bond.b)) continue;
      const cluster = new Set([bond.a]);
      const queue   = [bond.a];
      while (queue.length) {
        const id = queue.shift();
        for (const bd of SimState.bonds) {
          const other = bd.a === id ? bd.b : bd.b === id ? bd.a : null;
          if (other !== null && !cluster.has(other)) { cluster.add(other); queue.push(other); }
        }
      }
      cluster.forEach((id) => visited.add(id));
      clusters.push(cluster);
    }
    const largest = clusters.sort((a, b) => b.size - a.size)[0];
    if (largest) {
      const clusterAtoms = SimState.atoms
        .filter((a) => largest.has(a.id) && ELEMENTS[a.symbol].maxBonds > 0)
        .slice(0, 8);
      if (clusterAtoms.length >= 2) {
        const result = solveEHT(clusterAtoms);
        SimState.atomDensity    = result.density;
        SimState.orbitalCoeffs  = result.coeffs;
        SimState.bondOrders     = result.bondOrders;
        SimState.ehtAtomIds     = result.atomIds;
      }
    }
  }
}
