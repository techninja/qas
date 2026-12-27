/**
 * UFF angle triplets from the mirrored bond graph, for `wasm_set_angles`.
 * Stride 8: center id, a id, c id, cos θ0, sin² θ0, kθ, r_BA (pm), r_BC (pm).
 * The Sim_Worker replaces the three ids with kernel slots.
 * @module sim/wasmBridgeAngles
 */
import { ELEMENTS } from '#data/elements.js';

/**
 * @param {{id: number, symbol: string}[]} atoms
 * @param {{a: number, b: number, r0_pm?: number}[]} bonds
 * @returns {number[]}
 */
export function angleTriplets(atoms, bonds) {
  const byId = new Map(atoms.map((a) => [a.id, a]));
  /** @type {Map<number, {a: number, b: number, r0_pm?: number}[]>} */
  const byAtom = new Map();
  for (const bd of bonds) {
    for (const k of [bd.a, bd.b]) {
      if (!byAtom.has(k)) byAtom.set(k, []);
      byAtom.get(k).push(bd);
    }
  }
  const out = [];
  for (const center of atoms) {
    const elB = ELEMENTS[center.symbol];
    if (!elB?.uffTheta0 || elB.maxBonds < 2) continue;
    const cBonds = byAtom.get(center.id) ?? [];
    if (cBonds.length < 2) continue;
    const neighbors = cBonds
      .map((bd) => ({
        atom: byId.get(bd.a === center.id ? bd.b : bd.a),
        r0_A: (bd.r0_pm ?? 150) / 100,
      }))
      .filter((n) => n.atom);
    const theta0 = (elB.uffTheta0 * Math.PI) / 180;
    const cos0 = Math.cos(theta0);
    const sin2 = Math.max(0, 1 - cos0 * cos0);
    for (let i = 0; i < neighbors.length; i++) {
      for (let j = i + 1; j < neighbors.length; j++) {
        const { atom: a, r0_A: rBA } = neighbors[i];
        const { atom: c, r0_A: rBC } = neighbors[j];
        const rAC = Math.sqrt(rBA ** 2 + rBC ** 2 - 2 * rBA * rBC * cos0);
        const beta = 2779.0 / (rBA * rBC);
        const elA = ELEMENTS[a.symbol],
          elC = ELEMENTS[c.symbol];
        const ktheta =
          beta *
          ((elA.uffZStar * elC.uffZStar) / rAC ** 5) *
          (3 * rBA * rBC * sin2 - rAC ** 2 * cos0);
        out.push(center.id, a.id, c.id, cos0, sin2, ktheta, rBA * 100, rBC * 100);
      }
    }
  }
  return out;
}
