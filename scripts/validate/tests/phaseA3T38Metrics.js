/** Argon cluster metrics for Target_Test T38. */
import { argonClusterCutoff, distanceClusters, fractionInClusters } from '../metricsClusters.js';
import { parseTraj, trajAtoms } from '../parseDumps.js';
import { T38_BOX, T38_FROM, T38_MIN_SIZE, T38_SIGMA } from './phaseA3T38.js';

/**
 * T38 metrics of one row: `{ frac, final, largest, snaps, cutoff }` (mean
 * fraction over snapshots with frame ≥ `from`), or `{ error }`.
 * @param {Record<string, any>} row
 */
export function t38Metrics(row, { box = T38_BOX, from = T38_FROM, sigma = T38_SIGMA } = {}) {
  const traj = parseTraj(row);
  if (!traj?.frames.length) return { error: 'no traj detail' };
  const cutoff = argonClusterCutoff(sigma);
  const all = trajAtoms(traj);
  const sizes = all.map((a) => distanceClusters(a, box, cutoff, { el: 'Ar' }));
  const win = sizes.filter((_, k) => traj.frames[k].frame >= from);
  if (!win.length) return { error: `no traj snapshot at frame ≥ ${from}` };
  const fr = win.map((s) => fractionInClusters(s, T38_MIN_SIZE));
  const last = sizes[sizes.length - 1];
  return {
    frac: fr.reduce((s, x) => s + x, 0) / fr.length,
    final: fractionInClusters(last, T38_MIN_SIZE),
    largest: last[0] ?? 0,
    snaps: win.length,
    cutoff,
  };
}
