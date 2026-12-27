/**
 * Phase A Target_Test T36, registered by `phaseA2.js` (its TESTS list);
 * split out to keep `phaseA2.js` within its line budget. This module
 * registers nothing itself.
 *
 * - T36 (Req 18.3, 18.4): `n2_h2` (16 N₂ + 48 H₂, N₂ : H₂ = 1 : 3, in a
 *   2400 pm periodic cube, 298 K, γ 0.05, no ignition) over seeds +0..+5
 *   for 3000 frames. Per seed, from the reporter's cumulative transition
 *   counts of the Matrix_Row: no N–N bond broken (`broken.N-N` = 0) and no
 *   N–H bond formed (`formed.H-N` = 0). The N2, H2, and every other
 *   Product_Count (e.g. N₂ clusters), `formed.N-N`, and `broken.H-H` are
 *   reported. T36 passes when every seed does.
 * @module scripts/validate/tests/phaseA2T36
 */
import { block } from '../matrixTests.js';
import { n } from './experimentsHelpers.js';
/** Seed offsets of T36. */
export const T36_SEEDS = ['+0', '+1', '+2', '+3', '+4', '+5'];
/** Frames of the T36 run (Req 18.4). */
export const T36_FRAMES = 3000;
/**
 * T36 metrics of one row.
 * @param {Record<string, any>} row
 */
export function t36Metrics(row) {
  return {
    brokenNN: n(row.broken, 'N-N'),
    formedNH: n(row.formed, 'H-N'),
    formedNN: n(row.formed, 'N-N'),
    brokenHH: n(row.broken, 'H-H'),
    N2: n(row.products, 'N2'),
    H2: n(row.products, 'H2'),
    others: Object.entries(row.products ?? {})
      .filter(([k, v]) => k !== 'N2' && k !== 'H2' && Number(v) > 0)
      .map(([k, v]) => `${k}:${v}`),
  };
}
/**
 * T36 check: every seed's row must be `ok` with no overflow, no N–N
 * broken, and no N–H formed.
 * @param {Record<string, any>[]} rows
 */
export function checkT36(rows) {
  const expected = {
    'broken.N-N': `0 on every seed over ${T36_FRAMES} frames`,
    'formed.H-N': `0 on every seed over ${T36_FRAMES} frames`,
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
    const m = t36Metrics(r);
    const bad = [
      m.brokenNN > 0 && `broken N-N ${m.brokenNN}`,
      m.formedNH > 0 && `formed H-N ${m.formedNH}`,
    ]
      .filter(Boolean)
      .join('; ');
    metrics[key] =
      `broken.N-N:${m.brokenNN} formed.H-N:${m.formedNH} formed.N-N:${m.formedNN} broken.H-H:${m.brokenHH}` +
      ` N2:${m.N2} H2:${m.H2} other:${m.others.join(',') || 'none'}` +
      (Number.isFinite(Number(r.t_mean_k)) ? ` T_mean:${Number(r.t_mean_k).toFixed(0)} K` : '');
    return { pass: !bad, text: `${key}: ${bad ? `FAIL ${bad}` : 'PASS'} ${metrics[key]}` };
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
/** T36 definition: one block over the six seeds of `n2_h2`. */
export const T36 = {
  id: 'T36',
  kind: /** @type {const} */ ('target'),
  name: 'N₂ + H₂ stays unreactive at 298 K (n2_h2)',
  expected_products: 'N2, H2',
  matrix: [block('run', { scene: 'n2_h2', frames: T36_FRAMES, seed: T36_SEEDS })],
  check: checkT36,
};
