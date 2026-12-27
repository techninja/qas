/**
 * Experiment tests (Req 12.2–12.10, 22.29): the T6 Gate_Test on `argon_water`
 * and the Target_Tests T12–T14, T17–T21. Each declares one Matrix_Block and
 * reads its metric from the Matrix_Row (design "New tests" tables); none
 * spawns `qas_sim` itself. All blocks run in the registry's one Matrix_Sweep.
 *
 * A legacy single-run `--spark` is `spark: D` with `frames: N + D` here
 * (spark-at semantics, see `fold.js`); D = 10 for every sparked scene below.
 * A row that reports buffer overflow fails its test.
 * Definitions, helpers and T24 are in `experiments*.js` siblings and are
 * re-exported here.
 * @module scripts/validate/tests/experiments
 */
import { registry as defaultRegistry } from '../registry.js';
import { block } from '../matrixTests.js';
import { readUpgradeTodo } from '../thresholdApprovals.js';
import { EXPERIMENTS as ALL_EXPERIMENTS } from './experimentsList.js';
import { oneRow } from './experimentsHelpers.js';
import { T24 } from './experimentsT24.js';
import { definitionApproved } from './reactionYield.js';
export { micDist, meanNearest, meanPairDist } from '../metrics.js';
export { SPARK_D, BOXES, bondsWith, maxHPerF } from './experimentsHelpers.js';

/**
 * New value of the proposed T21 `definition` row (task 5.40): `0` frames,
 * T21 removed; the `knallgas` water yield is the proposed T5.
 */
export const T21_RETIRED = 0;
/**
 * Experiments in force: T21 drops out (from the suite and the seed sweep)
 * once its retirement row is approved. @param {string} [md]
 */
export const activeExperiments = (md = readUpgradeTodo()) =>
  definitionApproved(md, 'T21', T21_RETIRED)
    ? ALL_EXPERIMENTS.filter((e) => e.id !== 'T21')
    : ALL_EXPERIMENTS;
export const EXPERIMENTS = activeExperiments();
export {
  T24_SCENES,
  T24_SEEDS,
  T24_FRACTION,
  T24_WINDOW,
  parseFormula,
  composition,
  waterMax,
  waterNeed,
  T24,
} from './experimentsT24.js';

/**
 * Registry definition of one experiment: a single block `run`.
 * @param {typeof EXPERIMENTS[number]} e @param {Record<string, unknown>} [extraAxes]
 */
export const toTest = (e, extraAxes = {}) => ({
  id: e.id,
  name: e.name,
  kind: e.kind,
  matrix: [block('run', { ...e.axes, ...extraAxes }, { detail: e.detail })],
  check: oneRow(e.check),
});
/** Gate_Tests of this module (T6), for the fold check. */
export const GATES = EXPERIMENTS.filter((e) => e.kind === 'gate');
/**
 * Register every experiment in force for `md` and T24.
 * @param {{ test: Function }} [reg] @param {string} [md]
 */
export function register(reg = defaultRegistry, md = readUpgradeTodo()) {
  for (const e of activeExperiments(md)) reg.test(toTest(e));
  reg.test(T24);
}
register();
