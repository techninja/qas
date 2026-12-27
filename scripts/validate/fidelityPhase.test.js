/** Fidelity_Report `--phase` and timing-budget tests. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { parseArgs } from './fidelity.js';
import { fidelitySpec } from './fidelityPlan.js';
import { casesFor } from './tests/baseline.js';
import { activeExperiments } from './tests/experiments.js';
import { APPROVED_540, NO_APPROVALS } from './tests/approvalFixture.js';
import { createRegistry } from './registry.js';
import { block } from './matrixTests.js';
import { budgetCheck, phaseBlockers } from './fidelityGate.js';
import { ARGV, BASE, CAND, ITEM } from './fidelityTestData.js';
import { runReport } from './fidelityTestHarness.js';

const APPROVED = [
  '# UPGRADE_TODO',
  '',
  '## Approved Threshold Updates',
  '',
  '| Test | Key | Old | New | Reference | Maintainer |',
  '|---|---|---|---|---|---|',
  '| T2 | ke_ratio | 4.0 | 4.5 | bond.H-O.D | alice |',
  '',
].join('\n');

/** Registry with T22 (over budget at 5.1 ms), T25 (in budget), and phase-A test T99. */
function phaseRegistry() {
  const reg = createRegistry(),
    benchCalls = [];
  const bench = (id, ms, target) => (ctx) => {
    benchCalls.push([id, ctx.config]);
    return {
      pass: ms <= target,
      metrics: { mean_ms: ms, p95_ms: ms },
      expected: `mean_ms<=${target}`,
    };
  };
  reg.test({
    id: 'T22',
    kind: 'target',
    exclusive: true,
    run: bench('T22', 5.1, 4),
  });
  reg.test({
    id: 'T25',
    kind: 'target',
    exclusive: true,
    run: bench('T25', 6, 8),
  });
  reg.test({
    id: 'T99',
    kind: 'target',
    phase: 'A',
    matrix: [block('r', { scene: 'water_cluster', frames: 10 })],
    check: (rows) => ({
      pass: rows.length === 1,
      metrics: { value: rows[0].value },
    }),
  });
  reg.test({
    id: 'T98',
    kind: 'target',
    phase: 'B',
    run: () => ({ pass: true }),
  });
  return { reg, benchCalls };
}
const BUDGET_OK = APPROVED.replace(
  '| T2 | ke_ratio | 4.0 | 4.5 | bond.H-O.D | alice |',
  '| T22 | mean_ms | 4 | 5.5 | measured 5.1 ms | alice |',
);
test('--phase: phase blocks and Seed_Sweep in the one sweep, timings, budget line blocks accept', async () => {
  // **Validates: Requirements 2.2, 6.4, 6.5**
  assert.equal(parseArgs([...ARGV, '--phase', 'a']).phase, 'A');
  assert.throws(() => parseArgs([...ARGV, '--phase', 'E']), /--phase must be one of/);
  const { reg, benchCalls } = phaseRegistry();
  const r = await runReport({
    t2Ke: 1,
    argv: [...ARGV, '--phase', 'A'],
    registry: reg,
  });
  assert.equal(r.error, null);
  const s = r.sidecar;
  assert.deepEqual([r.runs, r.calls.builds, r.calls.spawns], [1, 1, 1]);
  const ids = r.calls.specs[0].blocks.map((b) => b.id);
  assert.ok(ids.includes('phase_T99.r') && ids.includes('SEED.T4') && ids.includes('T1.r0'));
  assert.ok(!ids.some((id) => id.startsWith('phase_T98')), 'phase-B test not in a phase-A report');
  for (const b of r.calls.specs[0].blocks) assert.deepEqual(b.axes.preset, [BASE, CAND], b.id);
  assert.equal(s.realismGain, true);
  assert.equal(s.verdict, 'keep-baseline');
  assert.deepEqual(
    s.phase.targets.map((t) => [
      t.id,
      t.results[BASE].metrics.value,
      t.results[CAND].metrics.value,
    ]),
    [['T99', 1, 2]],
  );
  assert.equal(s.phase.seedSweep[CAND].T4.length, 6);
  assert.deepEqual(benchCalls, [
    ['T22', CAND],
    ['T25', CAND],
  ]);
  assert.deepEqual(
    s.phase.timings.map((t) => t.status),
    ['measured', 'measured', 'not registered', 'not registered'],
  );
  assert.deepEqual(s.phase.blockers, [
    'budget exceeded: T22 mean_ms=5.1 > 4; no approved Threshold_Update, baseline kept',
  ]);
  const md = r.writes.get(join(r.dir, `${ITEM}-20240102.md`));
  assert.match(md, /## Phase A/);
  assert.match(md, /- budget exceeded: T22 mean_ms=5\.1 > 4/);
  assert.match(md, /\| T53 \| not registered \|/);
  assert.ok(r.log.some((l) => l.startsWith('budget exceeded: T22')));
  // An approved Threshold_Update stating the measured cost lifts the block.
  const ok = await runReport({
    t2Ke: 1,
    md: BUDGET_OK,
    argv: [...ARGV, '--phase', 'A'],
    registry: phaseRegistry().reg,
  });
  assert.equal(ok.sidecar.verdict, 'accept');
  assert.deepEqual(ok.sidecar.phase.blockers, []);
  assert.equal(ok.sidecar.phase.timings[0].budget.approved, true);
});
test('budget gating: an approval below the measured cost does not count; T22/T25 must stay Target_Tests', () => {
  // **Validates: Requirements 3.5, 6.3, 6.5**
  const r = { pass: false, metrics: { mean_ms: 5.1 }, expected: 'mean_ms<=4' };
  assert.equal(budgetCheck('T22', r, BUDGET_OK.replace('| 5.5 |', '| 5.0 |')).approved, false);
  assert.equal(budgetCheck('T22', r, BUDGET_OK).approved, true);
  assert.equal(budgetCheck('T22', { ...r, pass: true }, '').exceeded, false);
  assert.match(
    budgetCheck('T48', { pass: false, metric: 'no bench line', expected: 'mean_ms<=2' }, '').line,
    /T48 no measurement/,
  );
  const reg = createRegistry();
  reg.test({ id: 'T22', kind: 'gate', run: () => ({ pass: true }) });
  assert.deepEqual(phaseBlockers([], reg, ''), [
    'T22 is not registered as a Target_Test',
    'T25 is not registered as a Target_Test',
  ]);
  const loose = [
    {
      test: 'T2',
      key: 'ke_ratio',
      value: 5,
      baseline40a8639: 4,
      direction: 'max',
    },
  ];
  assert.match(
    phaseBlockers([], { get: () => ({ kind: 'target' }) }, '', loose)[0],
    /^threshold rule: T2\.ke_ratio: 5 is looser/,
  );
});
test('the fold plan follows the approvals: T5 and T9 are multi-run blocks only once approved', () => {
  const ids = (/** @type {string} */ md) =>
    fidelitySpec(
      'bond_table',
      [BASE, CAND],
      [],
      [],
      casesFor(md),
      activeExperiments(md),
    ).spec.blocks.map((b) => b.id);
  assert.notDeepEqual(ids(APPROVED_540), ids(NO_APPROVALS));
});
