/** Liquid-argon pressure, RDF, and diffusion metrics for T37. */
import { FRAME_FS, blockAverage } from '../metrics.js';
import { diffusionFromMsd, msd } from '../metricsDiffusion.js';
import { partialRdf } from '../metricsRdf.js';
import { parseTraj, trajAtoms } from '../parseDumps.js';
import { T37_BOX, T37_EQUIL } from './phaseA3T37.js';

/**
 * Per-frame `P_bar` of the `--obs` frame table in `stdout`, as `{ frame, p }`.
 * The separator is the header's (tab, else comma). Empty without a `P_bar` column.
 * @param {string} stdout
 */
export function obsPressure(stdout) {
  const lines = String(stdout ?? '')
    .split('\n')
    .filter((l) => l.length);
  const h = lines.findIndex((l) => l.startsWith('frame'));
  if (h < 0) return [];
  const sep = lines[h].includes('\t') ? '\t' : ',';
  const cols = lines[h].split(sep);
  const kp = cols.indexOf('P_bar');
  if (kp < 0) return [];
  return lines
    .slice(h + 1)
    .map((l) => l.split(sep))
    .filter((f) => f.length >= cols.length)
    .map((f) => ({ frame: Number(f[0]), p: Number(f[f.length - cols.length + kp]) }))
    .filter((x) => Number.isFinite(x.frame) && Number.isFinite(x.p));
}
/**
 * T37 metrics of one row over frames > `equil`: `{ peak, g, p, pSe, nP, d,
 * snaps }`, or `{ error }` when the row lacks its detail.
 * @param {Record<string, any>} row
 */
export function t37Metrics(row, { box = T37_BOX, equil = T37_EQUIL } = {}) {
  const traj = parseTraj(row);
  const stdout = row.output?.stdout;
  if (!traj?.frames.length || typeof stdout !== 'string') return { error: 'no traj/output detail' };
  const all = trajAtoms(traj);
  const snaps = all.filter((_, k) => traj.frames[k].frame >= equil);
  const fit = snaps.length ? partialRdf(snaps, 'Ar', 'Ar', box).peak : null;
  const ps = obsPressure(stdout)
    .filter((x) => x.frame > equil)
    .map((x) => x.p);
  const ba = blockAverage(ps, 10);
  const d =
    snaps.length > 2 ? diffusionFromMsd(msd(snaps, box, 'Ar'), traj.stride * FRAME_FS) : null;
  return {
    peak: fit?.r ?? null,
    g: fit?.g ?? null,
    p: ba.mean,
    pSe: ba.se,
    nP: ps.length,
    d,
    snaps: snaps.length,
  };
}
