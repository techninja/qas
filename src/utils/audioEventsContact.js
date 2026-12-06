/**
 * Contact_Partner geometry for the collision clicks (design §26, Req 33.17,
 * 33.18). Two atoms of different fragments are in contact when their
 * minimum-image separation is within CONTACT_K·(σ_a + σ_b)/2, where σ is the
 * element's van der Waals `sigma` (pm, the kernel `lj_sig` column, mixed as
 * the kernel mixes it). For every pair of kicked fragments in contact,
 * `contactPairs` gives the closest atom pair (closest relative to its
 * contact distance): the separation axis and the contact point (the
 * minimum-image midpoint). The kicked atoms are binned in a periodic grid of
 * cells at least one reach wide, so the search stays near-linear in a crowd.
 * @module utils/audioEventsContact
 */
import { ELEMENTS } from '#data/elements.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { mic } from '#sim/renderCull.js';
import { ATOM_STRIDE, ATOM_F } from '#sim/simProtocolLayout.js';

/** Contact distance over the mixed σ: past the LJ minimum (2^⅙·σ ≈ 1.12σ), with room for a frame's travel. */
export const CONTACT_K = 1.5;
/** van der Waals σ (pm) by Snapshot element index (`EL_SYMBOLS` order). */
const SIGMA = EL_SYMBOLS.map((s) => ELEMENTS[s].sigma);
/** σ of an element index outside the table: the largest, so the grid reach still bounds it. */
const SIGMA_MAX = Math.max(...SIGMA);

/** σ (pm) of a Snapshot element index. @param {number} el */
export const sigmaOf = (el) => SIGMA[el] ?? SIGMA_MAX;

/**
 * Contact distance (pm) of two elements: k·(σ_a + σ_b)/2.
 * @param {number} elA @param {number} elB @param {number} [k]
 */
export const contactDistance = (elA, elB, k = CONTACT_K) => (k * (sigmaOf(elA) + sigmaOf(elB))) / 2;

/**
 * One contact: atom record indices `a` (on the lower fragment root's side)
 * and `b`, the unit separation axis `n` from a to b, the contact point, and
 * the separation over the contact distance (≤ 1).
 * @typedef {{ a: number, b: number, n: number[], x: number, y: number, z: number, ratio: number }} Contact
 */

/** Per-axis grid: n cells of width w (n 1: one cell; n 0: no wrap). @param {number[]} box @param {number} reach */
function axes(box, reach) {
  return [0, 1, 2].map((d) => {
    const L = box[d];
    const n = L > 0 && Number.isFinite(L) ? Math.floor(L / reach) : 0;
    if (n >= 3) return { n, w: L / n };
    return n > 0 ? { n: 1, w: L } : { n: 0, w: reach };
  });
}

/** @param {number} c @param {{ n: number }} a */
const wrap = (c, a) => (a.n ? ((c % a.n) + a.n) % a.n : c);
/** Neighbour cells of cell c on one axis, each once. @param {number} c @param {{ n: number }} a */
const around = (c, a) => (a.n === 1 ? [c] : [c - 1, c, c + 1].map((v) => wrap(v, a)));

/**
 * The closest atom pair of every two kicked fragments in contact, closest
 * first. `root[k]` is atom k's fragment root and `kicked[r]` marks the
 * fragments whose centre-of-mass velocity changed enough to take part.
 * @param {import('#sim/simProtocolDecode.js').Snapshot} snap
 * @param {ArrayLike<number>} root
 * @param {ArrayLike<number>} kicked
 * @param {number} [k]
 * @returns {Contact[]}
 */
export function contactPairs(snap, root, kicked, k = CONTACT_K) {
  const A = snap.atoms;
  const box = snap.box ?? [];
  const grid = axes(box, k * SIGMA_MAX);
  const pos = (/** @type {number} */ i) => {
    const o = i * ATOM_STRIDE + ATOM_F.X;
    return A.subarray(o, o + 3);
  };
  const el = (/** @type {number} */ i) => A[i * ATOM_STRIDE + ATOM_F.EL];
  /** @type {Map<string, number[]>} */
  const cells = new Map();
  /** @type {[number, number[]][]} */
  const kickedAtoms = [];
  for (let i = 0; i < snap.nAtoms; i++) {
    if (!kicked[root[i]]) continue;
    const c = grid.map((a, d) => wrap(Math.floor(pos(i)[d] / a.w), a));
    kickedAtoms.push([i, c]);
    const list = cells.get(c.join());
    if (list) list.push(i);
    else cells.set(c.join(), [i]);
  }
  /** @type {Map<number, Contact>} */
  const best = new Map();
  /** Consider atoms i < j of two fragments. @param {number} i @param {number} j */
  const consider = (i, j) => {
    const [p, q] = [pos(i), pos(j)];
    const v = [0, 1, 2].map((d) => mic(q[d] - p[d], box[d]));
    const r = Math.hypot(v[0], v[1], v[2]);
    const ratio = r / contactDistance(el(i), el(j), k);
    const [a, b, s] = root[i] < root[j] ? [i, j, 1] : [j, i, -1];
    const pair = root[a] * snap.nAtoms + root[b];
    if (!(r > 0 && ratio <= 1) || (best.get(pair)?.ratio ?? Infinity) <= ratio) return;
    const [x, y, z] = [0, 1, 2].map((d) => p[d] + v[d] / 2);
    best.set(pair, { a, b, n: v.map((c) => (s * c) / r), x, y, z, ratio });
  };
  for (const [i, [cx, cy, cz]] of kickedAtoms)
    for (const x of around(cx, grid[0]))
      for (const y of around(cy, grid[1]))
        for (const z of around(cz, grid[2]))
          for (const j of cells.get(`${x},${y},${z}`) ?? [])
            if (j > i && root[j] !== root[i]) consider(i, j);
  return [...best.values()].sort((p, q) => p.ratio - q.ratio);
}
