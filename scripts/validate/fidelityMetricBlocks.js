/** Metric reference and block selection split from fidelityMetrics.js. */
import { BLOCKS, ITEM_METRICS } from './fidelityScenes.js';
import { METRICS } from './fidelityMetrics.js';

/** Reference ids the item's metrics need (Req 19.3: a missing one stops the report). @param {string} item */
export const requiredRefs = (item) => [
  ...new Set((ITEM_METRICS[item] ?? []).map((m) => METRICS[m].ref).filter(Boolean)),
];
/** Blocks of the item's metrics. @param {string} item @param {string[]} presets */
export const metricBlocks = (item, presets) =>
  [...new Set((ITEM_METRICS[item] ?? []).map((m) => METRICS[m].block))].map((k) =>
    BLOCKS[k](presets),
  );
