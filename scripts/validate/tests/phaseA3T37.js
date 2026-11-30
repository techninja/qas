/**
 * Phase A Target_Test T37, registered by `phaseA3.js` (its TESTS list).
 * This module registers nothing itself.
 *
 * - T37 (Req 19.2, 19.3): `argon_liquid` (256 Ar at the Yarnell 85 K
 *   saturated-liquid density, a 2292.4 pm periodic cube, 85 K, γ 0.01) over
 *   seeds +0..+5 for 2000 equilibration + 6000 window frames, with positions
 *   every 100 frames (`traj:100`) and the per-frame Observables on stdout
 *   (`output: obs`, `detail: output`). Per seed, over the window (frames
 *   2000–8000):
 *   - g(r) peak: the fitted first peak of the Ar–Ar Partial_RDF (2 pm bins)
 *     over the 61 traj snapshots, against `ar_l.rdf_peak`;
 *   - P: the block average (10 blocks) of the per-frame `P_bar`, against
 *     `ar_l.p_sat` (the scene density is the saturated-liquid density);
 *   - D: the Einstein slope of the multi-origin MSD of the unwrapped
 *     snapshots (150 fs apart, fit over lags from 20 % of the window),
 *     against `ar_l.self_diffusion`.
 *   Each within Reference_Tolerance; T37 passes when every seed passes all three.
 * @module scripts/validate/tests/phaseA3T37
 */
import { block } from '../matrixTests.js';
import { bandOf, withinBand } from '../phaseReport.js';
import { FRAME_FS, blockAverage } from '../metrics.js';
import { diffusionFromMsd, msd } from '../metricsDiffusion.js';
import { partialRdf } from '../metricsRdf.js';
import { parseTraj, trajAtoms } from '../parseDumps.js';
import { refEntry } from './baselineT3.js';
/** Seed offsets of T37. */
export const T37_SEEDS = ['+0', '+1', '+2', '+3', '+4', '+5'];
/** Equilibration frames before the window. */
export const T37_EQUIL = 2000;
/** Total frames: 2000 equilibration + 6000 window. */
export const T37_FRAMES = 8000;
/** Traj stride (frames) of the RDF and MSD snapshots. */
export const T37_STRIDE = 100;
/** Periodic box of `argon_liquid` (pm). */
export const T37_BOX = /** @type {[number, number, number]} */ ([2292.4, 2292.4, 2292.4]);
/** Reference_Dataset entries of T37. */
export const T37_REFS = Object.freeze({ peak: 'ar_l.rdf_peak', p: 'ar_l.p_sat', d: 'ar_l.self_diffusion' });
const fmt = (/** @type {number | null | undefined} */ x, d = 1) => (x == null || !Number.isFinite(x) ? 'n/a' : x.toFixed(d));
const sci = (/** @type {number | null | undefined} */ x) => (x == null || !Number.isFinite(x) ? 'n/a' : x.toExponential(3));
/**
 * Per-frame `P_bar` of the `--obs` frame table in `stdout`, as `{ frame, p }`.
 * The separator is the header's (tab, else comma). Empty without a `P_bar` column.
 * @param {string} stdout
 */
export function obsPressure(stdout) {
  const lines = String(stdout ?? '').split('\n').filter((l) => l.length);
  const h = lines.findIndex((l) => l.startsWith('frame'));
  if (h < 0) return [];
  const sep = lines[h].includes('\t') ? '\t' : ',';
  const cols = lines[h].split(sep);
  const kp = cols.indexOf('P_bar');
  if (kp < 0) return [];
  return lines.slice(h + 1).map((l) => l.split(sep)).filter((f) => f.length >= cols.length)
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
  const ps = obsPressure(stdout).filter((x) => x.frame > equil).map((x) => x.p);
  const ba = blockAverage(ps, 10);
  const d = snaps.length > 2 ? diffusionFromMsd(msd(snaps, box, 'Ar'), traj.stride * FRAME_FS) : null;
  return { peak: fit?.r ?? null, g: fit?.g ?? null, p: ba.mean, pSe: ba.se, nP: ps.length, d, snaps: snaps.length };
}
/**
 * T37 check: every seed's row must be `ok` with no overflow and have the
 * g(r) peak, block-averaged P, and D inside their Reference_Tolerance bands.
 * @param {Record<string, any>[]} rows
 */
export function checkT37(rows) {
  const refs = { peak: refEntry(T37_REFS.peak), p: refEntry(T37_REFS.p), d: refEntry(T37_REFS.d) };
  const bands = { peak: bandOf(refs.peak), p: bandOf(refs.p), d: bandOf(refs.d) };
  const win = `frames ${T37_EQUIL}–${T37_FRAMES}`;
  const expected = {
    [refs.peak.id]: `${bands.peak.text} (Ar–Ar g(r) first peak, ${win})`,
    [refs.p.id]: `${bands.p.text} (block-averaged P, 10 blocks, ${win})`,
    [refs.d.id]: `${bands.d.text} (MSD slope, ${win})`,
  };
  const runs = rows.filter((r) => r.block === 'run');
  if (!runs.length) return { pass: false, metrics: {}, expected, detail: 'no Matrix_Row for block run' };
  /** @type {Record<string, string>} */
  const metrics = {};
  const lines = runs.map((r) => {
    const key = `seed ${r.seed}`;
    if (r.status !== 'ok' || Number(r.overflow) > 0) {
      metrics[key] = 'n/a';
      return { pass: false, text: `${key}: FAIL status ${r.status}${r.error ? ` (${r.error})` : ''}, overflow ${r.overflow}` };
    }
    const m = t37Metrics(r);
    if (m.error) {
      metrics[key] = 'n/a';
      return { pass: false, text: `${key}: FAIL ${m.error}` };
    }
    const bad = [
      !withinBand(/** @type {number} */ (m.peak), bands.peak) && `r_peak ${fmt(m.peak)} outside ${bands.peak.text}`,
      !withinBand(/** @type {number} */ (m.p), bands.p) && `P ${fmt(m.p, 2)} outside ${bands.p.text}`,
      !withinBand(/** @type {number} */ (m.d), bands.d) && `D ${sci(m.d)} outside ${bands.d.text}`,
    ].filter(Boolean).join('; ');
    metrics[key] =
      `r_peak:${fmt(m.peak)} pm g_max:${fmt(m.g, 2)} P:${fmt(m.p, 2)}±${fmt(m.pSe, 2)} bar (${m.nP} frames)` +
      ` D:${sci(m.d)} m²/s (${m.snaps} snapshots)` +
      (Number.isFinite(Number(r.t_mean_k)) ? ` T_mean:${Number(r.t_mean_k).toFixed(1)} K` : '');
    return { pass: !bad, text: `${key}: ${bad ? `FAIL ${bad}` : 'PASS'} ${metrics[key]}` };
  });
  const passed = lines.filter((l) => l.pass).length;
  metrics.seeds = `${passed}/${lines.length}`;
  return { pass: passed === lines.length, metrics, expected, detail: lines.map((l) => l.text).join('\n  ') };
}
/** T37 definition: one block over the six seeds of `argon_liquid`. */
export const T37 = {
  id: 'T37',
  kind: /** @type {const} */ ('target'),
  name: 'liquid argon structure, pressure, diffusion (argon_liquid)',
  expected_products: 'Ar',
  matrix: [
    block('run', { scene: 'argon_liquid', frames: T37_FRAMES, seed: T37_SEEDS }, {
      output: ['obs'],
      detail: [`traj:${T37_STRIDE}`, 'output'],
      obs_window: [T37_EQUIL, T37_FRAMES],
    }),
  ],
  check: checkT37,
};
