/**
 * Hydrogen bonds by the Luzar–Chandler criterion (Glossary H_Bond, design
 * Component 6, Req 20.4, 20.5, 24.4, 24.5): a donor D–H and an acceptor A in
 * another molecule form an H_Bond when r(D···A) < 350 pm and
 * β = ∠(A···D–H) < 30°, the angle at the donor between the D→H and D→A
 * vectors (Luzar & Chandler, Phys. Rev. Lett. 76, 928 (1996)). Donors and
 * acceptors are O, N, F. Distances and vectors use the minimum image.
 *
 * H_Bond_Count counts each H_Bond once for its donor molecule and once for
 * its acceptor molecule, so the mean per molecule is 2·N_HB / N_mol (the
 * convention of DiStasio 2014 and Zheng 2018). N_mol counts the molecules
 * with at least one O, N, or F atom.
 *
 * Covalent D–H pairs come from `bonds` when given, else each H belongs to
 * its nearest donor-element atom within `hCut` (130 pm).
 * @module scripts/validate/metricsHbond
 */
import { micVec } from './metrics.js';
import { moleculeIds, clusterSizes, H_ATTACH_PM } from './metricsClusters.js';
/** @typedef {import('./metrics.js').Atom} Atom */
/** @typedef {import('./metrics.js').Box} Box */
/** @typedef {import('./metrics.js').Bond} Bond */
/** @typedef {{ bonds?: Bond[] | null, rDA?: number, betaDeg?: number, hCut?: number, elements?: readonly string[] }} HbondOpt */
/** @typedef {{ d: number, h: number, a: number, r: number, beta: number, dMol: number, aMol: number }} Hbond */
/** Luzar–Chandler cutoffs: R(D···A) in pm and β in degrees. */
export const LUZAR_CHANDLER = Object.freeze({ rDA: 350, betaDeg: 30 });
/** Donor and acceptor elements. */
export const HB_ELEMENTS = Object.freeze(['O', 'N', 'F']);
const norm = (/** @type {number[]} */ v) => Math.hypot(v[0], v[1], v[2]);
const dot = (/** @type {number[]} */ u, /** @type {number[]} */ v) =>
  u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
/** Covalent [donor, H] pairs: from bonds, or nearest donor element within hCut. */
function donorPairs(
  /** @type {Atom[]} */ atoms,
  /** @type {Box} */ box,
  /** @type {Required<HbondOpt>} */ o,
) {
  const by = new Map(atoms.map((a) => [a.i, a]));
  const isD = (/** @type {Atom | undefined} */ a) => !!a && o.elements.includes(a.el);
  /** @type {[Atom, Atom][]} */ const out = [];
  if (o.bonds) {
    for (const { i, j } of o.bonds) {
      const a = by.get(i),
        b = by.get(j);
      if (a && b && a.el === 'H' && isD(b)) out.push([b, a]);
      else if (a && b && b.el === 'H' && isD(a)) out.push([a, b]);
    }
    return out;
  }
  const ds = atoms.filter(isD);
  for (const h of atoms) {
    if (h.el !== 'H') continue;
    let best = null,
      bd = o.hCut;
    for (const d of ds) {
      const r = norm(micVec(d, h, box));
      if (r < bd) [bd, best] = [r, d];
    }
    if (best) out.push([best, h]);
  }
  return out;
}
/** Resolved options. @param {HbondOpt} opt @returns {Required<HbondOpt>} */
const resolve = (opt) => ({
  bonds: null,
  hCut: H_ATTACH_PM,
  elements: HB_ELEMENTS,
  ...LUZAR_CHANDLER,
  ...opt,
});
/**
 * Every H_Bond in one frame, in donor-pair then acceptor order.
 * @param {Atom[]} atoms @param {Box} box @param {HbondOpt} [opt] @returns {Hbond[]}
 */
export function hbonds(atoms, box, opt = {}) {
  const o = resolve(opt);
  const mol = moleculeIds(atoms, { bonds: o.bonds, box, hCut: o.hCut });
  const acc = atoms.filter((a) => o.elements.includes(a.el));
  const cosMax = Math.cos((o.betaDeg * Math.PI) / 180);
  /** @type {Hbond[]} */ const out = [];
  for (const [d, h] of donorPairs(atoms, box, o)) {
    const dh = micVec(d, h, box),
      ldh = norm(dh);
    const dMol = /** @type {number} */ (mol.get(d.i));
    for (const a of acc) {
      const aMol = /** @type {number} */ (mol.get(a.i));
      if (a === d || aMol === dMol) continue;
      const da = micVec(d, a, box),
        r = norm(da);
      if (!(r < o.rDA) || r === 0 || ldh === 0) continue;
      const cos = dot(dh, da) / (ldh * r);
      if (!(cos > cosMax)) continue;
      const beta = (Math.acos(Math.min(1, cos)) * 180) / Math.PI;
      out.push({ d: d.i, h: h.i, a: a.i, r, beta, dMol, aMol });
    }
  }
  return out;
}
/** Molecule ids holding at least one donor/acceptor element, ascending. */
const hbMolecules = (
  /** @type {Atom[]} */ atoms,
  /** @type {Map<number, number>} */ mol,
  /** @type {readonly string[]} */ els,
) =>
  [
    ...new Set(
      atoms.filter((a) => els.includes(a.el)).map((a) => /** @type {number} */ (mol.get(a.i))),
    ),
  ].sort((x, y) => x - y);
/**
 * H_Bond_Count of one frame: `mean` = 2·N_HB / N_mol, `perMolecule` (Map
 * molecule id → donor + acceptor count), `nHb`, `nMol`.
 * @param {Atom[]} atoms @param {Box} box @param {HbondOpt} [opt]
 */
export function hbondCount(atoms, box, opt = {}) {
  const o = resolve(opt);
  const mol = moleculeIds(atoms, { bonds: o.bonds, box, hCut: o.hCut });
  const ids = hbMolecules(atoms, mol, o.elements);
  const per = new Map(ids.map((id) => [id, 0]));
  const hb = hbonds(atoms, box, o);
  for (const { dMol, aMol } of hb) {
    per.set(dMol, (per.get(dMol) ?? 0) + 1);
    per.set(aMol, (per.get(aMol) ?? 0) + 1);
  }
  return {
    mean: ids.length ? (2 * hb.length) / ids.length : null,
    perMolecule: per,
    nHb: hb.length,
    nMol: ids.length,
  };
}
/**
 * H-bonded clusters of one frame (Req 20.4, 20.5): molecules with an O, N, or
 * F atom linked by H_Bonds; cluster sizes in molecules, largest first
 * (singletons included). Use with `largestClusterFraction` and
 * `fractionInClusters` from `metricsClusters.js`.
 * @param {Atom[]} atoms @param {Box} box @param {HbondOpt} [opt] @returns {number[]}
 */
export function hbondClusters(atoms, box, opt = {}) {
  const o = resolve(opt);
  const mol = moleculeIds(atoms, { bonds: o.bonds, box, hCut: o.hCut });
  const ids = hbMolecules(atoms, mol, o.elements);
  const at = new Map(ids.map((id, k) => [id, k]));
  const links = hbonds(atoms, box, o).map(
    ({ dMol, aMol }) => /** @type {[number, number]} */ ([at.get(dMol), at.get(aMol)]),
  );
  return clusterSizes(ids.length, links);
}
