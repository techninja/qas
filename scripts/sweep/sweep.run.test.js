/**
 * Sweep_Runner tests: CLI handle, runSweep and runMatrix with a fake spawn
 * (split from sweep.test.js).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCli, BUILD_ARGS } from '../lib/cli.js';
import { parseJsonl } from './parse.js';
import { runMatrix, runSweep } from './run.js';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const FIXTURE_CSV = join(HERE, 'fixtures', 'fixture.csv');
const FIXTURE_JSONL = join(HERE, 'fixtures', 'fixture.jsonl');
const DATE = new Date(Date.UTC(2026, 0, 2, 3, 4, 5, 678));

/**
 * Fake `child_process.spawn`: records calls, and for each one runs `behave`
 * to get an exit code (and optional stdout/stderr) emitted asynchronously.
 * @param {(cmd: string, args: string[]) => Promise<{code: number, stdout?: string, stderr?: string}> | {code: number, stdout?: string, stderr?: string}} behave
 */
function fakeSpawn(behave) {
  /** @type {{cmd: string, args: string[]}[]} */
  const calls = [];
  const spawn = (/** @type {string} */ cmd, /** @type {string[]} */ args) => {
    calls.push({ cmd, args });
    const p = Object.assign(new EventEmitter(), {
      stdout: Object.assign(new EventEmitter(), { setEncoding() {} }),
      stderr: Object.assign(new EventEmitter(), { setEncoding() {} }),
    });
    setImmediate(async () => {
      const r = await behave(cmd, args);
      if (r.stdout) p.stdout.emit('data', r.stdout);
      if (r.stderr) p.stderr.emit('data', r.stderr);
      p.emit('close', r.code);
    });
    return p;
  };
  return { spawn: /** @type {any} */ (spawn), calls };
}

/** Fake qas_sim behaviour: copy the fixture pair to `--matrix-out <prefix>`. */
async function simWritesFixture(/** @type {string[]} */ args, code = 0) {
  const prefix = args[args.indexOf('--matrix-out') + 1];
  await copyFile(FIXTURE_CSV, `${prefix}.csv`);
  await copyFile(FIXTURE_JSONL, `${prefix}.jsonl`);
  return { code, stdout: '', stderr: 'matrix cells=2 cap=512 blocks=1 threads=1\n' };
}

const tmp = () => mkdtemp(join(tmpdir(), 'qas-sweep-'));

describe('createCli', () => {
  const which = () => '/fake/cargo';

  it('builds once per process across concurrent and later calls', async () => {
    const { spawn, calls } = fakeSpawn(() => ({ code: 0 }));
    const cli = createCli({ spawn, which });
    const [a, b] = await Promise.all([cli.buildCli(), cli.buildCli()]);
    const c = await cli.buildCli();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].cmd, '/fake/cargo');
    assert.deepEqual(calls[0].args, BUILD_ARGS);
    assert.ok(a.endsWith(join('release', 'qas_sim')));
    assert.equal(a, b);
    assert.equal(a, c);
  });

  it('does not cache a failed build', async () => {
    let n = 0;
    const { spawn, calls } = fakeSpawn(() => ({ code: n++ === 0 ? 101 : 0 }));
    const cli = createCli({ spawn, which });
    await assert.rejects(cli.buildCli(), /exited with 101/);
    await cli.buildCli();
    await cli.buildCli();
    assert.equal(calls.length, 2);
  });

  it('fails when cargo is not found', async () => {
    const { spawn, calls } = fakeSpawn(() => ({ code: 0 }));
    const cli = createCli({ spawn, which: () => null });
    await assert.rejects(cli.buildCli(), /cargo: not found/);
    assert.equal(calls.length, 0);
  });

  it('runSim captures output and passes the exit code through', async () => {
    const { spawn } = fakeSpawn(() => ({ code: 4, stdout: 'out', stderr: 'err' }));
    const r = await createCli({ spawn, which }).runSim(['--x']);
    assert.deepEqual(r, { code: 4, stdout: 'out', stderr: 'err' });
  });

  it('runSim reports a signal kill (null code) as 1', async () => {
    const { spawn } = fakeSpawn(() => ({ code: /** @type {any} */ (null) }));
    assert.equal((await createCli({ spawn, which }).runSim([])).code, 1);
  });
});

describe('runSweep', () => {
  it('builds once for several sweeps and parses the written JSONL', async () => {
    const dir = await tmp();
    try {
      const { spawn, calls } = fakeSpawn((cmd, args) =>
        cmd === '/fake/cargo' ? { code: 0 } : simWritesFixture(args),
      );
      const cli = createCli({ spawn, which: () => '/fake/cargo' });
      const r1 = await runSweep(['--matrix', 'seed=+0,+1'], { name: 'k', date: DATE, dir, cli });
      const r2 = await runSweep(['--matrix', 'seed=+0'], { name: 'k2', date: DATE, dir, cli });
      assert.equal(calls.filter((c) => c.cmd === '/fake/cargo').length, 1);
      assert.equal(calls.length, 3);
      assert.deepEqual(calls[1].args, [
        '--matrix',
        'seed=+0,+1',
        '--matrix-out',
        join(dir, 'k-20260102T030405Z'),
      ]);
      assert.equal(r1.code, 0);
      assert.equal(r1.cells, 2);
      assert.equal(r1.written, true);
      assert.equal(r1.csvPath, join(dir, 'k-20260102T030405Z.csv'));
      assert.equal(r1.jsonlPath, join(dir, 'k-20260102T030405Z.jsonl'));
      assert.deepEqual(r1.rows, parseJsonl(readFileSync(FIXTURE_JSONL, 'utf8')));
      assert.equal(r2.jsonlPath, join(dir, 'k2-20260102T030405Z.jsonl'));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('passes a non-zero qas_sim exit code through, with or without output', async () => {
    const dir = await tmp();
    try {
      const writes = {
        buildCli: async () => 'bin',
        runSim: (/** @type {string[]} */ args) => simWritesFixture(args, 3),
      };
      const r = await runSweep(['--matrix', 'a=1'], { name: 'x', date: DATE, dir, cli: writes });
      assert.equal(r.code, 3);
      assert.equal(r.rows.length, 2);

      const silent = {
        buildCli: async () => 'bin',
        runSim: async () => ({ code: 2, stdout: '', stderr: 'bad axis' }),
      };
      const s = await runSweep(['--matrix', 'a=1'], { name: 'x', date: DATE, dir, cli: silent });
      // The earlier same-second output was cleared, so nothing counts as written.
      assert.equal(s.code, 2);
      assert.equal(s.written, false);
      assert.deepEqual(s.rows, []);
      assert.equal(s.cells, null);
      assert.equal(existsSync(s.csvPath), false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('propagates a build failure without running qas_sim', async () => {
    let runs = 0;
    const cli = {
      buildCli: async () => {
        throw new Error('cargo exited with 101');
      },
      runSim: async () => ({ code: 0, stdout: '', stderr: '', runs: runs++ }),
    };
    const dir = await tmp();
    try {
      await assert.rejects(runSweep(['--matrix', 'a=1'], { dir, cli }), /101/);
      assert.equal(runs, 0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('runMatrix', () => {
  it('writes the spec next to the outputs and runs it with --matrix-file', async () => {
    const dir = await tmp();
    try {
      /** @type {string[][]} */
      const seen = [];
      const cli = {
        buildCli: async () => 'bin',
        runSim: async (/** @type {string[]} */ args) => {
          seen.push(args);
          return { code: 0, stdout: '', stderr: '' };
        },
      };
      const spec = { name: 'grid', blocks: [{ name: 'b', axes: { seed: [1] } }] };
      const r = await runMatrix(spec, {
        date: DATE,
        dir,
        cli,
        maxCells: 8,
        threads: 2,
        noTiming: true,
      });
      const prefix = join(dir, 'grid-20260102T030405Z');
      assert.equal(r.matrixPath, `${prefix}.matrix.json`);
      assert.deepEqual(JSON.parse(await readFile(r.matrixPath, 'utf8')), spec);
      assert.deepEqual(seen[0], [
        '--matrix-file',
        r.matrixPath,
        '--max-cells',
        '8',
        '--threads',
        '2',
        '--no-timing',
        '--matrix-out',
        prefix,
      ]);
      const unnamed = await runMatrix({ blocks: [] }, { date: DATE, dir, cli });
      assert.equal(unnamed.matrixPath, join(dir, 'matrix-20260102T030405Z.matrix.json'));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
