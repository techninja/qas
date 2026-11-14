/**
 * Physics step — Verlet integration, Morse potential, thermal dissociation.
 * @module sim/physics
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { getAtomById, getAtomBonds } from '#sim/atomManager.js';
import { breakBond } from '#sim/bondManager.js';
import { applyPairForces } from '#sim/physicsPairs.js';
import { checkAndRunActivatedReactions } from '#sim/reactionRules.js';
import { solveEHT } from '#sim/ehtSolver.js';
import { stepPhysicsWasm, wasmReady } from '#sim/wasmBridge.js';

/** @param {number} width @param {number} height */
export function stepPhysics(width, height) {
  if (SimState.paused) return;
  const tempRatio = SimState.bathTemp / 298;
  const jitter =
    SimState.bathTemp <= 5
      ? 0.0005
      : tempRatio <= 2
        ? tempRatio * 0.05
        : Math.pow(tempRatio, 1.38) * 0.095;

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
    if (atom.id !== SimState.draggingAtomId) {
      const s = 1 / Math.sqrt(Math.max(1, atom.mass));
      atom.vx += (Math.random() - 0.5) * jitter * s;
      atom.vy += (Math.random() - 0.5) * jitter * s;
      atom.vz += (Math.random() - 0.5) * jitter * s * 0.3; // gentler z jitter — keeps molecules near plane
    }
  }

  // Wasm replaces only the O(N²) pair forces (LJ + Coulomb).
  // Bond formation (EHT gate) still runs in JS physicsPairs via the else path.
  if (!wasmReady() || !stepPhysicsWasm(width, height)) {
    outer: for (let i = 0; i < SimState.atoms.length; i++) {
      for (let j = i + 1; j < SimState.atoms.length; j++) {
        if (applyPairForces(SimState.atoms[i], SimState.atoms[j])) continue outer;
      }
    }
  }

  const tensionHud = document.getElementById('tensionHud');
  let showTension = false;
  for (let i = SimState.bonds.length - 1; i >= 0; i--) {
    const bond = SimState.bonds[i],
      a = getAtomById(bond.a),
      b = getAtomById(bond.b);
    if (!a || !b) {
      SimState.bonds.splice(i, 1);
      continue;
    }
    const dx = b.x - a.x,
      dy = b.y - a.y,
      dz = b.z - a.z,
      dist = Math.sqrt(Math.max(1, dx * dx + dy * dy + dz * dz));
    const nx = dx / dist,
      ny = dy / dist,
      nz = dz / dist,
      stretch = dist - bond.eqDist;
    if (SimState.draggingAtomId === a.id || SimState.draggingAtomId === b.id) {
      showTension = true;
      const rPm = Math.round((dist / bond.eqDist) * bond.r0_pm),
        exp = 1 - Math.exp(-0.018 * Math.max(-40, dist - bond.eqDist));
      document.getElementById('tensionReadout').textContent =
        `${a.symbol}–${b.symbol}: r=${rPm}pm | V(r)=${Math.round(bond.De * exp * exp - bond.De)} kJ/mol`;
    }
    let breakChance = 0;
    if (SimState.bathTemp > 3800) breakChance = 0.35;
    else if (SimState.bathTemp > 750) {
      const thr = bond.De * 4.2;
      if (SimState.bathTemp > thr) breakChance = (SimState.bathTemp - thr) / (bond.De * 55);
    }
    if (dist > bond.eqDist * 2.15 || Math.random() < breakChance) {
      breakBond(
        i,
        SimState.bathTemp > 3800
          ? 'Super Plasma'
          : dist > bond.eqDist * 2.15
            ? 'Mechanical Strain'
            : 'Thermal Pyrolysis',
      );
      continue;
    }
    const _a = bond.alpha ?? 1.8,
      _e = Math.exp((-_a * stretch) / bond.eqDist);
    const f = 2 * _a * bond.De * _e * (1 - _e) * SimState.morseScale;
    if (a.id !== SimState.draggingAtomId) {
      a.vx += (nx * f) / Math.max(1, Math.sqrt(a.mass) * 0.6);
      a.vy += (ny * f) / Math.max(1, Math.sqrt(a.mass) * 0.6);
      a.vz += (nz * f) / Math.max(1, Math.sqrt(a.mass) * 0.6);
    }
    if (b.id !== SimState.draggingAtomId) {
      b.vx -= (nx * f) / Math.max(1, Math.sqrt(b.mass) * 0.6);
      b.vy -= (ny * f) / Math.max(1, Math.sqrt(b.mass) * 0.6);
      b.vz -= (nz * f) / Math.max(1, Math.sqrt(b.mass) * 0.6);
    }
  }
  if (tensionHud) tensionHud.classList.toggle('hidden', !showTension);
  if (!SimState.experimentCompleted) checkAndRunActivatedReactions();

  // EHT solver — run every 5 physics steps, per bonded cluster, skip noble gases
  SimState.ehtStep = (SimState.ehtStep + 1) % 5;
  if (SimState.ehtStep === 0 && SimState.bonds.length > 0) {
    // find connected clusters via union-find
    const visited = new Set();
    const clusters = [];
    for (const bond of SimState.bonds) {
      if (visited.has(bond.a) && visited.has(bond.b)) continue;
      // BFS from bond.a
      const cluster = new Set([bond.a]);
      const queue = [bond.a];
      while (queue.length) {
        const id = queue.shift();
        for (const b of SimState.bonds) {
          const other = b.a === id ? b.b : b.b === id ? b.a : null;
          if (other !== null && !cluster.has(other)) {
            cluster.add(other);
            queue.push(other);
          }
        }
      }
      cluster.forEach((id) => visited.add(id));
      clusters.push(cluster);
    }
    // solve EHT on largest cluster (most interesting)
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

  const pad = 42;
  for (const atom of SimState.atoms) {
    if (atom.id === SimState.draggingAtomId) {
      if (SimState.selectedMoleculeIds.size > 1) {
        // steer toward pointer, fall through to Verlet so position actually updates
        atom.vx = (SimState.pointerX - atom.x) * 0.28;
        atom.vy = (SimState.pointerY - atom.y) * 0.28;
      } else {
        atom.x = SimState.pointerX;
        atom.y = SimState.pointerY;
        atom.vx = 0;
        atom.vy = 0;
        continue;
      }
    }
    // drag scales with temperature: near-zero at BEC, loose at high temp
    const drag =
      SimState.bathTemp <= 5
        ? 0.96
        : SimState.bathTemp < 77
          ? 0.975
          : SimState.bathTemp < 298
            ? 0.982
            : SimState.bathTemp > 1500
              ? 0.995
              : 0.988;
    atom.vx *= drag;
    atom.vy *= drag;
    atom.vz *= drag;
    atom.x += atom.vx;
    atom.y += atom.vy;
    atom.z += atom.vz;
    // z soft wall — gentle restoring force toward z=0 (glass slide)
    atom.vz -= atom.z * 0.008;
    if (atom.x < pad) {
      atom.x = pad;
      atom.vx = Math.abs(atom.vx) * 0.8;
    }
    if (atom.x > width - pad) {
      atom.x = width - pad;
      atom.vx = -Math.abs(atom.vx) * 0.8;
    }
    if (atom.y < pad) {
      atom.y = pad;
      atom.vy = Math.abs(atom.vy) * 0.8;
    }
    if (atom.y > height - pad) {
      atom.y = height - pad;
      atom.vy = -Math.abs(atom.vy) * 0.8;
    }
  }
}
