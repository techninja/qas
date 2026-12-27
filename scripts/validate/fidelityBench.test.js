/**
 * Tests for the Phase B Charge_Model cost table (`fidelityBench.js`, task
 * 5.34.5, Req 26.1, 26.2).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BENCH_PRESETS, benchSection, loadChargeModelBench } from './fidelityBench.js';
import { evaluatePhase } from './fidelityPhase.js';
import { renderMarkdown } from './fidelityReport.js';
import { createRegistry } from './registry.js';
import { T48_JSON } from './tests/phaseBT48.js';

const row = (mean_ms, ratio, charge_frac, elec_frac, cg_iters, adj_iters) => ({
  mean_ms,
  charge_frac,
  elec_frac,
  rest_frac: 1 - charge_frac - elec_frac,
  cg_iters,
  adj_iters,
  solves: 100,
  adj_solves: 100,
  ratio,
  ratio_min: ratio,
  ratio_max: ratio,
});
const BENCH = {
  scene: 'water_liquid',
  frames: 100,
  reps: 5,
  candidate: 'sqe-dsf',
  method: 'median over interleaved rounds',
  presets: {
    baseline: row(22.3, 1, 0, 0, 0, 0),
    'sqe-dsf': row(39.1, 1.737, 0.0404, 0.3742, 8.89, 0),
    'eeqbc-dsf': row(66.6, 2.987, 0.6602, 0, 10.26, 9.91),
  },
  runs: [],
};
const reader = (/** @type {unknown} */ doc) => () =>
  typeof doc === 'string' ? doc : JSON.stringify(doc);

test('loadChargeModelBench: reads the T48 table, keeps the compared fields', () => {
  const b = loadChargeModelBench({ read: reader(BENCH) });
  assert.equal(b.status, 'ok');
  assert.equal(b.path, T48_JSON);
  assert.deepEqual(Object.keys(b.presets ?? {}), [...BENCH_PRESETS]);
  assert.deepEqual(b.presets?.['eeqbc-dsf'], {
    mean_ms: 66.6,
    ratio: 2.987,
    charge_frac: 0.6602,
    elec_frac: 0,
    cg_iters: 10.26,
    adj_iters: 9.91,
  });
});

test('loadChargeModelBench: missing file, bad JSON, and missing fields never throw', () => {
  const gone = loadChargeModelBench({
    read: () => {
      throw new Error('ENOENT');
    },
  });
  assert.equal(gone.status, 'missing');
  assert.equal(loadChargeModelBench({ read: reader('{') }).status, 'invalid');
  const noSqe = structuredClone(BENCH);
  delete noSqe.presets['sqe-dsf'];
  noSqe.presets['eeqbc-dsf'].adj_iters = null;
  const bad = loadChargeModelBench({ read: reader(noSqe) });
  assert.equal(bad.status, 'invalid');
  assert.match(String(bad.detail), /sqe-dsf\.mean_ms/);
  assert.match(String(bad.detail), /eeqbc-dsf\.adj_iters/);
  assert.match(
    benchSection(bad).join('\n'),
    /Not available \(invalid: .*\); run `node scripts\/validate\.js T48`/,
  );
});

test('Phase B report carries the bench table; other phases do not read it', async () => {
  const reg = createRegistry();
  const base = {
    tests: [],
    missingModules: [],
    presets: ['baseline', 'eeqbc-dsf'],
    rows: [],
    md: '',
    registry: reg,
    variant: () => [],
  };
  let reads = 0;
  const read = () => (reads++, JSON.stringify(BENCH));
  const a = await evaluatePhase({ ...base, phase: 'A', benchDeps: { read } });
  assert.equal(reads, 0);
  assert.equal('chargeModelBench' in a, false);
  const b = await evaluatePhase({ ...base, phase: 'B', benchDeps: { read } });
  assert.equal(reads, 1);
  assert.equal(b.chargeModelBench?.status, 'ok');
  const md = renderMarkdown({
    item: 'x',
    canonicalItem: 'x',
    generated: 'now',
    baseline: 'baseline',
    candidate: 'eeqbc-dsf',
    sweep: { cells: 0, jsonlPath: 'r.jsonl' },
    referenceVersion: 'v1',
    referenceIds: [],
    verdict: 'keep-baseline',
    realismGain: false,
    score: { base: 0, cand: 0 },
    baselineTests: {
      required: [],
      base: 0,
      cand: 0,
      failing: [],
      unapproved: [],
      missing: [],
      knownFailures: [],
      results: { base: {}, cand: {} },
    },
    metrics: [],
    unmeasured: [],
    failingDetails: [],
    method: [],
    phase: b,
  });
  assert.match(md, /### Charge_Model cost \(T48, `\.check\/t534\/bench\.json`\)/);
  assert.match(md, /\| sqe-dsf \| 39\.1 \| 1\.737 \| 4\.0% \| 37\.4% \| 8\.89 \| 0 \|/);
  assert.match(md, /\| eeqbc-dsf \| 66\.6 \| 2\.987 \| 66\.0% \| 0\.0% \| 10\.26 \| 9\.91 \|/);
  assert.match(md, /eeqbc-dsf: Electrostatics_Solver 0 % because/);
});
