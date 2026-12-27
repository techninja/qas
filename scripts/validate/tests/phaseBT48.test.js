/**
 * Unit tests for T48 (`phaseBT48.js`) with synthetic `--bench` stdout and an
 * injected `run`. No CLI is spawned.
 * **Validates: Requirements 26.1, 26.2**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  benchPlan,
  median,
  parsePhases,
  runT48,
  summarizeT48,
  t48Presets,
  T48_EXPECTED,
} from './phaseBT48.js';

const out = (ms, cf = 0, ef = 0) =>
  `bench mean_ms=${ms.toFixed(3)} p95_ms=${(ms * 1.1).toFixed(3)}\n` +
  `bench_phases charge_frac=${cf} elec_frac=${ef} rest_frac=${1 - cf - ef} cg_iters=8.89 adj_iters=0.00 solves=100 adj_solves=0\n`;

test('parsePhases reads every key and rejects a missing one', () => {
  const p = parsePhases(out(40, 0.04, 0.37));
  assert.equal(p?.charge_frac, 0.04);
  assert.equal(p?.elec_frac, 0.37);
  assert.equal(p?.cg_iters, 8.89);
  assert.equal(parsePhases('bench mean_ms=1 p95_ms=1'), null);
  assert.equal(parsePhases('bench_phases charge_frac=0.1 elec_frac=x'), null);
});

test('benchPlan rotates the order and runs every preset once per round', () => {
  fc.assert(
    fc.property(fc.integer({ min: 1, max: 4 }), fc.integer({ min: 1, max: 7 }), (n, reps) => {
      const ps = Array.from({ length: n }, (_, k) => `p${k}`);
      const plan = benchPlan(ps, reps);
      assert.equal(plan.length, n * reps);
      for (let r = 0; r < reps; r++) {
        const round = plan.filter(([x]) => x === r).map(([, p]) => p);
        assert.deepEqual([...round].sort(), ps);
        assert.equal(round[0], ps[r % n]);
      }
    }),
  );
});

test('t48Presets: default candidate sqe-dsf, sqe-dsf and eeqbc-dsf always timed, no duplicates', () => {
  assert.deepEqual(t48Presets({}), {
    cand: 'sqe-dsf',
    presets: ['baseline', 'sqe-dsf', 'eeqbc-dsf'],
  });
  assert.deepEqual(t48Presets({ config: 'baseline' }).cand, 'sqe-dsf');
  assert.deepEqual(t48Presets({ config: 'eeqbc-dsf' }).presets, [
    'baseline',
    'eeqbc-dsf',
    'sqe-dsf',
  ]);
  assert.deepEqual(t48Presets({ config: 'g15-lj' }).presets, [
    'baseline',
    'g15-lj',
    'sqe-dsf',
    'eeqbc-dsf',
  ]);
});

test('summarizeT48 gates on the median per-round ratio', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  const runs = [
    { rep: 0, preset: 'baseline', mean_ms: 20 },
    { rep: 0, preset: 'c', mean_ms: 38 },
    { rep: 1, preset: 'baseline', mean_ms: 30 },
    { rep: 1, preset: 'c', mean_ms: 57 },
    { rep: 2, preset: 'baseline', mean_ms: 20 },
    { rep: 2, preset: 'c', mean_ms: 50 },
  ].map((x) => ({
    ...x,
    charge_frac: 0.1,
    elec_frac: 0.2,
    rest_frac: 0.7,
    cg_iters: 9,
    adj_iters: 0,
    solves: 1,
    adj_solves: 0,
  }));
  const s = summarizeT48(runs, 'c', ['baseline', 'c']);
  // Per-round ratios 1.9, 1.9, 2.5 → median 1.9 (the ratio of medians, 50/20, would be 2.5).
  assert.equal(s.ratio, 1.9);
  assert.equal(s.pass, true);
  assert.equal(s.table.c.ratio_max, 2.5);
  assert.equal(s.table.baseline.ratio, 1);
});

test('runT48 interleaves the runs, reports fractions, and writes the table', async () => {
  const ms = { baseline: 24, 'sqe-dsf': 42, 'eeqbc-dsf': 72 };
  /** @type {string[][]} */ const calls = [];
  const run = async (/** @type {string[]} */ a) => {
    calls.push(a);
    const p = /** @type {keyof typeof ms} */ (a[4]);
    return {
      stdout: out(ms[p], p === 'baseline' ? 0 : 0.05, p === 'sqe-dsf' ? 0.37 : 0),
      stderr: '',
    };
  };
  /** @type {any} */ let written = null;
  const r = await runT48({}, /** @type {any} */ (run), {
    frames: 10,
    reps: 3,
    write: (_p, d) => (written = d),
  });
  assert.equal(calls.length, 1 + 9);
  assert.deepEqual(calls[0], ['water_liquid', '2', '--bench', '--config', 'baseline']);
  assert.deepEqual(calls[1], ['water_liquid', '10', '--bench', '--config', 'baseline']);
  assert.deepEqual(calls[4], ['water_liquid', '10', '--bench', '--config', 'sqe-dsf']);
  assert.equal(r.pass, true);
  assert.equal(r.expected, T48_EXPECTED);
  assert.equal(r.metrics?.ratio, 1.75);
  assert.equal(r.metrics?.elec_frac, 0.37);
  assert.equal(r.metrics?.['eeqbc-dsf_ratio'], 3);
  assert.match(String(r.detail), /eeqbc-dsf \(report only\)/);
  assert.equal(written.presets['sqe-dsf'].cg_iters, 8.89);
  assert.equal(written.runs.length, 9);
  // Over budget fails.
  ms['sqe-dsf'] = 49;
  assert.equal(
    (await runT48({}, /** @type {any} */ (run), { frames: 10, reps: 1, write: null })).pass,
    false,
  );
});
