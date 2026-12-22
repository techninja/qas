/**
 * Unit tests for the Check_Command (`scripts/check.js`) with a fake spawn.
 * No real stage runs.
 * **Validates: Requirements 3.1, 3.2, 3.4**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { STAGES, VALIDATE_JSON, main, parseArgs } from '../check.js';
import { DEFAULT_TIMEOUT_MS, runStages } from './run.js';

/** Stage order from Req 3.1. */
const EXPECTED_ORDER = [
  'doctor',
  'wasm',
  'cli',
  'rust-test',
  'spec',
  'node',
  'browser',
  'sweep',
  'validate',
];

/**
 * Fake spawn that records each command and fails the stages whose command
 * matches `failWhen`.
 * @param {(argv: string[]) => boolean} [failWhen]
 */
function fakeSpawn(failWhen = () => false) {
  /** @type {{ argv: string[], opts: object }[]} */
  const calls = [];
  /** @type {import('./run.js').SpawnStage} */
  const spawn = async (argv, opts) => {
    calls.push({ argv, opts });
    const fail = failWhen(argv);
    return { ok: !fail, lines: fail ? ['boom'] : [] };
  };
  return { spawn, calls };
}

/** Run `main` against a temp report dir; returns code, calls, report and logs. */
async function runMain(argv, { failWhen, stages } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'qas-check-'));
  const { spawn, calls } = fakeSpawn(failWhen);
  /** @type {string[]} */
  const logs = [];
  /** @type {string[]} */
  const errors = [];
  try {
    const code = await main(argv, {
      spawn,
      log: (s) => logs.push(s),
      error: (s) => errors.push(s),
      reportDir: dir,
      ...(stages ? { stages } : {}),
    });
    let report = null;
    try {
      report = JSON.parse(readFileSync(join(dir, 'report.json'), 'utf8'));
    } catch {
      report = null;
    }
    return { code, calls, logs, errors, report };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('STAGES are in Req 3.1 order', () => {
  assert.deepEqual(
    STAGES.map((s) => s.name),
    EXPECTED_ORDER,
  );
});

test('main runs every stage in STAGES order and exits 0 when all pass', async () => {
  const { code, calls, report } = await runMain([]);
  assert.equal(code, 0);
  const expected = STAGES.map((s) => s.cmd({ quick: false }));
  assert.deepEqual(
    calls.map((c) => c.argv),
    expected,
  );
  assert.ok(report, 'report.json written');
  assert.deepEqual(
    report.stages.map((s) => [s.name, s.status]),
    EXPECTED_ORDER.map((n) => [n, 'passed']),
  );
});

test('stage cwd is passed to spawn', async () => {
  const { calls } = await runMain(['cli']);
  const cli = calls.find((c) => c.argv.includes('build') && c.argv[0] === 'cargo');
  assert.ok(cli);
  assert.equal(/** @type {any} */ (cli.opts).cwd, 'wasm-kernel');
});

test('no stage command uses watch, server or interactive flags', () => {
  const banned = /^(--watch|-w|watch|serve|--serve|dev|start|--interactive|-i|--open)$/;
  for (const quick of [false, true]) {
    for (const s of STAGES) {
      const argv = s.cmd({ quick });
      assert.ok(argv.length > 0, `${s.name} has a command`);
      for (const a of argv) assert.doesNotMatch(a, banned, `${s.name}: ${argv.join(' ')}`);
    }
  }
});

test('validate stage writes .check/validate.json and adds --gates-only under --quick', async () => {
  const validate = STAGES.find((s) => s.name === 'validate');
  assert.deepEqual(validate.cmd({ quick: false }), [
    'node',
    'scripts/validate.js',
    '--json-out',
    VALIDATE_JSON,
  ]);
  assert.equal(VALIDATE_JSON, '.check/validate.json');
  assert.deepEqual(validate.cmd({ quick: true }), [
    'node',
    'scripts/validate.js',
    '--json-out',
    '.check/validate.json',
    '--gates-only',
  ]);
  const { calls } = await runMain(['validate', '--quick']);
  assert.deepEqual(calls.at(-1).argv, validate.cmd({ quick: true }));
});

test('unknown stage name exits 1 without running anything', async () => {
  const { code, calls, errors, report } = await runMain(['nope']);
  assert.equal(code, 1);
  assert.equal(calls.length, 0);
  assert.match(errors.join('\n'), /Unknown stage\(s\): nope/);
  assert.equal(report, null);
});

test('unknown option and bad --timeout exit 1', async () => {
  assert.equal((await runMain(['--bogus'])).code, 1);
  assert.equal((await runMain(['--timeout', '0'])).code, 1);
  assert.equal((await runMain(['--timeout', 'x'])).code, 1);
});

test('parseArgs reads stage names, --quick and --timeout', () => {
  assert.equal(parseArgs([]).timeoutMs, DEFAULT_TIMEOUT_MS);
  assert.equal(DEFAULT_TIMEOUT_MS, 45 * 60 * 1000);
  assert.deepEqual(parseArgs(['node', '--quick', '--timeout', '5']), {
    stages: ['node'],
    quick: true,
    timeoutMs: 5000,
  });
  assert.equal(parseArgs(['--timeout=2']).timeoutMs, 2000);
});

test('--timeout is forwarded to spawn in milliseconds', async () => {
  const { calls } = await runMain(['doctor', '--timeout', '7']);
  assert.equal(calls.length, 1);
  assert.equal(/** @type {any} */ (calls[0].opts).timeoutMs, 7000);
});

test('a failing non-doctor stage exits 1 and independent stages still run', async () => {
  const { code, calls, report } = await runMain([], {
    failWhen: (argv) => argv.includes('scripts/check/specStage.js'),
  });
  assert.equal(code, 1);
  // Every stage after `spec` still ran; nothing depends on `spec`.
  assert.equal(calls.length, STAGES.length);
  const byName = Object.fromEntries(report.stages.map((s) => [s.name, s]));
  assert.equal(byName.spec.status, 'failed');
  assert.deepEqual(byName.spec.tail, ['boom']);
  for (const n of EXPECTED_ORDER.filter((n) => n !== 'spec'))
    assert.equal(byName[n].status, 'passed', n);
});

test('a failing doctor skips every other stage and exits 1', async () => {
  const { code, calls, report } = await runMain([], {
    failWhen: (argv) => argv.some((a) => a.includes('doctor')),
  });
  assert.equal(code, 1);
  assert.equal(calls.length, 1);
  assert.deepEqual(
    report.stages.map((s) => s.status),
    ['failed', ...EXPECTED_ORDER.slice(1).map(() => 'skipped')],
  );
});

test('runStages with injected stages and clock reports durations', async () => {
  const stages = [
    { name: 'a', deps: [], cmd: () => ['x'] },
    { name: 'b', deps: ['a'], cmd: () => ['y'] },
    { name: 'c', deps: [], cmd: () => ['z'] },
  ];
  let t = 0;
  const { spawn } = fakeSpawn((argv) => argv[0] === 'x');
  const results = await runStages({
    stages,
    selected: ['a', 'b', 'c'],
    opts: { quick: false },
    spawn,
    log: () => {},
    now: () => (t += 1500),
  });
  assert.deepEqual(results, [
    { name: 'a', status: 'failed', durationS: 1.5, output: ['boom'] },
    { name: 'b', status: 'skipped', durationS: 0, skippedBecause: 'a' },
    { name: 'c', status: 'passed', durationS: 1.5 },
  ]);
});
