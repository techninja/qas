/**
 * Pure Realism_Metric functions over Matrix_Row detail items (design §9,
 * Req 19–21). Geometry lives here. The RDF (`metricsRdf.js`), diffusion
 * (`metricsDiffusion.js`), and statistics, scoring, the accept/keep rule, and
 * the `BOND_TABLE` audit formulas (`metricsStats.js`) are re-exported, so
 * callers import one module.
 *
 * Atoms are `{ i, el, x, y, z }` in pm, wrapped into the periodic box; `box`
 * is `[W, H, D]` in pm (a 0 or missing length means "not periodic").
 * Distances use the minimum image, which only depends on differences, so the
 * box origin (z centred on 0, x and y in [0, W) and [0, H)) does not matter.
 * @module scripts/validate/metrics
 */
export * from './metricsStats.js';
/** @typedef {{ i: number, el: string, x: number, y: number, z: number }} Atom */
/** @typedef {[number, number, number] | number[] | null} Box */
/** @typedef {{ i: number, j: number, pair?: string }} Bond */

/** Kernel frame length in fs: DT = 0.25 fs × N_SUB = 6 substeps (`wasm-kernel/src/physics/types.rs`). */
export const FRAME_FS = 0.25 * 6;
/** 1 pm²/fs = 1e-24 m² / 1e-15 s = 1e-9 m²/s. */
export const PM2_PER_FS_TO_M2_PER_S = 1e-9;

/** Minimum-image component of `v` for period `l` (identity when `l` is not positive). */
const wrap = (/** @type {number} */ v, /** @type {number} */ l) =>
  l > 0 ? v - l * Math.round(v / l) : v;
/** Minimum-image displacement b − a. @param {Atom} a @param {Atom} b @param {Box} [box] */
export function micVec(a, b, box = null) {
  const [w, h, d] = box ?? [0, 0, 0];
  return [wrap(b.x - a.x, w), wrap(b.y - a.y, h), wrap(b.z - a.z, d)];
}
/** Minimum-image distance between atoms `a` and `b` in `box` (no wrap without a box). */
export function micDist(a, b, box = null) {
  return Math.hypot(...micVec(a, b, box));
}
/** Mean nearest-neighbour distance among `atoms` of element `el`; null if fewer than 2. */
export function meanNearest(atoms, el, box = null) {
  const xs = atoms.filter((a) => a.el === el);
  if (xs.length < 2) return null;
  let sum = 0;
  for (const a of xs) sum += Math.min(...xs.filter((b) => b !== a).map((b) => micDist(a, b, box)));
  return sum / xs.length;
}
/** Mean over `elA` atoms of the distance to the nearest `elB` atom; null if either is missing. */
export function meanPairDist(atoms, elA, elB, box = null) {
  const as = atoms.filter((a) => a.el === elA),
    bs = atoms.filter((b) => b.el === elB);
  if (!as.length || !bs.length) return null;
  return as.reduce((s, a) => s + Math.min(...bs.map((b) => micDist(a, b, box))), 0) / as.length;
}

/** Mean, sample standard deviation, and count of `xs`; null mean/sd when empty. @param {number[]} xs */
export function stats(xs) {
  const n = xs.length;
  if (!n) return { mean: null, sd: null, n: 0 };
  const mean = xs.reduce((s, x) => s + x, 0) / n;
  const sd = n > 1 ? Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1)) : 0;
  return { mean, sd, n };
}
/** Neighbour lists from `bonds`, keyed by atom id. @param {Bond[]} bonds */
const neighbours = (bonds) => {
  /** @type {Map<number, number[]>} */
  const m = new Map();
  for (const { i, j } of bonds ?? []) {
    m.set(i, [...(m.get(i) ?? []), j]);
    m.set(j, [...(m.get(j) ?? []), i]);
  }
  return m;
};
/** Lengths (pm) of bonds between elements `elA` and `elB` (either order). @param {Atom[]} atoms @param {Bond[]} bonds */
export function bondLengths(atoms, bonds, elA, elB, box = null) {
  const by = new Map(atoms.map((a) => [a.i, a]));
  const out = [];
  for (const { i, j } of bonds ?? []) {
    const a = by.get(i),
      b = by.get(j);
    if (a && b && ((a.el === elA && b.el === elB) || (a.el === elB && b.el === elA)))
      out.push(micDist(a, b, box));
  }
  return out;
}
/**
 * Angles (degrees) end–centre–end for every `centerEl` atom and every pair of
 * its bonded `endEl` neighbours, e.g. H–O–H with ('O', 'H').
 * @param {Atom[]} atoms @param {Bond[]} bonds @param {string} centerEl @param {string} endEl @param {Box} [box]
 */
export function bondAngles(atoms, bonds, centerEl, endEl, box = null) {
  const by = new Map(atoms.map((a) => [a.i, a]));
  const nb = neighbours(bonds);
  const out = [];
  for (const c of atoms) {
    if (c.el !== centerEl) continue;
    const ends = (nb.get(c.i) ?? []).map((k) => by.get(k)).filter((a) => a && a.el === endEl);
    for (let p = 0; p < ends.length; p++)
      for (let q = p + 1; q < ends.length; q++) {
        const u = micVec(c, /** @type {Atom} */ (ends[p]), box),
          v = micVec(c, /** @type {Atom} */ (ends[q]), box);
        const cos =
          (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v));
        out.push((Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI);
      }
  }
  return out;
}

export { rdf, rdfFirstPeak } from './metricsRdf.js';
export { unwrap, msd, diffusionFromMsd, diffusionInitFinal } from './metricsDiffusion.js';
