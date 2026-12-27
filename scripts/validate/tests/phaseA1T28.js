/** Phase A Target_Test T28 split from phaseA1.js. */
import { block } from '../matrixTests.js';
import { SPARK_D, n } from './experimentsHelpers.js';

/** Seed offsets of T28. */
export const T28_SEEDS = ['+0', '+1', '+2', '+3', '+4', '+5'];
/** Frames of the T28 run (the ThermalPulse fires at frame SPARK_D). */
export const T28_FRAMES = 20000;
/** Per-seed minimum Product_Counts of T28: 50 % of 24 CO₂ and 48 H₂O. */
export const T28_NEED = Object.freeze({ CO2: 12, H2O: 24 });
/** Product_Counts reported by T28 without a threshold. */
export const T28_REPORT = Object.freeze(['CO', 'CH4']);
/**
 * T28 check: every seed's row must be `ok` with no overflow and meet each
 * `T28_NEED` count at the end of the run.
 * @param {Record<string, any>[]} rows
 */
export function checkT28(rows) {
  const runs = rows.filter((r) => r.block === 'run');
  const expected = {
    products: `CO2 >= ${T28_NEED.CO2}, H2O >= ${T28_NEED.H2O} on every seed at frame ${T28_FRAMES}`,
  };
  if (!runs.length)
    return {
      pass: false,
      metrics: {},
      expected,
      detail: 'no Matrix_Row for block run',
    };
  const keys = [...Object.keys(T28_NEED), ...T28_REPORT];
  /** @type {Record<string, string>} */
  const metrics = {};
  const lines = runs.map((r) => {
    const got = Object.fromEntries(keys.map((k) => [k, n(r.products, k)]));
    const bad =
      r.status !== 'ok' || Number(r.overflow) > 0
        ? `status ${r.status}${r.error ? ` (${r.error})` : ''}, overflow ${r.overflow}`
        : Object.entries(T28_NEED)
            .filter(([k, v]) => got[k] < v)
            .map(([k, v]) => `${k} ${got[k]} < ${v}`)
            .join(', ');
    metrics[`seed ${r.seed}`] = keys.map((k) => `${k}:${got[k]}`).join(' ');
    return {
      pass: !bad,
      text: `seed ${r.seed}: ${bad ? `FAIL ${bad}` : 'PASS'} ${metrics[`seed ${r.seed}`]}`,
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
/** T28 definition: one block over the six seeds of `methane_burn_3d`. */
export const T28 = {
  id: 'T28',
  kind: /** @type {const} */ ('target'),
  name: 'methane combustion (methane_burn_3d)',
  expected_products: 'CO2, H2O',
  matrix: [
    block('run', {
      scene: 'methane_burn_3d',
      frames: T28_FRAMES,
      spark: SPARK_D,
      seed: T28_SEEDS,
    }),
  ],
  check: checkT28,
};
