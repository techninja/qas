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
import {
  bondAngles,
  bondLengths,
  diffusionInitFinal,
  FRAME_FS,
  rdf,
  rdfFirstPeak,
} from './metrics.js';
import { BLOCKS, BOXES, ITEM_METRICS, VEL, finals, meanOf, ok } from './fidelityScenes.js';
import { argonPmf, elementTemp, speedKs } from './fidelityMeasures.js';
import { VAL_METRICS } from './fidelityVal.js';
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
const box = /** @type {[number, number, number]} */ (BOXES.water_liquid);
/**
 * @typedef {{ id: string, ref: string | null, block: keyof typeof BLOCKS,
 *   target?: { value: number, unit: string, note: string }, compute: (rows: Row[]) => number | null }} MetricDef
 */
/** Metric definitions by metric id. `ref` is the Reference_Dataset id; `target` is a derived exact target. @type {Record<string, MetricDef>} */
export const METRICS = {
  'h2o.r_oh': {
    id: 'h2o.r_oh',
    ref: 'h2o.r_oh',
    block: 'water',
    compute: (rows) =>
      meanOf(finals(rows).flatMap((f) => bondLengths(f.atoms, f.bonds, 'H', 'O', box))),
  },
  'h2o.theta_hoh': {
    id: 'h2o.theta_hoh',
    ref: 'h2o.theta_hoh',
    block: 'water',
    compute: (rows) =>
      meanOf(finals(rows).flatMap((f) => bondAngles(f.atoms, f.bonds, 'O', 'H', box))),
  },
  'water.rdf_oo_peak': {
    id: 'water.rdf_oo_peak',
    ref: 'water.rdf_oo_peak',
    block: 'water',
    compute: (rows) => {
      const f = finals(rows);
      return f.length
        ? rdfFirstPeak(
            rdf(
              f.map((x) => x.atoms),
              'O',
              'O',
              box,
              { dr: 5 },
            ),
          )
        : null;
    },
  },
  'water.self_diffusion': {
    id: 'water.self_diffusion',
    ref: 'water.self_diffusion',
    block: 'water',
    compute: (rows) => {
      const f = finals(rows);
      if (f.length < 2) return null;
      const a = f[0],
        b = f.at(-1);
      return diffusionInitFinal(a.atoms, b.atoms, box, (b.frames - a.frames) * FRAME_FS, 'O');
    },
  },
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
          target: { value: VEL.bath, unit: 'K', note: `mean kinetic temperature of ${el} vs bath` },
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
/** Reference ids the item's metrics need (Req 19.3: a missing one stops the report). @param {string} item */
export const requiredRefs = (item) => [
  ...new Set((ITEM_METRICS[item] ?? []).map((m) => METRICS[m].ref).filter(Boolean)),
];
/** Blocks of the item's metrics. @param {string} item @param {string[]} presets */
export const metricBlocks = (item, presets) =>
  [...new Set((ITEM_METRICS[item] ?? []).map((m) => METRICS[m].block))].map((k) =>
    BLOCKS[k](presets),
  );
