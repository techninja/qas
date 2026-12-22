/**
 * Realism_Metric scenes and measurements of the Fidelity_Report (design §9,
 * Req 19.3, 19.10, 20.4). Each metric names its Reference_Dataset entry (or a
 * derived exact target) and computes one value from the Matrix_Rows of one
 * variant. All functions are pure; `fidelity.js` runs the blocks.
 *
 * Scenes and Matrix_Blocks are in `fidelityScenes.js` (with the scene and
 * frame choices), the trajectory measurements in `fidelityMeasures.js`; both
 * are re-exported here.
 * @module scripts/validate/fidelityMetrics
 */
import { BLOCKS, VEL, ok } from './fidelityScenes.js';
import { argonPmf, elementTemp, speedKs } from './fidelityMeasures.js';
import { VAL_METRICS } from './fidelityVal.js';
import { CORE_METRICS } from './fidelityMetricCore.js';
export {
  R_KJ,
  BOXES,
  MASS,
  WATER,
  ARGON,
  VEL,
  DRIFT,
  BLOCKS,
  ITEM_METRICS,
} from './fidelityScenes.js';
export { argonPmf, rayleighSample, speeds, elementTemp, speedKs } from './fidelityMeasures.js';
/** @typedef {Record<string, any>} Row */
/**
 * @typedef {{ id: string, ref: string | null, block: keyof typeof BLOCKS,
 *   target?: { value: number, unit: string, note: string }, compute: (rows: Row[]) => number | null }} MetricDef
 */
/** Metric definitions by metric id. `ref` is the Reference_Dataset id; `target` is a derived exact target. @type {Record<string, MetricDef>} */
export const METRICS = {
  ...CORE_METRICS,
  'ar2.r_e': {
    id: 'ar2.r_e',
    ref: 'ar2.r_e',
    block: 'argon',
    compute: (rows) => argonPmf(rows)?.rE ?? null,
  },
  'ar2.well_depth': {
    id: 'ar2.well_depth',
    ref: 'ar2.well_depth',
    block: 'argon',
    compute: (rows) => argonPmf(rows)?.depth ?? null,
  },
  ...Object.fromEntries(
    ['H', 'O'].flatMap((el) => [
      [
        `mb.ks.${el}`,
        {
          id: `mb.ks.${el}`,
          ref: 'mb.speed_distribution',
          block: 'vel',
          target: {
            value: 0,
            unit: 'KS D',
            note: `in-plane speed of ${el} vs Rayleigh (MB marginal) at ${VEL.bath} K`,
          },
          compute: (rows) => speedKs(rows, el),
        },
      ],
      [
        `baoab.t.${el}`,
        {
          id: `baoab.t.${el}`,
          ref: null,
          block: 'vel',
          target: {
            value: VEL.bath,
            unit: 'K',
            note: `mean kinetic temperature of ${el} vs bath`,
          },
          compute: (rows) => elementTemp(rows, el),
        },
      ],
    ]),
  ),
  't15.drift': {
    id: 't15.drift',
    ref: null,
    block: 'drift',
    target: {
      value: 0,
      unit: 'relative',
      note: 'T15 max |E(t) − E(0)| / |E(0)|, γ = 0 (exact: 0)',
    },
    compute: (rows) => {
      const r = ok(rows, 'drift')[0];
      return r && r.etot_drift_max !== null ? Number(r.etot_drift_max) : null;
    },
  },
  ...VAL_METRICS,
};
export { requiredRefs, metricBlocks } from './fidelityMetricBlocks.js';
