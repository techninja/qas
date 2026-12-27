import assert from 'node:assert/strict';
import { test } from 'node:test';
import { option, rejectUnknown } from './args.js';
import { CLEARED_ENV, FINAL_ENV, finalEnv } from './env.js';
import { delta, gateKind, lineCount, measureBytes } from './measure.js';
import { run } from './runner.js';
import { parseShard, shardTargets, targetArgs } from './rustTargets.js';

test('finalEnv fixes deterministic values and clears ambient suite selectors', () => {
  const base = { PATH: '/bin', CI: '0', QAS_GOLDEN_CONFIG: 'candidate', QAS_P3_SEED: '41' };
  const env = finalEnv(base);
  assert.equal(env.PATH, '/bin');
  for (const [key, value] of Object.entries(FINAL_ENV)) assert.equal(env[key], value);
  for (const key of CLEARED_ENV) assert.equal(env[key], undefined);
  assert.equal(base.QAS_GOLDEN_CONFIG, 'candidate', 'the caller is not mutated');
});

test('finalEnv applies explicit shard overrides after clearing ambient values', () => {
  const env = finalEnv({ QAS_NODE_TEST_SHARD: '1/2' }, { QAS_NODE_TEST_SHARD: '2/3' }, ['CI']);
  assert.equal(env.QAS_NODE_TEST_SHARD, '2/3');
  assert.equal(env.CI, undefined);
});

test('wrapper options require values and reject unknown arguments', () => {
  assert.equal(option(['--group', 'golden'], '--group'), 'golden');
  assert.throws(() => option(['--group'], '--group'), /requires a value/);
  assert.doesNotThrow(() => rejectUnknown(['--shard', '1\/3'], ['--shard']));
  assert.throws(() => rejectUnknown(['--quick'], ['--shard']), /unknown argument/);
});

test('Rust shards are stable, disjoint, and exhaustive', () => {
  const targets = ['zeta', 'alpha', 'gamma', 'beta', 'delta'];
  const shards = [1, 2, 3].map((index) => shardTargets(targets, { index, total: 3 }));
  assert.deepEqual(shards, [['alpha', 'gamma'], ['beta', 'zeta'], ['delta']]);
  assert.deepEqual(shards.flat().sort(), [...targets].sort());
  assert.equal(new Set(shards.flat()).size, targets.length);
  assert.deepEqual(parseShard('2/3'), { index: 2, total: 3 });
  assert.throws(() => parseShard('0/3'), /1 <= I <= N/);
  assert.deepEqual(targetArgs(['a', 'b']), ['--test', 'a', '--test', 'b']);
});

test('wrapper runner enforces a process-tree timeout', () => {
  assert.throws(
    () =>
      run(['node', '-e', 'setTimeout(() => {}, 10_000)'], {
        timeoutMs: 25,
        label: 'timeout probe',
      }),
    /timed out/,
  );
});

test('size measurements and growth use deterministic gzip byte counts', () => {
  const current = measureBytes(Buffer.from('alpha\nalpha\n'));
  const baseline = measureBytes(Buffer.from('alpha\n'));
  assert.ok(current.gzip > 0);
  assert.deepEqual(delta(current, baseline), {
    bytes: current.bytes - baseline.bytes,
    gzip: current.gzip - baseline.gzip,
  });
  assert.equal(delta(current, null), null);
});

test('File_Size_Gate classifies files and trims trailing blank lines', () => {
  assert.deepEqual(gateKind('src/a.js'), { kind: 'code', limit: 150 });
  assert.deepEqual(gateKind('src/a.test.js'), { kind: 'test', limit: 300 });
  assert.deepEqual(gateKind('docs/a.md'), { kind: 'doc', limit: 500 });
  assert.equal(gateKind('.kiro/specs/a.md'), null);
  assert.equal(gateKind('wasm-kernel/src/lib.rs'), null);
  assert.equal(lineCount('one\ntwo\n\n'), 2);
  assert.equal(lineCount(''), 0);
});
