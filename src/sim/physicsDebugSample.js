/**
 * Physics debug: per-frame angle and kinetic-energy sample (split from physicsDebug.js).
 * @module sim/physicsDebugSample
 */

import { ELEMENTS } from '#data/elements.js';

const KIN_STRIDE = 6; // x y z vx vy vz per atom (from get_atom_kinematics)
export const R_GAS = 0.0083144626;

/**
 * Angles, KE per species, mean |z| and mean KE of one frame.
 * @param {object[]} atoms
 * @param {object[]} bonds
 * @param {Float64Array} outBuf  [x,y,z,vx,vy,vz] per atom in slot order (KIN_STRIDE=6)
 * @param {Map<number,number>} idToIdx  atomId → slot-order index
 * @param {number} bathTemp
 */
export function sampleFrame(atoms, bonds, outBuf, idToIdx, bathTemp) {
  // --- Angles (use x,y,z from outBuf at KIN_STRIDE offsets) ---
  const angles = [];
  for (const center of atoms) {
    const el = ELEMENTS[center.symbol];
    if (!el.uffTheta0 || el.maxBonds < 2) continue;
    const ci = idToIdx.get(center.id);
    if (ci === undefined) continue;
    const cx = outBuf[ci * KIN_STRIDE],
      cy = outBuf[ci * KIN_STRIDE + 1];

    const nbrs = bonds
      .filter((bd) => bd.a === center.id || bd.b === center.id)
      .map((bd) => {
        const nid = bd.a === center.id ? bd.b : bd.a;
        const ni = idToIdx.get(nid);
        if (ni === undefined) return null;
        const nx = outBuf[ni * KIN_STRIDE] - cx;
        const ny = outBuf[ni * KIN_STRIDE + 1] - cy;
        const r = Math.hypot(nx, ny);
        return r > 0 ? { sym: atoms[ni]?.symbol, ux: nx / r, uy: ny / r } : null;
      })
      .filter(Boolean);

    for (let i = 0; i < nbrs.length; i++) {
      for (let j = i + 1; j < nbrs.length; j++) {
        const dot = Math.max(-1, Math.min(1, nbrs[i].ux * nbrs[j].ux + nbrs[i].uy * nbrs[j].uy));
        const deg = (Math.acos(dot) * 180) / Math.PI;
        angles.push({
          label: `${nbrs[i].sym}-${center.symbol}-${nbrs[j].sym}`,
          target: el.uffTheta0,
          actual: +deg.toFixed(1),
          err: +(deg - el.uffTheta0).toFixed(1),
        });
      }
    }
  }

  // --- KE per species + z-drift ---
  const keBySpecies = {};
  let zSumAbs = 0;
  for (let i = 0; i < atoms.length; i++) {
    const b = i * KIN_STRIDE;
    const vx = outBuf[b + 3],
      vy = outBuf[b + 4],
      vz = outBuf[b + 5];
    const ke = 0.5 * atoms[i].mass * (vx * vx + vy * vy + vz * vz);
    const sym = atoms[i].symbol;
    if (!keBySpecies[sym]) keBySpecies[sym] = { sum: 0, n: 0 };
    keBySpecies[sym].sum += ke;
    keBySpecies[sym].n++;
    zSumAbs += Math.abs(outBuf[b + 2]);
  }
  const zMeanAbs = zSumAbs / Math.max(1, atoms.length);

  // --- Total KE ---
  let ke_sum = 0;
  for (let i = 0; i < atoms.length; i++) {
    const b = i * KIN_STRIDE;
    const vx = outBuf[b + 3],
      vy = outBuf[b + 4],
      vz = outBuf[b + 5];
    ke_sum += 0.5 * atoms[i].mass * (vx * vx + vy * vy + vz * vz);
  }
  const ke_mean = +(ke_sum / atoms.length).toFixed(3);
  const ke_target = +(R_GAS * bathTemp).toFixed(3);

  return { angles, keBySpecies, zMeanAbs, ke_mean, ke_target };
}
