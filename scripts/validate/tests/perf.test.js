/**
 * Unit tests for T22 (`--bench` parsing, check, harness wiring) with
 * synthetic stdout and an injected `runCase`. No CLI is spawned.
 * **Validates: Requirements 17.2**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../registry.js';
import { createHarness } from '../harness.js';
import {
  ARGS,
  checkBench,
  EXPECTED,
  parseBench,
  register,
  runPerf,
  runPerfKnallgas3d,
  T25_ARGS,
  T25_EXPECTED,
  T25_TARGET_MS,
  TARGET_MS,
} from './perf.js';

test('parseBench reads the bench line', () => {
  assert.deepEqual(parseBench('bench mean_ms=1.734 p95_ms=3.210\n'), {
    mean_ms: 1.734,
    p95_ms: 3.21,
  });
  assert.deepEqual(parseBench('noise\nbench mean_ms=12 p95_ms=20.500'), {
    mean_ms: 12,
    p95_ms: 20.5,
  });
});

test('parseBench returns null for missing or malformed lines', () => {
  for (const s of [
    '',
    'frame\tke\n0\t1',
    'bench mean_ms=abc p95_ms=1.0',
    'bench mean_ms=1.0',
    'bench p95_ms=1 mean_ms=1',
    undefined,
  ])
    assert.equal(parseBench(/** @type {any} */ (s)), null, String(s));
});

test('checkBench passes iff mean ≤ 4 ms', () => {
  assert.equal(TARGET_MS, 4);
  const at = checkBench('bench mean_ms=4.000 p95_ms=9.000');
  assert.equal(at.pass, true);
  assert.deepEqual(at.metrics, { mean_ms: 4, p95_ms: 9 });
  assert.equal(at.expected, EXPECTED);
  assert.equal(checkBench('bench mean_ms=4.001 p95_ms=5.000').pass, false);
  assert.deepEqual(checkBench('garbage'), {
    pass: false,
    metric: 'no bench line',
    expected: EXPECTED,
  });
});

test('runPerf runs water_cluster 500 --bench with the context config', async () => {
  const calls = [];
  const runCase = async (args, check) => (
    calls.push(args),
    check('bench mean_ms=1.500 p95_ms=3.000', '')
  );
  const r = await runPerf({ config: 'cfgA' }, /** @type {any} */ (runCase));
  assert.equal(r.pass, true);
  assert.deepEqual(calls, [[...ARGS, '--config', 'cfgA']]);
  await runPerf({}, /** @type {any} */ (runCase));
  assert.deepEqual(calls[1], [...ARGS, '--config', 'baseline']);
});

test('a non-zero qas_sim exit gives a failed result with stderr detail', async () => {
  const h = createHarness({
    buildCli: async () => 'bin',
    runSim: async () => ({ code: 3, stdout: '', stderr: 'panic: boom' }),
  });
  const r = await runPerf({}, h.runCase);
  assert.equal(r.pass, false);
  assert.match(String(r.detail), /panic: boom/);
});

test('register adds T22 and T25 as exclusive Target_Tests', () => {
  const reg = createRegistry();
  register(reg);
  for (const id of ['T22', 'T25']) {
    const t = reg.get(id);
    assert.equal(t?.kind, 'target', id);
    assert.equal(t?.exclusive, true, id);
    assert.equal(typeof t?.run, 'function', id);
  }
});

test('T25 runs knallgas_3d 200 --spark --bench against 8 ms', async () => {
  assert.equal(T25_TARGET_MS, 8);
  assert.equal(T25_EXPECTED, 'mean_ms<=8');
  const calls = [];
  const runCase = async (args, check) => (
    calls.push(args),
    check('bench mean_ms=8.000 p95_ms=9.000', '')
  );
  const r = await runPerfKnallgas3d({}, /** @type {any} */ (runCase));
  assert.equal(r.pass, true);
  assert.equal(r.expected, T25_EXPECTED);
  assert.deepEqual(calls, [[...T25_ARGS, '--config', 'baseline']]);
  assert.equal(checkBench('bench mean_ms=8.001 p95_ms=9.000', T25_TARGET_MS).pass, false);
});
