/** Water partial-RDF metrics for Target_Test T67. */
import { coordinationNumber, waterRdfs } from '../metricsRdf.js';
import { parseTraj, trajAtoms } from '../parseDumps.js';
import { T67_BOX, T67_CN_RCUT, T67_EQUIL, T67_INTER_RMAX } from './phaseB2.js';

/**
 * Highest bin of g in [`rMin`, `rMax`), refined by a parabola through it and
 * its neighbours. Null when g is 0 there, or when the highest bin is the
 * first or last bin of the window (g still rising or falling: no maximum
 * inside the first shell).
 * @param {{ r: number[], g: number[] }} rdfOut @param {number} rMin @param {number} rMax
 */
export function peakBelow({ r, g }, rMin, rMax) {
  let k = -1,
    lo = -1,
    hi = -1;
  for (let j = 0; j < r.length && r[j] < rMax; j++) {
    if (r[j] < rMin) continue;
    if (lo < 0) lo = j;
    hi = j;
    if (k < 0 || g[j] > g[k]) k = j;
  }
  if (k < 0 || !(g[k] > 0) || k === lo || k === hi) return null;
  const [y0, y1, y2] = [g[k - 1], g[k], g[k + 1]],
    den = y0 - 2 * y1 + y2;
  if (!(den < 0)) return { r: r[k], g: y1 };
  const x = (0.5 * (y0 - y2)) / den;
  return { r: r[k] + x * (r[k + 1] - r[k]), g: y1 - 0.25 * (y0 - y2) * x };
}
/**
 * T67 metrics of one row over snapshots with frame ≥ `equil`, or `{ error }`.
 * @param {Record<string, any>} row
 */
export function t67Metrics(row, { box = T67_BOX, equil = T67_EQUIL } = {}) {
  const traj = parseTraj(row);
  if (!traj?.frames.length) return { error: 'no traj detail' };
  const snaps = trajAtoms(traj).filter((_, k) => traj.frames[k].frame >= equil);
  if (!snaps.length) return { error: `no traj snapshot at frame ≥ ${equil}` };
  const w = waterRdfs(snaps, box);
  const oh = peakBelow(w.OH, 120, T67_INTER_RMAX.OH),
    hh = peakBelow(w.HH, 120, T67_INTER_RMAX.HH);
  return {
    pos: w.OO.peak?.r ?? null,
    height: w.OO.peak?.g ?? null,
    cn: coordinationNumber(w.OO, T67_CN_RCUT),
    cnMin: w.OO.cn,
    rMin: w.OO.min?.r ?? null,
    ohPos: oh?.r ?? null,
    ohG: oh?.g ?? null,
    hhPos: hh?.r ?? null,
    hhG: hh?.g ?? null,
    cnOH: coordinationNumber(w.OH, T67_INTER_RMAX.OH),
    cnHH: coordinationNumber(w.HH, T67_INTER_RMAX.HH),
    snaps: snaps.length,
  };
}
