import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseTestShard, testShardArgs } from './testShard.js';

test('an unset shard keeps the authoritative Node run exhaustive', () => {
  assert.equal(parseTestShard(undefined), null);
  assert.deepEqual(testShardArgs(''), []);
});

test('a valid CI shard becomes one Node test-runner argument', () => {
  assert.equal(parseTestShard('2/3'), '2/3');
  assert.deepEqual(testShardArgs('2/3'), ['--test-shard=2/3']);
});

test('invalid and out-of-range shards are rejected', () => {
  for (const value of ['x', '0/3', '4/3', '1/0'])
    assert.throws(() => parseTestShard(value), /QAS_NODE_TEST_SHARD/);
});
