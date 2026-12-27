/**
 * Tests of the per-seed phase report, the `phase` / `secondary` registry
 * fields, the checkpoint summary, and the phase scaffold files (task 1.20).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { bandOf, seedReport, withinBand } from './phaseReport.js';
import { buildJson, createRegistry, formatTable, main } from './registry.js';
import { checkpoints } from './registryPhase.js';
const ENTRY = { id: 'x.len', value: 100, unit: 'pm', uncertainty: 2 };
const RATE = {
  id: 'x.k',
  value: 1e-12,
  unit: 'cm3/s',
  uncertainty: 1e-13,
  quantity: 'rate_constant',
};
/** Stubbed Matrix_Row of one seed carrying metric value `v`. */
const row = (seed, v, extra = {}) => ({ block: 'b', seed, status: 'ok', value: v, ...extra });
const metric = (rs) => rs[0].value;
test('Reference_Tolerance band is uncertainty + 5 % of |ref|, edges inclusive', () => {
  const b = bandOf(ENTRY);
  assert.equal(b.kind, 'reference');
  assert.deepEqual([b.lo, b.hi], [93, 107]);
  assert.equal(b.text, '100 ± 7 pm');
  assert.ok(withinBand(107, b) && withinBand(93, b));
  assert.ok(!withinBand(107.01, b) && !withinBand(NaN, b));
});
test('Rate_Tolerance band is a factor of 3', () => {
  const b = bandOf(RATE, { rate: true });
  assert.equal(b.kind, 'rate');
  assert.ok(withinBand(3e-12, b) && withinBand(1e-12 / 3, b));
  assert.ok(!withinBand(3.1e-12, b) && !withinBand(0, b));
  assert.match(b.text, /^×\/÷3 of 1e-12 cm3\/s$/);
});
test('seedReport passes only when every seed passes', () => {
  const ok = seedReport([row(1, 100), row(2, 104), row(3, 96)], {
    metric,
    entry: ENTRY,
    name: 'r',
  });
  assert.equal(ok.pass, true);
  assert.deepEqual(
    ok.seeds.map((s) => [s.seed, s.metric, s.reference, s.band, s.pass]),
    [
      ['1', 100, 100, '100 ± 7 pm', true],
      ['2', 104, 100, '100 ± 7 pm', true],
      ['3', 96, 100, '100 ± 7 pm', true],
    ],
  );
  const bad = seedReport([row(1, 100), row(2, 120)], { metric, entry: ENTRY, name: 'r' });
  assert.equal(bad.pass, false);
  assert.deepEqual(bad.metrics, { summary: 'r: 1✓ 2✗', seeds: '1/2' });
  assert.deepEqual(bad.expected, { 'x.len': '100 ± 7 pm' });
  assert.equal(
    bad.detail,
    'seed 1: PASS r=100 ref=100 band=100 ± 7 pm\n  seed 2: FAIL r=120 ref=100 band=100 ± 7 pm',
  );
});
test('seedReport fails a seed on an error row, a throwing metric, or no rows', () => {
  const rows = [row(1, 100), row(2, 100, { status: 'error', error: 'boom' }), row(3, undefined)];
  const r = seedReport(rows, { metric, entry: ENTRY });
  assert.deepEqual(
    r.seeds.map((s) => s.pass),
    [true, false, false],
  );
  assert.equal(r.seeds[1].error, 'error: boom');
  assert.match(r.seeds[2].error ?? '', /no metric/);
  const none = seedReport([], { metric, entry: ENTRY });
  assert.equal(none.pass, false);
  assert.equal(none.detail, 'no Matrix_Rows');
});
test('property: seedReport pass ⇔ every seed metric lies in the band', () => {
  fc.assert(
    fc.property(
      fc.array(fc.double({ min: 80, max: 120, noNaN: true }), { minLength: 1, maxLength: 8 }),
      (vs) => {
        const r = seedReport(
          vs.map((v, i) => row(i, v)),
          { metric, entry: ENTRY },
        );
        assert.equal(r.seeds.length, vs.length);
        assert.equal(
          r.pass,
          vs.every((v) => Math.abs(v - 100) <= 7),
        );
      },
    ),
  );
});
test('registry validates phase and secondary', () => {
  const reg = createRegistry();
  const run = () => ({ pass: true });
  reg.test({ id: 'A', kind: 'target', run, phase: 'A' });
  reg.test({ id: 'B', kind: 'target', run, phase: ['B', 'C'], secondary: true });
  for (const [def, re] of [
    [{ phase: 'E' }, /phase must be/],
    [{ phase: [] }, /phase must be/],
    [{ phase: ['A', 'A'] }, /phase must be/],
    [{ secondary: 'yes' }, /secondary must be a boolean/],
    [{ kind: 'gate', secondary: true }, /only a target/],
  ])
    assert.throws(() => reg.test({ id: 'X', kind: 'target', run, ...def }), re);
});
test('secondary tests are reported but are not checkpoint blockers', async () => {
  const reg = createRegistry();
  const res = (pass) => () => ({ pass, metrics: { k: 1 } });
  reg.test({ id: 'T1', kind: 'target', phase: 'D', run: res(true) });
  reg.test({ id: 'T2', kind: 'target', phase: 'D', run: res(false) });
  reg.test({ id: 'T65', kind: 'target', phase: 'D', secondary: true, run: res(false) });
  reg.test({ id: 'G', kind: 'gate', run: res(true) });
  const out = [];
  const code = await main(['--json'], { registry: reg, out: (s) => out.push(s), err: () => {} });
  assert.equal(code, 0);
  const doc = JSON.parse(out[0]);
  assert.deepEqual(doc.checkpoints, {
    D: {
      tests: ['T1', 'T2', 'T65'],
      passed: 1,
      blockers: ['T2'],
      secondary: [{ id: 'T65', pass: false, metrics: { k: 1 } }],
    },
  });
  assert.equal(doc.results.find((r) => r.id === 'T65').secondary, true);
  assert.equal('phase' in doc.results.find((r) => r.id === 'G'), false);
  const table = formatTable(doc.results);
  assert.match(table, /^T65 {5}target\* /m);
  assert.match(table, /checkpoint D: 1\/3 passed, blockers: T2, secondary \(not blocking\): T65✗/);
  assert.deepEqual(buildJson([]).checkpoints, {});
  assert.deepEqual(
    checkpoints([
      { id: 'S', kind: 'target', pass: false, secondary: true, phase: 'A', metrics: {} },
    ]).A.blockers,
    [],
  );
});
test('phase files export register/PHASE and register only tests of their phase', async () => {
  for (const f of [
    'phaseA1',
    'phaseA2',
    'phaseA3',
    'phaseA4',
    'phaseB',
    'phaseB2',
    'phaseC',
    'phaseD',
    'extras',
  ]) {
    const m = await import(`./tests/${f}.js`);
    assert.equal(typeof m.register, 'function', f);
    assert.ok('PHASE' in m, f);
    const reg = createRegistry();
    m.register(reg);
    assert.equal(reg.list().length, m.TESTS.length, f);
    for (const t of reg.list())
      if (!('phase' in (m.TESTS.find((d) => d.id === t.id) ?? {})))
        assert.equal(t.phase, m.PHASE, `${f} ${t.id}`);
  }
  const { registerPhase } = await import('./registryPhase.js');
  const reg = createRegistry();
  const run = () => ({ pass: true });
  registerPhase(
    reg,
    [
      { id: 'P', kind: 'target', run },
      { id: 'Q', kind: 'target', run, phase: 'B' },
    ],
    'C',
  );
  assert.deepEqual(
    reg.list().map((t) => t.phase),
    ['C', 'B'],
  );
});
