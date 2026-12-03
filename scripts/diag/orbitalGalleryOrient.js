/**
 * Fixed tilt of the Orbital_Gallery molecules (canvas-first-ui task 21.6), pure.
 *
 * The ortho view looks down world z, so a molecule lying in the screen plane
 * hides lobes behind each other (water's two lone pairs, the lone pair on
 * NH₃'s axis). Like the task 21.3 and 21.5 close-ups, each molecule is turned
 * once by R = Ry(b)·Rx(a) about its centroid. R comes from a fixed grid
 * search (a, b in ±TILT_RANGE° by TILT_STEP°): for every hybridized atom,
 * its σ and lone-pair lobe directions, placed by the renderer's own VSEPR
 * code (`lobeDirections`, the bond graph's Lewis orders as `sceneBonding`
 * reads them), must each project at least MIN_PROJECTED long, and the
 * smallest screen angle between any two of one atom's lobes is maximised.
 * Ties go to the smaller |a| + |b|, so a molecule that already shows its
 * lobes (or has none, like H₂) keeps its orientation.
 * @module scripts/diag/orbitalGalleryOrient
 */
import { ELEMENTS } from '#data/elements.js';
import { bondOrders, hybridization } from '#sim/splat/splatHybrid.js';
import { lobeDirections } from '#sim/splat/splatHybridFrame.js';

/** @typedef {import('./orbitalGallerySubjects.js').Molecule} Molecule */

const D2R = Math.PI / 180;
/** Shortest projected length (of 1) a lobe direction may have on screen. */
export const MIN_PROJECTED = 0.6;
/** Search range and step of both tilt angles, degrees. */
export const TILT_RANGE = 80;
export const TILT_STEP = 2.5;
/** Score difference treated as a tie, degrees. */
const TIE = 1e-6;

/** Row-major R = Ry(b)·Rx(a), angles in degrees. @param {number} a @param {number} b */
export function tilt(a, b) {
  const [ca, sa] = [Math.cos(a * D2R), Math.sin(a * D2R)];
  const [cb, sb] = [Math.cos(b * D2R), Math.sin(b * D2R)];
  return [cb, sb * sa, sb * ca, 0, ca, -sa, -sb, cb * sa, cb * ca];
}

/** R·v. @param {number[]} R @param {number[]} v */
export const turn = (R, v) =>
  [0, 1, 2].map((r) => R[3 * r] * v[0] + R[3 * r + 1] * v[1] + R[3 * r + 2] * v[2]);

/** Centroid of the atoms' positions, pm. @param {Molecule} mol */
export function centroid(mol) {
  const n = mol.atoms.length || 1;
  return [0, 1, 2].map((k) => mol.atoms.reduce((t, a) => t + a.pos[k], 0) / n);
}

/**
 * The molecule turned by R about its centroid, with the centroid moved to `centre`.
 * @param {Molecule} mol @param {number[]} R @param {readonly number[]} centre
 * @returns {Molecule}
 */
export function place(mol, R, centre) {
  const c = centroid(mol);
  const atoms = mol.atoms.map((a) => {
    const p = turn(
      R,
      [0, 1, 2].map((k) => a.pos[k] - c[k]),
    );
    return { ...a, pos: p.map((v, k) => v + centre[k]) };
  });
  return { atoms, bonds: mol.bonds };
}

/**
 * Per hybridized atom, its unit σ and lone-pair (and radical) lobe directions.
 * @param {Molecule} mol @returns {number[][][]}
 */
export function lobeDirs(mol) {
  const { atoms } = mol;
  /** @type {number[][]} */
  const nb = atoms.map(() => []);
  for (const { a, b } of mol.bonds) {
    nb[a].push(b);
    nb[b].push(a);
  }
  const Z = atoms.map((x) => ELEMENTS[x.sym].Z);
  const ord = bondOrders(Z, nb);
  const delta = (/** @type {number} */ k, /** @type {number} */ j) =>
    [0, 1, 2].map((c) => atoms[j].pos[c] - atoms[k].pos[c]);
  return nb.flatMap((ns, k) => {
    const h = ns.length ? hybridization(Z[k], ord[k]) : null;
    if (!h) return [];
    const far = ns.length === 1 ? nb[ns[0]].find((x) => x !== k) : undefined;
    const ref = far === undefined ? null : delta(ns[0], far);
    const L = lobeDirections(
      h,
      ns.map((j) => delta(k, j)),
      ref,
    );
    return [[...L.sigma, ...L.lone]];
  });
}

/**
 * Smallest screen angle (degrees) between two lobes of one atom; −1 when a
 * lobe projects shorter than MIN_PROJECTED; null when no atom has two lobes.
 * @param {number[][][]} sets  `lobeDirs`
 */
export function screenScore(sets) {
  let s = Infinity;
  for (const dirs of sets) {
    if (dirs.length < 2) continue;
    if (dirs.some((v) => Math.hypot(v[0], v[1]) < MIN_PROJECTED)) return -1;
    const ang = dirs.map((v) => Math.atan2(v[1], v[0])).sort((x, y) => x - y);
    ang.forEach((t, i) => {
      const next = i + 1 < ang.length ? ang[i + 1] : ang[0] + 2 * Math.PI;
      s = Math.min(s, (next - t) / D2R);
    });
  }
  return s === Infinity ? null : s;
}

/**
 * The gallery tilt of a molecule: the grid-search best (a, b), its score
 * (`screenScore` of the turned molecule; null with nothing to score) and R.
 * @param {Molecule} mol @param {{ range?: number, step?: number }} [o]
 */
export function bestTilt(mol, { range = TILT_RANGE, step = TILT_STEP } = {}) {
  let top = { a: 0, b: 0, score: screenScore(lobeDirs(mol)) };
  if (top.score !== null) {
    const steps = Math.round((2 * range) / step);
    for (let i = 0; i <= steps; i++)
      for (let j = 0; j <= steps; j++) {
        const [a, b] = [-range + i * step, -range + j * step];
        const s = /** @type {number} */ (screenScore(lobeDirs(place(mol, tilt(a, b), [0, 0, 0]))));
        const t = /** @type {number} */ (top.score);
        const smaller = Math.abs(a) + Math.abs(b) < Math.abs(top.a) + Math.abs(top.b);
        if (s > t + TIE || (s > t - TIE && smaller)) top = { a, b, score: s };
      }
  }
  return { ...top, R: tilt(top.a, top.b) };
}
