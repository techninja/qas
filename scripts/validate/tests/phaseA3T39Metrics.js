/** Liquid-water density, pressure, RDF, and diffusion metrics for T39. */
import { FRAME_FS, blockAverage } from '../metrics.js';
import { diffusionFromMsd, msd } from '../metricsDiffusion.js';
import { partialRdf } from '../metricsRdf.js';
import { parseTraj, trajAtoms } from '../parseDumps.js';
import { n } from './experimentsHelpers.js';
import { obsPressure } from './phaseA3T37.js';
import { T39_BOX, T39_EQUIL } from './phaseA3T39.js';

const M_H2O = 18.015;
const N_A = 6.02214076e23;

/**
 * Mass density (kg/m³) of `nMol` H₂O in a box of edges `box` (pm).
 * @param {number} nMol @param {[number, number, number]} box
 */
export function waterDensity(nMol, box) {
  const v = box[0] * box[1] * box[2] * 1e-36;
  return (nMol * M_H2O * 1e-3) / N_A / v;
}
/**
 * T39 metrics of one row over frames ≥ `equil`: `{ peak, g, rho, nH2O, p,
 * pSe, nP, d, snaps }`, or `{ error }` when the row lacks its detail.
 * @param {Record<string, any>} row
 */
export function t39Metrics(row, { box = T39_BOX, equil = T39_EQUIL } = {}) {
  const traj = parseTraj(row);
  const stdout = row.output?.stdout;
  if (!traj?.frames.length || typeof stdout !== 'string') return { error: 'no traj/output detail' };
  const snaps = trajAtoms(traj).filter((_, k) => traj.frames[k].frame >= equil);
  const fit = snaps.length ? partialRdf(snaps, 'O', 'O', box).peak : null;
  const ps = obsPressure(stdout)
    .filter((x) => x.frame > equil)
    .map((x) => x.p);
  const ba = blockAverage(ps, 10);
  const d =
    snaps.length > 2 ? diffusionFromMsd(msd(snaps, box, 'O'), traj.stride * FRAME_FS) : null;
  const nH2O = n(row.products, 'H2O');
  return {
    peak: fit?.r ?? null,
    g: fit?.g ?? null,
    rho: waterDensity(nH2O, box),
    nH2O,
    p: ba.mean,
    pSe: ba.se,
    nP: ps.length,
    d,
    snaps: snaps.length,
  };
}
