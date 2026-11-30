/**
 * Phase A Target_Test T39, registered by `phaseA3.js` (its TESTS list).
 * This module registers nothing itself.
 *
 * - T39 (Req 20.1, gap G36): `water_liquid` (128 H₂O, 1564 pm periodic
 *   cube, 298 K, γ 0.05) over seeds +0..+5 for 1000 equilibration + 5000
 *   window frames, with positions every 100 frames (`traj:100`) and the
 *   per-frame Observables on stdout (`output: obs`, `detail: output`). Per
 *   seed, over the window (frames 1000–6000):
 *   - g_OO peak: the fitted first peak of the O–O Partial_RDF (2 pm bins)
 *     over the 51 traj snapshots, against `water.rdf_oo_peak`;
 *   - ρ: the density of intact water, final-frame H₂O count × 18.015 g/mol
 *     / (N_A · L³), against `water.density`. The kernel has no barostat, so
 *     with all 128 H₂O intact ρ is the scene's fixed 1000.9 kg/m³; the
 *     reference is at 1 bar, so the report adds the 10-block average of the
 *     virial `P_bar` over the window (G40: thousands of bar), which says
 *     whether the fixed density is the model's 1-bar density. P is reported,
 *     not gated (Req 20.1 names density, not pressure);
 *   - D: the Einstein slope of the multi-origin O MSD of the unwrapped
 *     snapshots (150 fs apart, fit over lags from 20 % of the window),
 *     against `water.self_diffusion`.
 *   Each within Reference_Tolerance; T39 passes when every seed passes all three.
 * @module scripts/validate/tests/phaseA3T39
 */
import { block } from '../matrixTests.js';
import { bandOf, withinBand } from '../phaseReport.js';
import { FRAME_FS, blockAverage } from '../metrics.js';
import { diffusionFromMsd, msd } from '../metricsDiffusion.js';
import { partialRdf } from '../metricsRdf.js';
import { parseTraj, trajAtoms } from '../parseDumps.js';
import { refEntry } from './baselineT3.js';
import { n } from './experimentsHelpers.js';
import { obsPressure } from './phaseA3T37.js';
/** Seed offsets of T39. */
export const T39_SEEDS = ['+0', '+1', '+2', '+3', '+4', '+5'];
/** Equilibration frames before the window. */
export const T39_EQUIL = 1000;
/** Total frames: 1000 equilibration + 5000 window. */
export const T39_FRAMES = 6000;
/** Traj stride (frames) of the RDF and MSD snapshots. */
export const T39_STRIDE = 100;
/** Periodic box of `water_liquid` (pm). */
export const T39_BOX = /** @type {[number, number, number]} */ ([1564, 1564, 1564]);
/** Reference_Dataset entries of T39. */
export const T39_REFS = Object.freeze({ peak: 'water.rdf_oo_peak', rho: 'water.density', d: 'water.self_diffusion' });
/** H₂O molar mass (g/mol) and Avogadro constant (mol⁻¹). */
const M_H2O = 18.015;
const N_A = 6.02214076e23;
const fmt = (/** @type {number | null | undefined} */ x, d = 1) => (x == null || !Number.isFinite(x) ? 'n/a' : x.toFixed(d));
const sci = (/** @type {number | null | undefined} */ x) => (x == null || !Number.isFinite(x) ? 'n/a' : x.toExponential(3));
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
  const ps = obsPressure(stdout).filter((x) => x.frame > equil).map((x) => x.p);
  const ba = blockAverage(ps, 10);
  const d = snaps.length > 2 ? diffusionFromMsd(msd(snaps, box, 'O'), traj.stride * FRAME_FS) : null;
  const nH2O = n(row.products, 'H2O');
  return {
    peak: fit?.r ?? null, g: fit?.g ?? null, rho: waterDensity(nH2O, box), nH2O,
    p: ba.mean, pSe: ba.se, nP: ps.length, d, snaps: snaps.length,
  };
}
/**
 * T39 check: every seed's row must be `ok` with no overflow and have the
 * g_OO peak, ρ, and D inside their Reference_Tolerance bands.
 * @param {Record<string, any>[]} rows
 */
export function checkT39(rows) {
  const refs = { peak: refEntry(T39_REFS.peak), rho: refEntry(T39_REFS.rho), d: refEntry(T39_REFS.d) };
  const bands = { peak: bandOf(refs.peak), rho: bandOf(refs.rho), d: bandOf(refs.d) };
  const win = `frames ${T39_EQUIL}–${T39_FRAMES}`;
  const expected = {
    [refs.peak.id]: `${bands.peak.text} (O–O g(r) first peak, ${win})`,
    [refs.rho.id]: `${bands.rho.text} (intact H2O at the final frame / box volume; NVT, no barostat; virial P reported vs the 1 bar reference state)`,
    [refs.d.id]: `${bands.d.text} (O MSD slope, ${win})`,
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
    const m = t39Metrics(r);
    if (m.error) {
      metrics[key] = 'n/a';
      return { pass: false, text: `${key}: FAIL ${m.error}` };
    }
    const bad = [
      !withinBand(/** @type {number} */ (m.peak), bands.peak) && `r_peak ${fmt(m.peak)} outside ${bands.peak.text}`,
      !withinBand(/** @type {number} */ (m.rho), bands.rho) && `rho ${fmt(m.rho, 1)} outside ${bands.rho.text}`,
      !withinBand(/** @type {number} */ (m.d), bands.d) && `D ${sci(m.d)} outside ${bands.d.text}`,
    ].filter(Boolean).join('; ');
    metrics[key] =
      `r_peak:${fmt(m.peak)} pm g_max:${fmt(m.g, 2)} rho:${fmt(m.rho, 1)} kg/m³ (${m.nH2O} H2O)` +
      ` P:${fmt(m.p, 0)}±${fmt(m.pSe, 0)} bar (${m.nP} frames) D:${sci(m.d)} m²/s (${m.snaps} snapshots)` +
      (Number.isFinite(Number(r.t_mean_k)) ? ` T_mean:${Number(r.t_mean_k).toFixed(1)} K` : '');
    return { pass: !bad, text: `${key}: ${bad ? `FAIL ${bad}` : 'PASS'} ${metrics[key]}` };
  });
  const passed = lines.filter((l) => l.pass).length;
  metrics.seeds = `${passed}/${lines.length}`;
  return { pass: passed === lines.length, metrics, expected, detail: lines.map((l) => l.text).join('\n  ') };
}
/** T39 definition: one block over the six seeds of `water_liquid`. */
export const T39 = {
  id: 'T39',
  kind: /** @type {const} */ ('target'),
  name: 'liquid water structure, density, diffusion (water_liquid)',
  expected_products: 'H2O',
  matrix: [
    block('run', { scene: 'water_liquid', frames: T39_FRAMES, seed: T39_SEEDS }, {
      output: ['obs'],
      detail: [`traj:${T39_STRIDE}`, 'output'],
      obs_window: [T39_EQUIL, T39_FRAMES],
    }),
  ],
  check: checkT39,
};
