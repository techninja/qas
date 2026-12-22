/** Phase A Target_Test T30 split from phaseA2.js. */
import { block } from '../matrixTests.js';
import { n } from './experimentsHelpers.js';

/** Seed offsets of T30. */
export const T30_SEEDS = ['+0', '+1', '+2', '+3', '+4', '+5'];
/** Frames of the T30 run (no ignition). */
export const T30_FRAMES = 20000;
/** OH⁻ ions at load. */
export const T30_OH0 = 4;
/** Required conversion fraction (Req 14.3). */
export const T30_FRACTION = 0.9;
/** Whole OH⁻ that must convert: ceil(0.9 · 4) = 4. */
export const T30_NEED = Math.ceil(T30_FRACTION * T30_OH0 - 1e-9);
/** Product_Counts reported by T30 (Req 14.4). */
export const T30_REPORT = Object.freeze(['H3O', 'HO', 'H2O']);
/**
 * Frame-0 bond distance (pm): two atoms closer than this at load are bonded
 * in the frame-0 topology. The scene places O–H at 96 pm and the nearest
 * non-bonded contact (H–H within a molecule 152 pm, other molecules
 * ≥ 199 pm on seeds +0..+5) above it.
 */
export const T30_BOND_PM = 130;
export { ohFragments } from './phaseA2T30Topology.js';
import { ohFragments } from './phaseA2T30Topology.js';
/**
 * T30 check: every seed's row must be `ok` with no overflow, have
 * `T30_OH0` OH⁻ oxygens, and at least `T30_NEED` of them in `H2O` fragments.
 * @param {Record<string, any>[]} rows
 */
export function checkT30(rows) {
  const runs = rows.filter((r) => r.block === 'run');
  const expected = {
    oh_converted: `>= ${T30_NEED}/${T30_OH0} (${T30_FRACTION * 100} % rounded up) on every seed at frame ${T30_FRAMES}`,
  };
  if (!runs.length)
    return {
      pass: false,
      metrics: {},
      expected,
      detail: 'no Matrix_Row for block run',
    };
  /** @type {Record<string, string>} */
  const metrics = {};
  const lines = runs.map((r) => {
    const got = T30_REPORT.map((k) => `${k}:${n(r.products, k)}`).join(' ');
    const frags = ohFragments(r);
    const conv = frags ? frags.filter((f) => f === 'H2O').length : 0;
    const left = (frags ?? []).filter((f) => f !== 'H2O');
    const bad =
      r.status !== 'ok' || Number(r.overflow) > 0
        ? `status ${r.status}${r.error ? ` (${r.error})` : ''}, overflow ${r.overflow}`
        : !frags
          ? 'no traj/bond_list detail'
          : frags.length !== T30_OH0
            ? `${frags.length} OH⁻ oxygens at load, expected ${T30_OH0}`
            : conv < T30_NEED
              ? `converted ${conv}/${T30_OH0} < ${T30_NEED}`
              : '';
    metrics[`seed ${r.seed}`] =
      `converted:${conv}/${T30_OH0} ${got}${left.length ? ` OH⁻ in ${left.join(',')}` : ''}`;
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
/** T30 definition: one block over the six seeds of `neutralization_3d`. */
export const T30 = {
  id: 'T30',
  kind: /** @type {const} */ ('target'),
  name: 'acid–base neutralization (neutralization_3d)',
  expected_products: 'H2O',
  matrix: [
    block(
      'run',
      { scene: 'neutralization_3d', frames: T30_FRAMES, seed: T30_SEEDS },
      { detail: [`traj:${T30_FRAMES}`, 'bond_list'] },
    ),
  ],
  check: checkT30,
};
