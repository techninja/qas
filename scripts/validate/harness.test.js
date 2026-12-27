/**
 * Unit tests for the Validation_Suite harness (Req 7.2, 7.6, 7.7).
 * A fake `spawn` stands in for cargo and qas_sim; nothing real is spawned.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { createCli } from '../lib/cli.js';
import { DETAIL_MAX, SimError, createHarness, failedResult, toArgv } from './harness.js';
import { createRegistry, main } from './registry.js';

/**
 * Fake `spawn`: `cargo build …` exits 0; a qas_sim run answers with
 * `respond(args)` → `{code, stdout, stderr}`.
 * @param {(args: string[]) => {code?: number, stdout?: string, stderr?: string}} [respond]
 */
function fakeSpawn(respond = () => ({})) {
  const calls = { builds: 0, runs: /** @type {string[][]} */ ([]) };
  /** @param {string} _cmd @param {string[]} args */
  const spawn = (_cmd, args) => {
    const p = /** @type {any} */ (new EventEmitter());
    p.stdout = new PassThrough();
    p.stderr = new PassThrough();
    const isBuild = args[0] === 'build';
    if (isBuild) calls.builds++;
    else calls.runs.push(args);
    const { code = 0, stdout = '', stderr = '' } = isBuild ? {} : respond(args);
    setImmediate(() => {
      if (stdout) p.stdout.write(stdout);
      if (stderr) p.stderr.write(stderr);
      p.stdout.end();
      p.stderr.end();
      setImmediate(() => p.emit('close', code));
    });
    return p;
  };
  return { spawn, calls };
}

const fakeCli = (/** @type {Parameters<typeof fakeSpawn>[0]} */ respond) => {
  const { spawn, calls } = fakeSpawn(respond);
  return {
    cli: createCli({ spawn: /** @type {any} */ (spawn), which: () => '/fake/cargo' }),
    calls,
  };
};

test('toArgv splits whitespace strings and passes arrays through', () => {
  assert.deepEqual(toArgv('  scene 300   --bath 600 '), ['scene', '300', '--bath', '600']);
  const a = ['x', 'y z'];
  assert.equal(toArgv(a), a);
});

test('run returns stdout/stderr on exit 0', async () => {
  const { cli, calls } = fakeCli(() => ({ stdout: 'ok\n', stderr: 'log\n' }));
  const h = createHarness(cli);
  assert.deepEqual(await h.run('scene 10'), { stdout: 'ok\n', stderr: 'log\n' });
  assert.deepEqual(calls.runs, [['scene', '10']]);
});

test('run throws SimError carrying code and stderr on non-zero exit', async () => {
  const { cli } = fakeCli(() => ({ code: 101, stderr: "thread 'main' panicked at boom\n" }));
  const h = createHarness(cli);
  await assert.rejects(h.run(['scene', '1']), (e) => {
    assert.ok(e instanceof SimError);
    assert.equal(e.code, 101);
    assert.match(e.stderr, /panicked at boom/);
    assert.match(e.message, /qas_sim scene 1 exited with 101/);
    return true;
  });
});

test('failedResult puts the stderr tail in detail', () => {
  const r = failedResult({ code: 2, stderr: 'bad input\n' }, 'drift < 1%');
  assert.deepEqual(r, {
    pass: false,
    metric: 'qas_sim exit 2',
    expected: 'drift < 1%',
    detail: 'bad input',
  });
  const long = `${'a'.repeat(DETAIL_MAX)}PANIC`;
  const d = failedResult({ code: 1, stderr: long }).detail;
  assert.ok(d.endsWith('PANIC'));
  assert.ok(d.length <= DETAIL_MAX + 1);
  assert.equal(failedResult({ code: 1, stderr: '' }).expected, '-');
});

test('runCase: check on success, failed result with stderr on non-zero exit', async () => {
  const { cli } = fakeCli((args) =>
    args[0] === 'good' ? { stdout: '42' } : { code: 3, stderr: 'kaboom' },
  );
  const h = createHarness(cli);
  const ok = await h.runCase('good', (out) => ({
    pass: out === '42',
    metric: out,
    expected: '42',
  }));
  assert.deepEqual(ok, { pass: true, metric: '42', expected: '42' });
  let checked = false;
  const bad = await h.runCase(
    'bad',
    () => ((checked = true), { pass: true, metric: '', expected: '' }),
    'x',
  );
  assert.equal(checked, false);
  assert.deepEqual(bad, { pass: false, metric: 'qas_sim exit 3', expected: 'x', detail: 'kaboom' });
});

test('a registry run of N tests builds the CLI exactly once', async () => {
  const { cli, calls } = fakeCli((args) => ({ stdout: args.join(' ') }));
  const h = createHarness(cli);
  const reg = createRegistry();
  const ids = ['T1', 'T2', 'T3', 'T4'];
  for (const id of ids) {
    reg.test({
      id,
      kind: 'gate',
      run: () => h.runCase(`scene ${id}`, (out) => ({ pass: out === `scene ${id}` })),
    });
  }
  let setups = 0;
  const code = await main([], {
    registry: reg,
    out: () => {},
    err: () => {},
    setup: async () => {
      setups++;
      await cli.buildCli();
    },
  });
  assert.equal(code, 0);
  assert.equal(setups, 1);
  assert.equal(calls.builds, 1);
  assert.equal(calls.runs.length, ids.length);
});

test('a non-zero exit fails the gate and its stderr reaches the report detail', async () => {
  const { cli } = fakeCli(() => ({ code: 101, stderr: 'panicked: energy NaN' }));
  const h = createHarness(cli);
  const reg = createRegistry();
  reg.test({ id: 'G1', kind: 'gate', run: () => h.runCase('scene 1', () => ({ pass: true })) });
  let text = '';
  const code = await main(['--json'], {
    registry: reg,
    out: (s) => (text = s),
    err: () => {},
    setup: cli.buildCli,
  });
  assert.equal(code, 1);
  const [r] = JSON.parse(text).results;
  assert.equal(r.pass, false);
  assert.equal(r.detail, 'panicked: energy NaN');
  assert.deepEqual(r.metrics, { summary: 'qas_sim exit 101' });
});

test('named-test selection runs only the named tests; unknown ids exit 1 before setup', async () => {
  const { cli, calls } = fakeCli(() => ({}));
  const h = createHarness(cli);
  const reg = createRegistry();
  for (const id of ['A', 'B', 'C'])
    reg.test({ id, kind: 'target', run: () => h.runCase(id, () => ({ pass: true })) });
  let text = '';
  const code = await main(['C', 'A', '--json'], {
    registry: reg,
    out: (s) => (text = s),
    err: () => {},
    setup: cli.buildCli,
  });
  assert.equal(code, 0);
  assert.deepEqual(
    JSON.parse(text).results.map((/** @type {any} */ r) => r.id),
    ['A', 'C'],
  );
  assert.deepEqual(calls.runs, [['A'], ['C']]);
  assert.equal(calls.builds, 1);

  const errs = /** @type {string[]} */ ([]);
  let setups = 0;
  const bad = await main(['A', 'NOPE'], {
    registry: reg,
    out: () => {},
    err: (s) => errs.push(s),
    setup: () => void setups++,
  });
  assert.equal(bad, 1);
  assert.equal(setups, 0);
  assert.match(errs.join('\n'), /unknown test id\(s\): NOPE/);
  assert.match(errs.join('\n'), /valid ids: A, B, C/);
});
