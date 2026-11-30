/**
 * Proton-transfer ion pairs for T47 (design Component 6, Req 25.4).
 *
 * Each H belongs to its nearest heavy atom within `hCut` (default 180 pm,
 * above the N–H 101 pm and H–Cl 127 pm bonds with thermal stretch; an H
 * farther than that from every heavy atom is a free atom). An NH₄⁺ unit is
 * an N with four H; a Cl⁻ is a Cl with no H. Ion pairs are NH₄⁺–Cl⁻ pairs
 * with N···Cl ≤ `rPair` (default 400 pm, the operational contact-pair
 * criterion of T47), matched one to one in order of increasing distance.
 * The fraction is pairs / limiting reagent (min of the N and Cl counts).
 * Clusters are the N and Cl atoms linked at N···Cl, N···N, or Cl···Cl ≤ `rPair`
 * (`distanceClusters` of `metricsClusters.js`), sizes in heavy atoms.
 * Distances use the minimum image.
 * @module scripts/validate/metricsIonPairs
 */
import { micDist } from './metrics.js';
import { distanceClusters } from './metricsClusters.js';
/** @typedef {import('./metrics.js').Atom} Atom */
/** @typedef {import('./metrics.js').Box} Box */
/** Defaults: H attachment cutoff and the N···Cl contact-pair cutoff (pm). */
export const ION_PAIR_DEFAULTS = Object.freeze({ hCut: 180, rPair: 400 });
/**
 * H count per heavy atom id: each H joins its nearest heavy atom within `hCut`.
 * @param {Atom[]} atoms @param {Box} box @param {number} hCut @returns {Map<number, number>}
 */
export function hydrogenCounts(atoms, box, hCut = ION_PAIR_DEFAULTS.hCut) {
  const heavy = atoms.filter((a) => a.el !== 'H');
  const out = new Map(heavy.map((a) => [a.i, 0]));
  for (const h of atoms) {
    if (h.el !== 'H') continue;
    let best = null,
      bd = hCut;
    for (const a of heavy) {
      const d = micDist(h, a, box);
      if (d < bd) [bd, best] = [d, a];
    }
    if (best) out.set(best.i, /** @type {number} */ (out.get(best.i)) + 1);
  }
  return out;
}
/**
 * NH₄⁺–Cl⁻ ion pairs of one frame.
 * @param {Atom[]} atoms @param {Box} box @param {{ hCut?: number, rPair?: number }} [opt]
 */
export function ionPairs(atoms, box, opt = {}) {
  const { hCut, rPair } = { ...ION_PAIR_DEFAULTS, ...opt };
  const nH = hydrogenCounts(atoms, box, hCut);
  const ns = atoms.filter((a) => a.el === 'N'),
    cls = atoms.filter((a) => a.el === 'Cl');
  const nh4 = ns.filter((a) => nH.get(a.i) === 4),
    clm = cls.filter((a) => nH.get(a.i) === 0);
  const cand = nh4
    .flatMap((n) => clm.map((c) => ({ n: n.i, c: c.i, d: micDist(n, c, box) })))
    .filter((p) => p.d <= rPair)
    .sort((x, y) => x.d - y.d || x.n - y.n || x.c - y.c);
  const usedN = new Set(),
    usedC = new Set();
  let pairs = 0;
  for (const p of cand) {
    if (usedN.has(p.n) || usedC.has(p.c)) continue;
    usedN.add(p.n);
    usedC.add(p.c);
    pairs++;
  }
  const limiting = Math.min(ns.length, cls.length);
  const clusters = distanceClusters([...ns, ...cls], box, rPair);
  return {
    pairs,
    nh4: nh4.length,
    clFree: clm.length,
    limiting,
    fraction: limiting ? pairs / limiting : null,
    clusters,
  };
}
