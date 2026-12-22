/**
 * Radial distribution functions (design Component 6, Req 19.3, 20.1, 24.6).
 * `rdf` and `rdfFirstPeak` are re-exported by `metrics.js`. Partial_RDFs use
 * the minimum image; the `intermolecular` option drops pairs in the same
 * molecule (g_OH, g_HH of water). Peak position and height come from a
 * parabola through the highest bin of the first peak and its two neighbours;
 * the coordination number integrates 4πρ_B g r² to the first minimum.
 * @module scripts/validate/metricsRdf
 */
import { micDist } from './metrics.js';
import { moleculeIds } from './metricsClusters.js';
/** @typedef {import('./metrics.js').Atom} Atom */
/** @typedef {import('./metrics.js').Bond} Bond */
/** @typedef {{ r: number[], g: number[], dr?: number, rho?: number }} Rdf */
/** Shell volume of bin k with width dr. */
const shell = (/** @type {number} */ k, /** @type {number} */ dr) =>
  ((4 * Math.PI) / 3) * (((k + 1) * dr) ** 3 - (k * dr) ** 3);
/**
 * g_AB(r) with the minimum image, averaged over one frame (`Atom[]`) or
 * several (`Atom[][]`). Bin k covers [k·dr, (k+1)·dr); g = count / (N_A ·
 * ρ_B · shell volume · frames), ρ_B = (N_B − [A = B]) / V. `rMax` defaults to
 * half the shortest box length. With `intermolecular`, pairs in the same
 * molecule (`moleculeIds` of each frame with `bonds`, or `a.mol`) are skipped
 * and ρ_B counts only B atoms of other molecules. `rho` is the mean ρ_B (pm⁻³).
 * @param {Atom[] | Atom[][]} frames @param {string} elA @param {string} elB
 * @param {[number, number, number]} box
 * @param {{ dr?: number, rMax?: number, intermolecular?: boolean, bonds?: Bond[] | null }} [opt]
 * @returns {{ r: number[], g: number[], dr: number, rho: number }}
 */
export function rdf(frames, elA, elB, box, opt = {}) {
  const { dr = 5, rMax = Math.min(...box) / 2, intermolecular = false, bonds = null } = opt;
  const fs = /** @type {Atom[][]} */ (Array.isArray(frames[0]) ? frames : [frames]);
  const nBins = Math.floor(rMax / dr),
    counts = new Array(nBins).fill(0);
  const vol = box[0] * box[1] * box[2];
  let norm = 0,
    nA = 0;
  for (const atoms of fs) {
    const mol = intermolecular ? moleculeIds(atoms, { bonds, box }) : null;
    const as = atoms.filter((a) => a.el === elA),
      bs = atoms.filter((b) => b.el === elB);
    let pairs = 0;
    for (const a of as)
      for (const b of bs) {
        if (a === b || (mol && mol.get(a.i) === mol.get(b.i))) continue;
        pairs++;
        const k = Math.floor(micDist(a, b, box) / dr);
        if (k < nBins) counts[k]++;
      }
    // Same expression as before the intermolecular option, so g is bitwise unchanged without it.
    norm += mol ? pairs / vol : as.length * ((bs.length - (elA === elB ? 1 : 0)) / vol);
    nA += as.length;
  }
  const r = counts.map((_, k) => (k + 0.5) * dr);
  const g = counts.map((c, k) => (norm > 0 ? c / (norm * shell(k, dr)) : 0));
  return { r, g, dr, rho: nA ? norm / nA : 0 };
}
/** First index of the first contiguous run of bins with g > level, or -1. */
const firstRun = (/** @type {number[]} */ g, /** @type {number} */ level) =>
  g.findIndex((v) => v > level);
/** Index of the highest g in the first run with g > level (first bin on ties), or -1. */
function peakIndex(/** @type {number[]} */ g, level = 1) {
  let k = firstRun(g, level);
  if (k < 0) return -1;
  let best = k;
  for (; k < g.length && g[k] > level; k++) if (g[k] > g[best]) best = k;
  return best;
}
/**
 * First-peak position: bin centre of the highest g in the first contiguous run
 * of bins with g > `level` (default 1), first bin on ties. Later shells can
 * be taller (a simple cubic lattice's √2·a shell is), so the global maximum is
 * not used. Null if g never exceeds `level`.
 * @param {Rdf} rdfOut
 */
export function rdfFirstPeak({ r, g }, level = 1) {
  const k = peakIndex(g, level);
  return k < 0 ? null : r[k];
}
/**
 * First peak by a parabola through the peak bin and its two neighbours:
 * `{ r, g }` at the vertex (pm, height). Falls back to the bin itself at the
 * edges or when the three points are not concave. Null without a peak.
 * @param {Rdf} rdfOut
 */
export function rdfPeakFit({ r, g }, level = 1) {
  const k = peakIndex(g, level);
  if (k < 0) return null;
  if (k === 0 || k === g.length - 1) return { r: r[k], g: g[k] };
  const [y0, y1, y2] = [g[k - 1], g[k], g[k + 1]],
    h = r[k + 1] - r[k];
  const den = y0 - 2 * y1 + y2;
  if (!(den < 0)) return { r: r[k], g: y1 };
  const x = (0.5 * (y0 - y2)) / den;
  return { r: r[k] + x * h, g: y1 - 0.25 * (y0 - y2) * x };
}
/**
 * First minimum after the first peak: the lowest g (first bin on ties) in
 * the first run of bins with g < `level` after the peak. `{ r, g, k }` (bin
 * index k) or null when g does not drop below `level` after the peak.
 * @param {Rdf} rdfOut
 */
export function rdfFirstMin({ r, g }, level = 1) {
  let k = peakIndex(g, level);
  if (k < 0) return null;
  while (k < g.length && g[k] >= level) k++;
  if (k >= g.length) return null;
  let best = k;
  for (; k < g.length && g[k] < level; k++) if (g[k] < g[best]) best = k;
  return { r: r[best], g: g[best], k: best };
}
/**
 * Coordination number n_AB(rCut) = Σ_k ρ_B g_k · shell_k over bins whose
 * upper edge is ≤ rCut (the exact mean neighbour count in those bins), with
 * `rCut` defaulting to the upper edge of the first-minimum bin.
 * @param {{ r: number[], g: number[], dr: number, rho: number }} rdfOut @param {number} [rCut]
 */
export function coordinationNumber(rdfOut, rCut) {
  const { g, dr, rho } = rdfOut;
  const m = rdfFirstMin(rdfOut);
  const cut = rCut ?? (m ? (m.k + 1) * dr : null);
  if (cut === null) return null;
  let n = 0;
  for (let k = 0; k < g.length && (k + 1) * dr <= cut + 1e-9; k++) n += rho * g[k] * shell(k, dr);
  return n;
}
/**
 * Partial_RDF summary for one element pair with 2 pm bins (design default):
 * fitted first peak, first minimum, and coordination number to it.
 * @param {Atom[] | Atom[][]} frames @param {string} elA @param {string} elB
 * @param {[number, number, number]} box @param {Parameters<typeof rdf>[4]} [opt]
 */
export function partialRdf(frames, elA, elB, box, opt = {}) {
  const out = rdf(frames, elA, elB, box, { dr: 2, ...opt });
  const peak = rdfPeakFit(out),
    min = rdfFirstMin(out);
  return { ...out, peak, min, cn: coordinationNumber(out) };
}
/**
 * Water Partial_RDFs: g_OO (all pairs), and intermolecular g_OH and g_HH.
 * @param {Atom[] | Atom[][]} frames @param {[number, number, number]} box @param {{ bonds?: Bond[] | null, dr?: number }} [opt]
 */
export function waterRdfs(frames, box, opt = {}) {
  return {
    OO: partialRdf(frames, 'O', 'O', box, opt),
    OH: partialRdf(frames, 'O', 'H', box, { ...opt, intermolecular: true }),
    HH: partialRdf(frames, 'H', 'H', box, { ...opt, intermolecular: true }),
  };
}
