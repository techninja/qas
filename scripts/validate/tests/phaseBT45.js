/**
 * Phase B Target_Test T45, registered by `phaseB.js` (its TESTS list).
 * This module registers nothing itself.
 *
 * - T45 (Req 24.4, 24.5, 24.7; design D25): `water_liquid` (128 H₂O, 1564 pm
 *   periodic cube, 298 K, γ 0.05) over seeds +0..+5 for 1000 equilibration +
 *   5000 window frames, positions every 100 frames (`traj:100`). Per seed,
 *   the H_Bond_Count (`hbondCount` of `metricsHbond.js`: Luzar–Chandler
 *   R(O···O) < 350 pm, β = ∠(O_A···O_D–H_D) < 30°, each H-bond counted once
 *   for its donor and once for its acceptor molecule) averaged over the 51
 *   snapshots of frames 1000–6000, against `water.hbond_count` (3.61 ± 0.10,
 *   the SCAN and PBE0+vdW+aNQE AIMD counts with the same criterion and
 *   convention) within the entry uncertainty plus Reference_Tolerance. T45
 *   passes when every seed is inside the band.
 * @module scripts/validate/tests/phaseBT45
 */
import { block } from '../matrixTests.js';
import { hbondCount } from '../metricsHbond.js';
import { parseTraj, trajAtoms } from '../parseDumps.js';
import { bandOf, withinBand } from '../phaseReport.js';
import { refEntry } from './baselineT3.js';
/** Seed offsets, window, and traj stride of T45 (the T39 window). */
export const T45_SEEDS = ['+0', '+1', '+2', '+3', '+4', '+5'];
export const T45_EQUIL = 1000;
export const T45_FRAMES = 6000;
export const T45_STRIDE = 100;
/** Periodic box of `water_liquid` (pm). */
export const T45_BOX = /** @type {[number, number, number]} */ ([1564, 1564, 1564]);
/** Reference_Dataset entry of T45. */
export const T45_REF = 'water.hbond_count';
const fmt = (/** @type {number | null | undefined} */ x, d = 3) =>
  x === null || x === undefined || !Number.isFinite(x) ? 'n/a' : x.toFixed(d);
/**
 * T45 metrics of one row over snapshots with frame ≥ `equil`: `{ hb, min,
 * max, snaps }` (mean, lowest and highest snapshot H_Bond_Count), or `{ error }`.
 * @param {Record<string, any>} row
 */
export function t45Metrics(row, { box = T45_BOX, equil = T45_EQUIL } = {}) {
  const traj = parseTraj(row);
  if (!traj?.frames.length) return { error: 'no traj detail' };
  const win = trajAtoms(traj).filter((_, k) => traj.frames[k].frame >= equil);
  if (!win.length) return { error: `no traj snapshot at frame ≥ ${equil}` };
  const hb = win.map((a) => hbondCount(a, box).mean ?? 0);
  return {
    hb: hb.reduce((s, x) => s + x, 0) / hb.length,
    min: Math.min(...hb),
    max: Math.max(...hb),
    snaps: hb.length,
  };
}
/**
 * T45 check: every seed's row `ok`, no overflow, mean H_Bond_Count in band.
 * (The registry passes the run context second, so the entry is read here.)
 * @param {Record<string, any>[]} rows
 */
export function checkT45(rows) {
  const entry = refEntry(T45_REF);
  const band = bandOf(entry);
  const expected = {
    [entry.id]: `${band.text} (mean over frames ${T45_EQUIL}–${T45_FRAMES}, every ${T45_STRIDE})`,
    criterion:
      'Luzar–Chandler: R(O···O) < 350 pm, β(O_A···O_D–H_D) < 30°; each H-bond counted for donor and acceptor',
  };
  const runs = rows.filter((r) => r.block === 'run');
  if (!runs.length)
    return { pass: false, metrics: {}, expected, detail: 'no Matrix_Row for block run' };
  /** @type {Record<string, string>} */
  const metrics = {};
  const lines = runs.map((r) => {
    const key = `seed ${r.seed}`;
    if (r.status !== 'ok' || Number(r.overflow) > 0) {
      metrics[key] = 'n/a';
      return {
        pass: false,
        text: `${key}: FAIL status ${r.status}${r.error ? ` (${r.error})` : ''}, overflow ${r.overflow}`,
      };
    }
    const m = t45Metrics(r);
    if (m.error) {
      metrics[key] = 'n/a';
      return { pass: false, text: `${key}: FAIL ${m.error}` };
    }
    const ok = withinBand(/** @type {number} */ (m.hb), band);
    metrics[key] =
      `HB/mol:${fmt(m.hb)} (min ${fmt(m.min)}, max ${fmt(m.max)}, ${m.snaps} snapshots)` +
      (Number.isFinite(Number(r.t_mean_k)) ? ` T_mean:${Number(r.t_mean_k).toFixed(1)} K` : '');
    return {
      pass: ok,
      text: `${key}: ${ok ? 'PASS' : `FAIL HB/mol ${fmt(m.hb)} outside ${band.text}`} ${metrics[key]}`,
    };
  });
  const passed = lines.filter((l) => l.pass).length;
  metrics.seeds = `${passed}/${lines.length}`;
  return {
    pass: passed === lines.length,
    metrics,
    expected,
    detail: lines.map((l) => l.text).join('\n  '),
  };
}
/** T45 definition: one block over the six seeds of `water_liquid`. */
export const T45 = {
  id: 'T45',
  kind: /** @type {const} */ ('target'),
  name: 'liquid water H-bond count, Luzar–Chandler (water_liquid)',
  expected_products: 'H2O',
  matrix: [
    block(
      'run',
      { scene: 'water_liquid', frames: T45_FRAMES, seed: T45_SEEDS },
      { detail: [`traj:${T45_STRIDE}`] },
    ),
  ],
  check: checkT45,
};
