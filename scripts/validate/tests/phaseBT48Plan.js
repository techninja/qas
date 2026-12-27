/** T48 interleaving plan and statistics split from phaseBT48.js. */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const T48_SCENE = 'water_liquid';
export const T48_FRAMES = 100;
export const T48_REPS = 5;
/** Budget: candidate mean frame time ≤ T48_BUDGET × baseline. */
export const T48_BUDGET = 2;
export const T48_EXPECTED = `ratio<=${T48_BUDGET}`;
/** Candidate when `ctx.config` is unset or `baseline`. */
export const T48_DEFAULT = 'sqe-dsf';
/**
 * Timed in the same invocation, reported only (except the one that is the
 * candidate), so `.check/t534/bench.json` always holds the `sqe-dsf` vs
 * `eeqbc-dsf` head to head the task 5.27 Phase B report reads.
 */
export const T48_REPORT_ONLY = Object.freeze(['sqe-dsf', 'eeqbc-dsf']);
/** Output of the per-preset table (task 5.34.5 input). */
export const T48_JSON = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../.check/t534/bench.json',
);
const PHASE_KEYS = [
  'charge_frac',
  'elec_frac',
  'rest_frac',
  'cg_iters',
  'adj_iters',
  'solves',
  'adj_solves',
];
/**
 * Parse the `bench_phases k=v …` line of `--bench` stdout; null if absent
 * or a key is missing or not a number.
 * @param {string} stdout @returns {Record<string, number> | null}
 */
export function parsePhases(stdout) {
  const line = String(stdout ?? '')
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.startsWith('bench_phases '));
  if (!line) return null;
  /** @type {Record<string, number>} */ const out = {};
  for (const kv of line.split(/\s+/).slice(1)) {
    const [k, v] = kv.split('=');
    out[k] = Number(v);
  }
  return PHASE_KEYS.every((k) => Number.isFinite(out[k])) ? out : null;
}
/** Median of a non-empty list. @param {number[]} xs */
export const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
/**
 * Interleaved run order: round r runs `presets` rotated left by r.
 * @param {readonly string[]} presets @param {number} reps @returns {[number, string][]}
 */
export const benchPlan = (presets, reps) =>
  Array.from({ length: reps }, (_, r) =>
    presets.map((_, k) => /** @type {[number, string]} */ ([r, presets[(k + r) % presets.length]])),
  ).flat();
/** Presets of a T48 invocation: baseline, candidate, report-only. @param {{ config?: string | null }} ctx */
export function t48Presets(ctx = {}) {
  const cand = ctx.config && ctx.config !== 'baseline' ? ctx.config : T48_DEFAULT;
  return {
    cand,
    presets: [...new Set(['baseline', cand, ...T48_REPORT_ONLY])],
  };
}
const r4 = (/** @type {number} */ x) => +x.toFixed(4);
/**
 * T48 summary from per-run measurements `{ rep, preset, mean_ms, …phases }`.
 * @param {{ rep: number, preset: string, mean_ms: number } & Record<string, number|string>[]} runs
 * @param {string} cand @param {readonly string[]} presets
 */
export function summarizeT48(runs, cand, presets) {
  /** @type {Record<string, Record<string, number>>} */ const table = {};
  const reps = [...new Set(runs.map((x) => x.rep))];
  const meanOf = (/** @type {number} */ rep, /** @type {string} */ p) =>
    runs.find((x) => x.rep === rep && x.preset === p)?.mean_ms;
  for (const p of presets) {
    const mine = runs.filter((x) => x.preset === p);
    /** @type {Record<string, number>} */ const row = {
      mean_ms: r4(median(mine.map((x) => x.mean_ms))),
    };
    for (const k of PHASE_KEYS) row[k] = r4(median(mine.map((x) => Number(x[k]))));
    const ratios = reps.map(
      (r) => /** @type {number} */ (meanOf(r, p)) / /** @type {number} */ (meanOf(r, 'baseline')),
    );
    row.ratio = r4(median(ratios));
    row.ratio_min = r4(Math.min(...ratios));
    row.ratio_max = r4(Math.max(...ratios));
    table[p] = row;
  }
  const ratio = table[cand].ratio;
  return { pass: ratio <= T48_BUDGET, ratio, table };
}
