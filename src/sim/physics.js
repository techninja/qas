/**
 * Physics step — delegates integration entirely to Wasm BAOAB kernel.
 * JS handles: phase animation, ionisation state, bond break decisions,
 * bond formation check, EHT, drag, boundary clamping.
 * @module sim/physics
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { getAtomById, getAtomBonds } from '#sim/atomManager.js';
import { breakBond } from '#sim/bondManager.js';
import { checkBondFormation } from '#sim/physicsPairs.js';
import { checkAndRunActivatedReactions } from '#sim/reactionRules.js';
import { solveEHT } from '#sim/ehtSolver.js';
import { stepPhysicsWasm, wasmReady } from '#sim/wasmBridge.js';
import { logBondEvent } from '#sim/physicsDebug.js';

/** @param {number} width @param {number} height */
export function stepPhysics(width, height) {
  if (SimState.paused) return;
  // Ramp bathTemp toward targetBathTemp — prevents thermal shock from instant jumps.
  // alpha=0.05 → 90% of the way there in ~43 frames (0.7s at 60fps).
  SimState.bathTemp += (SimState.targetBathTemp - SimState.bathTemp) * 0.05;
  const widthPm  = width  / SimState.pxPerPm;
  const heightPm = height / SimState.pxPerPm;
  const padPm    = 42     / SimState.pxPerPm;
  const tempRatio = SimState.bathTemp / 298;

  // Phase animation + ionisation — always runs
  for (const atom of SimState.atoms) {
    if (atom.cooldown > 0) atom.cooldown--;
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

  if (!wasmReady()) return; // Wasm not loaded yet — skip frame
  stepPhysicsWasm();

  // Bond formation check (EHT gate)
  outer: for (let i = 0; i < SimState.atoms.length; i++) {
    for (let j = i + 1; j < SimState.atoms.length; j++) {
      if (checkBondFormation(SimState.atoms[i], SimState.atoms[j])) continue outer;
    }
  }

  // Bond breaking
  const tensionHud = document.getElementById('tensionHud');
  let showTension = false;
  const R_GAS = 0.0083144626;
  for (let i = SimState.bonds.length - 1; i >= 0; i--) {
    const bond = SimState.bonds[i];
    const a = getAtomById(bond.a), b = getAtomById(bond.b);
    if (!a || !b) { SimState.bonds.splice(i, 1); continue; }

    const dx = b.x - a.x, dy = b.y - a.y;
    const dist = Math.sqrt(Math.max(1, dx*dx + dy*dy));

    if (SimState.draggingAtomId === a.id || SimState.draggingAtomId === b.id) {
      showTension = true;
      const rPm = Math.round((dist / bond.eqDist) * bond.r0_pm);
      const exp = 1 - Math.exp(-0.018 * Math.max(-40, dist - bond.eqDist));
      document.getElementById('tensionReadout').textContent =
        `${a.symbol}–${b.symbol}: r=${rPm}pm | V(r)=${Math.round(bond.De * exp * exp - bond.De)} kJ/mol`;
    }

    let breakChance = 0;
    if (SimState.bathTemp > 3800) {
      breakChance = 0.35;
    } else {
      const thr = 0.05 * bond.De / R_GAS;
      if (SimState.bathTemp > thr) {
        breakChance = Math.min(0.3, (SimState.bathTemp - thr) / (0.10 * bond.De / R_GAS));
      }
    }
    if (dist > bond.eqDist * 2.15 || Math.random() < breakChance) {
      const reason = SimState.bathTemp > 3800 ? 'Super Plasma'
        : dist > bond.eqDist * 2.15 ? 'Mechanical Strain' : 'Thermal Pyrolysis';
      logBondEvent('broken', `${a.symbol}${bond.a}-${b.symbol}${bond.b}`,
        `T=${Math.round(SimState.bathTemp)}K chance=${breakChance.toFixed(3)} dist=${dist.toFixed(0)}pm eqDist=${bond.eqDist.toFixed(0)}pm`);
      breakBond(i, reason);
    }
  }
  if (tensionHud) tensionHud.classList.toggle('hidden', !showTension);

  if (!SimState.experimentCompleted) checkAndRunActivatedReactions();

  // EHT solver — every 5 steps, largest bonded cluster, skip noble gases
  SimState.ehtStep = (SimState.ehtStep + 1) % 5;
  if (SimState.ehtStep === 0 && SimState.bonds.length > 0) {
    const visited = new Set();
    const clusters = [];
    for (const bond of SimState.bonds) {
      if (visited.has(bond.a) && visited.has(bond.b)) continue;
      const cluster = new Set([bond.a]);
      const queue = [bond.a];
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
        SimState.atomDensity = result.density;
        SimState.orbitalCoeffs = result.coeffs;
        SimState.bondOrders = result.bondOrders;
        SimState.ehtAtomIds = result.atomIds;
      }
    }
  }

  // Drag + boundary
  for (const atom of SimState.atoms) {
    if (atom.id === SimState.draggingAtomId) {
      if (SimState.selectedMoleculeIds.size > 1) {
        atom.vx = (SimState.pointerX - atom.x) * 0.12;
        atom.vy = (SimState.pointerY - atom.y) * 0.12;
      } else {
        atom.x = SimState.pointerX;
        atom.y = SimState.pointerY;
        atom.vx = 0;
        atom.vy = 0;
        continue;
      }
    }
    if (atom.x < padPm)            { atom.x = padPm;            atom.vx =  Math.abs(atom.vx) * 0.8; }
    if (atom.x > widthPm  - padPm) { atom.x = widthPm  - padPm; atom.vx = -Math.abs(atom.vx) * 0.8; }
    if (atom.y < padPm)            { atom.y = padPm;            atom.vy =  Math.abs(atom.vy) * 0.8; }
    if (atom.y > heightPm - padPm) { atom.y = heightPm - padPm; atom.vy = -Math.abs(atom.vy) * 0.8; }
  }
}
