/**
 * Phase B Target_Test T48, registered by `phaseB.js` (its TESTS list).
 * This module registers nothing itself.
 *
 * - T48 (Req 26.1, 26.2): `water_liquid --bench` per-frame cost of the
 *   Charge_Model preset (`ctx.config`, default `sqe-dsf`) against `baseline`
 *   in the same T48 invocation; passes when the cost ratio is ≤ 2.0.
 *   `sqe-dsf` and `eeqbc-dsf` are always timed in the same invocation and
 *   reported only when not the candidate (tasks 5.34, 5.34.5). Each run's `bench_phases` line gives the Charge_Model and
 *   Electrostatics_Solver fractions of the frame time (`bench.rs`,
 *   `physics/phase.rs`) and the mean CG and adjoint iterations per solve.
 *
 * Timing method (stable on the development machine, an Apple Silicon laptop
 * on mains power with no other heavy process): one untimed warm-up run, then
 * T48_REPS rounds; each round runs every preset once as a single `qas_sim`
 * process of T48_FRAMES frames, one at a time (never in parallel), with the
 * preset order rotated by one per round so no preset always runs first or
 * last. Per preset the reported mean frame time and fractions are the
 * medians over rounds; the gated ratio is the median over rounds of the
 * per-round ratio (candidate / baseline of the same round), which cancels
 * slow drifts of the machine's speed. Measured on 2026-11-26 (two T48
 * runs): per-round `sqe-dsf` ratios 1.704–1.765, medians 1.754 and 1.737.
 *
 * Writes `.check/t534/bench.json` (preset → mean_ms, fractions, iterations,
 * ratio), the input task 5.34.5 reuses.
 * @module scripts/validate/tests/phaseBT48
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SimError, run as defaultRun, stderrDetail } from '../harness.js';
import { parseBench } from './perf.js';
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
export const T48_JSON = resolve(dirname(fileURLToPath(import.meta.url)), '../../../.check/t534/bench.json');
const PHASE_KEYS = ['charge_frac', 'elec_frac', 'rest_frac', 'cg_iters', 'adj_iters', 'solves', 'adj_solves'];
/**
 * Parse the `bench_phases k=v …` line of `--bench` stdout; null if absent
 * or a key is missing or not a number.
 * @param {string} stdout @returns {Record<string, number> | null}
 */
export function parsePhases(stdout) {
  const line = String(stdout ?? '').split('\n').map((l) => l.trim()).find((l) => l.startsWith('bench_phases '));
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
  Array.from({ length: reps }, (_, r) => presets.map((_, k) => /** @type {[number, string]} */ ([r, presets[(k + r) % presets.length]]))).flat();
/** Presets of a T48 invocation: baseline, candidate, report-only. @param {{ config?: string | null }} ctx */
export function t48Presets(ctx = {}) {
  const cand = ctx.config && ctx.config !== 'baseline' ? ctx.config : T48_DEFAULT;
  return { cand, presets: [...new Set(['baseline', cand, ...T48_REPORT_ONLY])] };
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
  const meanOf = (/** @type {number} */ rep, /** @type {string} */ p) => runs.find((x) => x.rep === rep && x.preset === p)?.mean_ms;
  for (const p of presets) {
    const mine = runs.filter((x) => x.preset === p);
    /** @type {Record<string, number>} */ const row = { mean_ms: r4(median(mine.map((x) => x.mean_ms))) };
    for (const k of PHASE_KEYS) row[k] = r4(median(mine.map((x) => Number(x[k]))));
    const ratios = reps.map((r) => /** @type {number} */ (meanOf(r, p)) / /** @type {number} */ (meanOf(r, 'baseline')));
    row.ratio = r4(median(ratios));
    row.ratio_min = r4(Math.min(...ratios));
    row.ratio_max = r4(Math.max(...ratios));
    table[p] = row;
  }
  const ratio = table[cand].ratio;
  return { pass: ratio <= T48_BUDGET, ratio, table };
}
/**
 * T48: interleaved `--bench` rounds under `baseline`, the candidate and
 * `eeqbc-dsf`; gate on the candidate's median per-round ratio.
 * @param {{ config?: string | null }} [ctx] @param {typeof defaultRun} [run]
 * @param {{ frames?: number, reps?: number, write?: ((path: string, data: unknown) => void) | null }} [opts]
 */
export async function runT48(ctx = {}, run = defaultRun, opts = {}) {
  const { frames = T48_FRAMES, reps = T48_REPS, write = writeJson } = opts;
  const { cand, presets } = t48Presets(ctx);
  const args = (/** @type {string} */ p, n = frames) => [T48_SCENE, String(n), '--bench', '--config', p];
  /** @type {any[]} */ const runs = [];
  try {
    await run(args('baseline', Math.max(1, Math.round(frames / 5))));
    for (const [rep, preset] of benchPlan(presets, reps)) {
      const { stdout } = await run(args(preset));
      const b = parseBench(stdout);
      const ph = parsePhases(stdout);
      if (!b || !ph) return { pass: false, metric: 'no bench line', expected: T48_EXPECTED, detail: `${preset}: ${stdout.slice(0, 200)}` };
      runs.push({ rep, preset, mean_ms: b.mean_ms, ...ph });
    }
  } catch (e) {
    if (!(e instanceof SimError)) throw e;
    return { pass: false, metrics: { exit: e.code }, expected: T48_EXPECTED, detail: stderrDetail(e.stderr) };
  }
  const s = summarizeT48(runs, cand, presets);
  const t = s.table;
  if (write) write(T48_JSON, { scene: T48_SCENE, frames, reps, candidate: cand, budget: T48_BUDGET, method: 'median over interleaved rounds; ratio = median per-round candidate/baseline', presets: t, runs });
  const pct = (/** @type {number} */ x) => `${(100 * x).toFixed(1)}%`;
  return {
    pass: s.pass,
    metrics: {
      ratio: s.ratio,
      baseline_ms: t.baseline.mean_ms,
      [`${cand}_ms`]: t[cand].mean_ms,
      charge_frac: t[cand].charge_frac,
      elec_frac: t[cand].elec_frac,
      ...Object.fromEntries(T48_REPORT_ONLY.filter((p) => p !== cand).map((p) => [`${p}_ratio`, t[p].ratio])),
    },
    expected: T48_EXPECTED,
    detail: [
      `${cand}/baseline = ${s.ratio} (rounds ${t[cand].ratio_min}–${t[cand].ratio_max}) → ${s.pass ? 'PASS' : 'FAIL'}; ${reps} interleaved rounds × ${frames} frames, medians`,
      ...presets.map((p) =>
        `${p}${T48_REPORT_ONLY.includes(p) && p !== cand ? ' (report only)' : ''}: mean_ms=${t[p].mean_ms} ratio=${t[p].ratio} charge=${pct(t[p].charge_frac)} elec=${pct(t[p].elec_frac)} rest=${pct(t[p].rest_frac)} cg_iters=${t[p].cg_iters} adj_iters=${t[p].adj_iters}`,
      ),
    ].join('\n  '),
  };
}
/** Write `data` as JSON to `path`, creating its directory. @param {string} path @param {unknown} data */
function writeJson(path, data) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
}
/** @type {import('../registry.js').TestDef} */
export const T48 = Object.freeze({
  id: 'T48',
  kind: 'target',
  exclusive: true,
  name: 'water_liquid --bench: Charge_Model preset ≤ 2.0× baseline, with Charge_Model/Electrostatics_Solver fractions',
  run: (/** @type {any} */ ctx) => runT48(ctx),
});
