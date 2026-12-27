/**
 * Bond formation gate — EHT energy check when atoms come within covalent range.
 * All forces are handled by the Wasm BAOAB kernel.
 * @module sim/physicsPairs
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { canAtomBond } from '#sim/atomManager.js';
import { createBond } from '#sim/bondManager.js';
import { computePairEnergy } from '#sim/ehtSolver.js';
import { logBondEvent } from '#sim/physicsDebug.js';

const _atomRefE = (sym) => -ELEMENTS[sym].IP;

/**
 * Check if two atoms should form a bond this frame.
 * Called after Wasm integration — LJ attraction brings atoms close,
 * EHT energy gate decides if a bond snaps.
 * @returns {boolean} true if a bond was created
 */
export function checkBondFormation(a, b) {
  if (
    SimState.bonds.some(
      (bd) => (bd.a === a.id && bd.b === b.id) || (bd.a === b.id && bd.b === a.id),
    )
  )
    return false;

  const elA = ELEMENTS[a.symbol],
    elB = ELEMENTS[b.symbol];
  if (elA.maxBonds === 0 || elB.maxBonds === 0) return false;
  if (!canAtomBond(a, b) || !canAtomBond(b, a)) return false;
  if (a.cooldown > 0 || b.cooldown > 0) return false;

  const dx = b.x - a.x,
    dy = b.y - a.y,
    dz = (b.z ?? 0) - (a.z ?? 0);
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

  // Ionic pairs (opposite charges) get a wider capture radius — Coulomb pulls
  // them together but they need to get within bonding range to snap.
  // Ionic capture only for genuinely ionic pairs (NaCl-type, ionic% >= 50).
  // Polar covalent bonds (H-O, H-F) use normal covalent cap — they get charges
  // assigned on break but should recombine at covalent distances, not 4x.
  const ionicPct = (1 - Math.exp(-0.25 * Math.pow(Math.abs(elA.chi - elB.chi), 2))) * 100;
  const ionicCapture = a.charge * b.charge < 0 && ionicPct >= 50;
  const cap = (elA.covRadius + elB.covRadius) * (ionicCapture ? 4.0 : 1.3);

  if (dist > cap) return false;

  // Within covalent range — log regardless of EHT outcome
  const label = `${a.symbol}${a.id}-${b.symbol}${b.id}`;
  const eRef = _atomRefE(a.symbol) + _atomRefE(b.symbol);
  const dE = computePairEnergy(a, b) - eRef;
  if (dE < -0.5) {
    logBondEvent('formed', label, `dE=${dE.toFixed(2)} eV, dist=${dist.toFixed(0)}pm`);
    createBond(a, b, false);
    return true;
  }
  logBondEvent(
    'rejected',
    label,
    `dE=${dE.toFixed(2)} eV >= -0.5, dist=${dist.toFixed(0)}pm, cap=${cap.toFixed(0)}pm`,
  );
  return false;
}
