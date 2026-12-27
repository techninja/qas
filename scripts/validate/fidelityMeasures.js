/**
 * Fidelity_Report trajectory measurements: Ar–Ar potential of mean force,
 * in-plane speed distribution and per-element temperature (split from
 * fidelityMetrics.js). Pure.
 * @module scripts/validate/fidelityMeasures
 */
import { parseAtoms } from './parse.js';
import { ksTwoSample, rdf } from './metrics.js';
import { ARGON, BOXES, MASS, R_KJ, VEL, meanOf, ok } from './fidelityScenes.js';

/** @typedef {Record<string, any>} Row */

/**
 * Ar–Ar potential of mean force from the `argon` finals: r_e and well depth.
 * Pair counts c_k and ideal-gas counts n_k (so g_k = c_k/n_k) are pooled over
 * 3 bins; a bin is significant when g − 1 > 3·√c/n (Poisson). The well is the
 * highest g in the first contiguous run of significant bins at r ≥ rMin:
 * r_e = its bin centre, depth = RT·ln g. With no significant bin the pair is
 * not bound at this resolution: `rE` is null and `depth` is 0. T is the
 * cells' measured mean kinetic temperature (`t_mean_k`), else the bath.
 * @param {Row[]} rows @returns {{ rE: number | null, depth: number } | null}
 */
export function argonPmf(rows) {
  const rs = ok(rows, 'argon').filter((r) => r.atoms?.final);
  if (!rs.length) return null;
  const tm = rs.map((r) => Number(r.t_mean_k)).filter((t) => Number.isFinite(t) && t > 0);
  const T = tm.length ? meanOf(tm) : Number(rs[0].bath ?? ARGON.bath),
    bx = BOXES.argon_cluster,
    vol = bx[0] * bx[1] * bx[2];
  const nBins = Math.floor(ARGON.rMax / ARGON.dr),
    c = new Array(nBins).fill(0),
    n = new Array(nBins).fill(0);
  for (const r of rs) {
    const ar = r.atoms.final.filter((a) => a.el === 'Ar'),
      rho = (ar.length - 1) / vol;
    for (let k = 0; k < nBins; k++)
      n[k] +=
        ar.length * rho * ((4 * Math.PI) / 3) * (((k + 1) * ARGON.dr) ** 3 - (k * ARGON.dr) ** 3);
    const g = rdf([ar], 'Ar', 'Ar', /** @type {[number, number, number]} */ (bx), {
      dr: ARGON.dr,
      rMax: ARGON.rMax,
    }).g;
    const norm = ar.length * rho;
    for (let k = 0; k < nBins; k++)
      c[k] += g[k] * norm * ((4 * Math.PI) / 3) * (((k + 1) * ARGON.dr) ** 3 - (k * ARGON.dr) ** 3);
  }
  let best = null;
  for (let k = 1; k < nBins - 1; k++) {
    const rk = (k + 0.5) * ARGON.dr;
    if (rk < ARGON.rMin) continue;
    const cs = c[k - 1] + c[k] + c[k + 1],
      ns = n[k - 1] + n[k] + n[k + 1],
      g = cs / ns;
    if (g - 1 > (3 * Math.sqrt(cs)) / ns) {
      if (!best || g > best.g) best = { g, r: rk };
    } else if (best) break;
  }
  return best ? { rE: best.r, depth: R_KJ * T * Math.log(best.g) } : { rE: null, depth: 0 };
}
/** Rayleigh quantiles (k + 0.5)/n for σ: the in-plane MB reference sample. */
export const rayleighSample = (/** @type {number} */ sigma, /** @type {number} */ n) =>
  Array.from({ length: n }, (_, k) => sigma * Math.sqrt(-2 * Math.log(1 - (k + 0.5) / n)));
/** In-plane speeds (pm/fs) of element `el` from the `vel` row's `--atoms` lines. @param {Row[]} rows @param {string} el */
export function speeds(rows, el) {
  const row = ok(rows, 'vel')[0];
  if (!row?.output?.stderr) return [];
  return parseAtoms(row.output.stderr)
    .filter((a) => a.sym === el && a.frame >= VEL.from && a.frame % VEL.every === 0)
    .map((a) => Math.hypot(a.vx, a.vy));
}
/** Kinetic temperature (K) of element `el` from its in-plane speeds. */
export function elementTemp(rows, el) {
  const v = speeds(rows, el);
  return v.length ? (MASS[el] * meanOf(v.map((x) => x * x))) / (2 * R_KJ) : null;
}
/** KS D of the in-plane speeds of `el` against the Rayleigh law at the bath temperature. */
export function speedKs(rows, el) {
  const v = speeds(rows, el);
  return v.length
    ? ksTwoSample(v, rayleighSample(Math.sqrt((R_KJ * VEL.bath) / MASS[el]), v.length)).D
    : null;
}
