/**
 * Validation_Suite registry tests: matrix-backed tests, the shared
 * Matrix_Sweep and exclusive tests (split from registry.test.js).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runMatrix } from '../sweep/run.js';
import { block, rowsFor } from './matrixTests.js';
import { createRegistry, main } from './registry.js';

// ── Helpers ───────────────────────────────────────────────────────────────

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

// ── Matrix_Sweep-backed tests (Req 7.6, 22.29) ────────────────────────────

/** Cartesian product of axis value lists, as `{axis: value}` cells. */
const cells = (/** @type {Record<string, unknown[]>} */ axes) =>
  Object.entries(axes).reduce(
    (acc, [k, vs]) => acc.flatMap((c) => vs.map((v) => ({ ...c, [k]: v }))),
    [{}],
  );

/**
 * Stub CLI_Harness: `runSim` reads `--matrix-file`, writes one JSONL row per
 * Matrix_Cell (scene `bad` gives an `error` row), and counts its spawns.
 */
function stubCli() {
  const calls = { builds: 0, spawns: 0, specs: /** @type {any[]} */ ([]) };
  const cli = {
    buildCli: async () => void calls.builds++,
    async runSim(/** @type {string[]} */ args) {
      calls.spawns++;
      const spec = JSON.parse(await readFile(args[args.indexOf('--matrix-file') + 1], 'utf8'));
      calls.specs.push(spec);
      const prefix = args[args.indexOf('--matrix-out') + 1];
      const rows = spec.blocks.flatMap((/** @type {any} */ b) =>
        cells(b.axes).map((c) => {
          const bad = c.scene === 'bad';
          return {
            block: b.id,
            coords: [],
            ...c,
            status: bad ? 'error' : 'ok',
            error: bad ? 'unknown scene bad' : null,
          };
        }),
      );
      await writeFile(`${prefix}.csv`, '');
      await writeFile(`${prefix}.jsonl`, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
      return {
        code: rows.some((r) => r.status === 'error') ? 1 : 0,
        stdout: '',
        stderr: `matrix cells=${rows.length}\n`,
      };
    },
  };
  return { cli, calls };
}

/** `main` deps that route matrix-backed tests through the real `runMatrix` and a stub CLI. */
async function matrixDeps() {
  const dir = await mkdtemp(join(tmpdir(), 'qas-validate-'));
  const { cli, calls } = stubCli();
  const runMatrixDep = (/** @type {any} */ spec, /** @type {any} */ opts) =>
    runMatrix(spec, { ...opts, dir, cli });
  return {
    calls,
    deps: { runMatrix: runMatrixDep },
    cleanup: () => rm(dir, { recursive: true, force: true }),
  };
}

test('any number of matrix-backed tests run as one Matrix_Sweep; each gets its own rows', async () => {
  for (const n of [1, 2, 5]) {
    const { calls, deps, cleanup } = await matrixDeps();
    try {
      const reg = buildRegistry([
        { kind: 'gate', outcome: 'pass', async: false, metrics: {}, expected: {}, detail: '' },
      ]);
      /** @type {Record<string, any[]>} */
      const seen = {};
      for (let i = 0; i < n; i++) {
        const id = `M${i}`;
        reg.test({
          id,
          kind: i % 2 ? 'target' : 'gate',
          matrix: [
            block('a', { scene: 'knallgas', seed: [1, 2], frames: 20 }),
            block('b', { scene: ['water'], seed: [i] }),
          ],
          check(rows) {
            seen[id] = rows;
            const a = rowsFor(rows, 'a'),
              b = rowsFor(rows, 'b');
            return {
              pass: a.length === 2 && b.length === 1 && b[0].seed === i,
              metrics: { rows: rows.length },
            };
          },
        });
      }
      const { code, out } = await runMain(['--json', '--config', 'cfgA'], reg, deps);
      assert.equal(calls.spawns, 1, `one qas_sim spawn for ${n} matrix tests`);
      assert.equal(code, 0);
      const doc = JSON.parse(out[0]);
      assert.ok(
        doc.results.every((/** @type {any} */ r) => r.pass),
        JSON.stringify(doc.results),
      );
      assert.equal(calls.specs[0].blocks.length, 2 * n);
      assert.ok(
        calls.specs[0].blocks.every((/** @type {any} */ b) => b.axes.preset[0] === 'cfgA'),
        '--config is the default preset',
      );
      for (let i = 0; i < n; i++)
        assert.ok(
          seen[`M${i}`].every((r) => r.preset === 'cfgA' && (r.block === 'a' || r.block === 'b')),
        );
    } finally {
      await cleanup();
    }
  }
});

test('no matrix-backed test selected: no Matrix_Sweep; an explicit preset axis wins over --config', async () => {
  const { calls, deps, cleanup } = await matrixDeps();
  try {
    const reg = createRegistry();
    reg.test({ id: 'R', kind: 'gate', run: () => ({ pass: true }) });
    reg.test({
      id: 'M',
      kind: 'gate',
      matrix: [block('a', { scene: 'k', preset: 'baseline' })],
      check: (rows) => ({ pass: rows[0].preset === 'baseline' }),
    });
    assert.equal((await runMain(['R'], reg, deps)).code, 0);
    assert.equal(calls.spawns, 0);
    assert.equal((await runMain(['--config', 'cfgA'], reg, deps)).code, 0);
    assert.equal(calls.spawns, 1);
  } finally {
    await cleanup();
  }
});

test('an error row fails only its own test with the message in detail', async () => {
  const { calls, deps, cleanup } = await matrixDeps();
  try {
    const reg = createRegistry();
    reg.test({
      id: 'Bad',
      kind: 'gate',
      matrix: [block('x', { scene: ['k', 'bad'] })],
      check: () => ({ pass: true }),
    });
    reg.test({
      id: 'Good',
      kind: 'target',
      matrix: [block('x', { scene: ['k'] })],
      check: (rows) => ({ pass: rows.length === 1 }),
    });
    const { code, out } = await runMain(['--json'], reg, deps);
    assert.equal(calls.spawns, 1);
    assert.equal(code, 1);
    const [bad, good] = JSON.parse(out[0]).results;
    assert.equal(bad.pass, false);
    assert.match(bad.detail, /block x: unknown scene bad/);
    assert.equal(good.pass, true);
  } finally {
    await cleanup();
  }
});

test('a throwing matrix runner fails every matrix-backed test; registration validates blocks', async () => {
  const reg = createRegistry();
  reg.test({
    id: 'M',
    kind: 'gate',
    matrix: [block('a', { scene: 'k' })],
    check: () => ({ pass: true }),
  });
  const { code, out } = await runMain(['--json'], reg, {
    runMatrix: async () => {
      throw new Error('no cargo');
    },
  });
  assert.equal(code, 1);
  assert.match(JSON.parse(out[0]).results[0].detail, /Matrix_Sweep failed: no cargo/);

  assert.throws(
    () => reg.test({ id: 'D', kind: 'gate', matrix: [block('a', {}), block('a', {})], check() {} }),
    /duplicate block id a/,
  );
  assert.throws(
    () => reg.test({ id: 'E', kind: 'gate', matrix: [], check() {} }),
    /non-empty block list/,
  );
  assert.throws(
    () => reg.test({ id: 'F', kind: 'gate', matrix: [block('a', {})] }),
    /check must be a function/,
  );
  assert.throws(() => block('a.b', {}), /must not contain/);
});
test('exclusive run tests start only after other tests and the sweep settle, one at a time, in result order', async () => {
  const { runTests } = await import('./registry.js');
  const log = [];
  let active = 0;
  const tick = () => new Promise((r) => setTimeout(r, 5));
  const plain = (id) => ({
    id,
    kind: 'gate',
    run: async () => (log.push(`start ${id}`), await tick(), log.push(`end ${id}`), { pass: true }),
  });
  const excl = (id) => ({
    id,
    kind: 'target',
    exclusive: true,
    run: async () => {
      active++;
      log.push(`start ${id} active=${active}`);
      await tick();
      active--;
      log.push(`end ${id}`);
      return { pass: true };
    },
  });
  const tests = [
    excl('X1'),
    plain('A'),
    { id: 'M', kind: 'gate', matrix: [block('a', { scene: 'k' })], check: () => ({ pass: true }) },
    excl('X2'),
    plain('B'),
  ];
  const runMatrix = async () => (
    log.push('sweep start'),
    await tick(),
    await tick(),
    log.push('sweep end'),
    { code: 0, rows: [{ block: 'M.a', status: 'ok' }] }
  );
  const results = await runTests(tests, { config: null, seeds: null }, { runMatrix });
  assert.deepEqual(
    results.map((r) => r.id),
    ['X1', 'A', 'M', 'X2', 'B'],
  );
  const first = log.findIndex((l) => l.startsWith('start X'));
  for (const l of ['end A', 'end B', 'sweep end'])
    assert.ok(log.indexOf(l) < first, `${l} before exclusive tests`);
  assert.deepEqual(log.slice(first), [
    'start X1 active=1',
    'end X1',
    'start X2 active=1',
    'end X2',
  ]);
});
