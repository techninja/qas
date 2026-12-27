/**
 * Tests for the Validation_Suite registry, CLI, and exit-code rule.
 *
 * Shared helpers (`specArb`, `buildRegistry`, `runMain`) drive `main` against
 * a fresh registry with injected I/O, so later suites (e.g. matrix-backed
 * tests) can reuse them by adding more `test(...)` blocks below.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import fc from 'fast-check';
import { createRegistry, main, parseArgs } from './registry.js';

// ── Generators ────────────────────────────────────────────────────────────

/** JSON-safe scalar that survives a JSON round trip unchanged (no -0, NaN, ±Inf). */
const scalarArb = fc.oneof(
  fc.integer({ min: -1e6, max: 1e6 }),
  fc
    .double({ min: -1e6, max: 1e6, noNaN: true, noDefaultInfinity: true })
    .filter((x) => !Object.is(x, -0)),
  fc.string({ maxLength: 12 }),
  fc.boolean(),
);
const keyArb = fc.stringMatching(/^[a-z][a-zA-Z0-9_]{0,7}$/);
const recordArb = fc.dictionary(keyArb, scalarArb, { maxKeys: 4, noNullPrototype: true });

/**
 * One dummy test spec: how it behaves when run.
 * `outcome`: 'pass' | 'fail' resolve a result; 'throw' throws synchronously;
 * 'reject' returns a rejected promise.
 */
const specArb = fc.record({
  kind: fc.constantFrom('gate', 'target'),
  outcome: fc.constantFrom('pass', 'fail', 'throw', 'reject'),
  async: fc.boolean(),
  metrics: recordArb,
  expected: recordArb,
  detail: fc.string({ maxLength: 20 }),
});
const specsArb = fc.array(specArb, { minLength: 0, maxLength: 12 });

// ── Helpers ───────────────────────────────────────────────────────────────

/** Expected Result for a spec, per registry.runTests semantics. */
function expectedResult(id, s) {
  if (s.outcome === 'throw' || s.outcome === 'reject')
    return { id, kind: s.kind, pass: false, metrics: {}, expected: {}, detail: `boom ${id}` };
  return {
    id,
    kind: s.kind,
    pass: s.outcome === 'pass',
    metrics: s.metrics,
    expected: s.expected,
    detail: s.detail,
  };
}

/** Fresh registry with ids T0..Tn-1 built from specs. */
function buildRegistry(specs) {
  const reg = createRegistry();
  specs.forEach((s, i) => {
    const id = `T${i}`;
    reg.test({
      id,
      kind: s.kind,
      run() {
        if (s.outcome === 'throw') throw new Error(`boom ${id}`);
        if (s.outcome === 'reject') return Promise.reject(new Error(`boom ${id}`));
        const r = {
          pass: s.outcome === 'pass',
          metrics: s.metrics,
          expected: s.expected,
          detail: s.detail,
        };
        return s.async ? Promise.resolve(r) : r;
      },
    });
  });
  return reg;
}

/** Run `main` with captured stdout/stderr and an in-memory `write`. */
async function runMain(argv, reg, extra = {}) {
  const out = [],
    err = [],
    writes = new Map();
  const code = await main(argv, {
    registry: reg,
    out: (s) => out.push(s),
    err: (s) => err.push(s),
    write: async (p, text) => void writes.set(p, text),
    ...extra,
  });
  return { code, out, err, writes };
}

// ── Property 6 ────────────────────────────────────────────────────────────

test('Property 6: exit code depends on Gate_Tests only; --json/--json-out round-trip results', async () => {
  // **Validates: Requirements 7.3, 7.4, 7.5**
  await fc.assert(
    fc.asyncProperty(
      specsArb,
      fc.option(fc.constantFrom('baseline', 'cfgA'), { nil: null }),
      async (specs, config) => {
        const reg = buildRegistry(specs);
        const argv = [
          '--json',
          '--json-out',
          'tmp/out.json',
          ...(config ? ['--config', config] : []),
        ];
        const { code, out, err, writes } = await runMain(argv, reg);

        const want = specs.map((s, i) => expectedResult(`T${i}`, s));
        const gateFailed = want.some((r) => r.kind === 'gate' && !r.pass);
        assert.equal(code, gateFailed ? 1 : 0);
        assert.deepEqual(err, []);

        assert.equal(out.length, 1);
        const doc = JSON.parse(out[0]);
        const file = writes.get(resolve('tmp/out.json'));
        assert.ok(file, '--json-out wrote the file');
        assert.deepEqual(JSON.parse(file), doc);

        assert.equal(doc.config, config ?? 'baseline');
        assert.deepEqual(doc.results, want);
        const count = (kind, pass) => want.filter((r) => r.kind === kind && r.pass === pass).length;
        assert.deepEqual(doc.gates, { passed: count('gate', true), failed: count('gate', false) });
        assert.deepEqual(doc.targets, {
          passed: count('target', true),
          failed: count('target', false),
        });
        assert.deepEqual(doc.promotionCandidates, []);
      },
    ),
    { numRuns: 200 },
  );
});

// ── Unit examples ─────────────────────────────────────────────────────────

test('a failing Target_Test alone exits 0; a failing Gate_Test exits 1', async () => {
  const base = { metrics: {}, expected: {}, detail: '', async: false };
  const onlyTargetFails = buildRegistry([
    { ...base, kind: 'gate', outcome: 'pass' },
    { ...base, kind: 'target', outcome: 'fail' },
  ]);
  assert.equal((await runMain(['--json'], onlyTargetFails)).code, 0);
  const gateThrows = buildRegistry([{ ...base, kind: 'gate', outcome: 'throw' }]);
  assert.equal((await runMain(['--json'], gateThrows)).code, 1);
});

test('--gates-only skips targets; unknown ids and bad options exit 1 on stderr', async () => {
  const base = { metrics: {}, expected: {}, detail: '', async: false, outcome: 'pass' };
  const reg = buildRegistry([
    { ...base, kind: 'gate' },
    { ...base, kind: 'target' },
  ]);
  const gates = await runMain(['--json', '--gates-only'], reg);
  assert.deepEqual(
    JSON.parse(gates.out[0]).results.map((r) => r.id),
    ['T0'],
  );

  const unknown = await runMain(['T9'], reg);
  assert.equal(unknown.code, 1);
  assert.match(unknown.err.join('\n'), /unknown test id\(s\): T9/);

  const bad = await runMain(['--nope'], reg);
  assert.equal(bad.code, 1);
  assert.match(bad.err.join('\n'), /unknown option --nope/);
});

test('--proposed (task 5.40, measurement only) reaches the run context; a default run never sets it', async () => {
  /** @type {any[]} */
  const seen = [];
  const reg = createRegistry();
  reg.test({ id: 'T0', kind: 'gate', run: (ctx) => (seen.push(ctx), { pass: true }) });
  await runMain(['--json'], reg);
  await runMain(['--json', '--proposed'], reg);
  assert.deepEqual(
    seen.map((c) => c.proposed),
    [false, true],
  );
  assert.equal(parseArgs(['--proposed']).proposed, true);
  assert.equal(parseArgs([]).proposed, false);
  assert.ok(parseArgs(['--proposed=1']).errors.length > 0);
});

test('promotionCandidates from deps appear in the JSON document', async () => {
  const reg = buildRegistry([
    { kind: 'target', outcome: 'pass', async: true, metrics: { x: 1 }, expected: {}, detail: '' },
  ]);
  const { out } = await runMain(['--json'], reg, {
    promotionCandidates: (results) => results.map((r) => r.id),
  });
  assert.deepEqual(JSON.parse(out[0]).promotionCandidates, ['T0']);
});

test('promotion candidates are printed in the table', async () => {
  const reg = buildRegistry([
    { kind: 'target', outcome: 'pass', async: false, metrics: {}, expected: {}, detail: '' },
  ]);
  const { out } = await runMain([], reg, { promotionCandidates: () => ['T0'] });
  assert.match(out.join('\n'), /promotion candidates: T0/);
  const none = await runMain([], reg);
  assert.doesNotMatch(none.out.join('\n'), /promotion candidates/);
});
