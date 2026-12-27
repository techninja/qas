/**
 * Property 4: Skip propagation and exit code.
 * **Validates: Requirements 3.3, 3.4, 3.5, 3.6**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { nextStatus } from './plan.js';

/**
 * Run a stage graph in order using nextStatus. Mirrors the runner's rule:
 * exit code is 1 iff any stage failed or was skipped.
 * @param {{ name: string, deps: string[] }[]} stages
 * @param {boolean[]} passes - Outcome each stage would have if it ran.
 * @param {boolean} useMap
 */
function simulate(stages, passes, useMap) {
  /** @type {Record<string, 'passed' | 'failed' | 'skipped'>} */
  const obj = {};
  const map = new Map();
  stages.forEach((stage, i) => {
    const decision = nextStatus(stage, useMap ? map : obj);
    const status = decision === 'skipped' ? 'skipped' : passes[i] ? 'passed' : 'failed';
    obj[stage.name] = status;
    map.set(stage.name, status);
  });
  const statuses = stages.map((s) => obj[s.name]);
  const exitCode = statuses.some((s) => s !== 'passed') ? 1 : 0;
  return { statuses, exitCode };
}

/** Random acyclic graph: stage i may depend only on stages before it. */
const graphArb = fc
  .integer({ min: 1, max: 10 })
  .chain((n) =>
    fc.tuple(
      fc.tuple(
        ...Array.from({ length: n }, (_, i) => fc.subarray(Array.from({ length: i }, (_, j) => j))),
      ),
      fc.array(fc.boolean(), { minLength: n, maxLength: n }),
      fc.boolean(),
    ),
  );

test('Property 4: skipped iff a transitive dependency would fail; exit 1 iff any non-pass', () => {
  fc.assert(
    fc.property(graphArb, ([depIdx, passes, useMap]) => {
      const stages = depIdx.map((deps, i) => ({ name: `s${i}`, deps: deps.map((d) => `s${d}`) }));
      const { statuses, exitCode } = simulate(stages, passes, useMap);

      // Independent oracle: a stage is skipped iff some transitive ancestor's
      // outcome is fail (the topmost such ancestor necessarily ran and failed).
      const ancestors = depIdx.map(() => new Set());
      depIdx.forEach((deps, i) => {
        for (const d of deps) {
          ancestors[i].add(d);
          for (const a of ancestors[d]) ancestors[i].add(a);
        }
      });
      statuses.forEach((status, i) => {
        const blocked = [...ancestors[i]].some((a) => !passes[a]);
        if (blocked) assert.equal(status, 'skipped', `s${i} should be skipped`);
        else assert.equal(status, passes[i] ? 'passed' : 'failed', `s${i} should run`);
      });

      const anyBad = statuses.some((s) => s === 'failed' || s === 'skipped');
      assert.equal(exitCode, anyBad ? 1 : 0);
    }),
    { numRuns: 500 },
  );
});

/** Stage graph shaped like Req 3.1 (doctor first, wasm → browser, cli → sweep/validate). */
const CHECK_GRAPH = [
  { name: 'doctor', deps: [] },
  { name: 'wasm', deps: ['doctor'] },
  { name: 'cli', deps: ['doctor'] },
  { name: 'rust', deps: ['doctor'] },
  { name: 'spec', deps: ['doctor'] },
  { name: 'node', deps: ['doctor'] },
  { name: 'browser', deps: ['wasm'] },
  { name: 'sweep', deps: ['cli'] },
  { name: 'validate', deps: ['cli'] },
];
const statusOf = (/** @type {string} */ failing) => {
  const passes = CHECK_GRAPH.map((s) => s.name !== failing);
  const { statuses, exitCode } = simulate(CHECK_GRAPH, passes, true);
  return { by: Object.fromEntries(CHECK_GRAPH.map((s, i) => [s.name, statuses[i]])), exitCode };
};

test('doctor failure skips every other stage (Req 3.3)', () => {
  const { by, exitCode } = statusOf('doctor');
  assert.equal(by.doctor, 'failed');
  for (const s of CHECK_GRAPH.slice(1)) assert.equal(by[s.name], 'skipped');
  assert.equal(exitCode, 1);
});

test('independent stage failure lets others run (Req 3.4)', () => {
  const { by, exitCode } = statusOf('rust');
  assert.equal(by.rust, 'failed');
  assert.ok(Object.entries(by).every(([n, s]) => n === 'rust' || s === 'passed'));
  assert.equal(exitCode, 1);
});

test('wasm failure skips browser tests (Req 3.5)', () => {
  const { by } = statusOf('wasm');
  assert.equal(by.browser, 'skipped');
  assert.equal(by.sweep, 'passed');
});

test('cli failure skips sweep and validate (Req 3.6)', () => {
  const { by } = statusOf('cli');
  assert.equal(by.sweep, 'skipped');
  assert.equal(by.validate, 'skipped');
  assert.equal(by.browser, 'passed');
});

test('all passing exits 0', () => {
  assert.equal(statusOf('none').exitCode, 0);
});

test('missing dependency result does not block; object and Map agree', () => {
  const stage = { name: 'x', deps: ['a', 'b'] };
  assert.equal(nextStatus(stage, {}), 'run');
  assert.equal(nextStatus(stage, new Map([['a', 'passed']])), 'run');
  assert.equal(nextStatus(stage, { b: 'skipped' }), 'skipped');
  assert.equal(nextStatus(stage, new Map([['b', 'failed']])), 'skipped');
});
