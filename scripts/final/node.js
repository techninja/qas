#!/usr/bin/env node
/** Exhaustive local Node tests or one deterministic CI shard. */
import { parseTestShard } from '../testShard.js';
import { option, rejectUnknown } from './args.js';
import { finish, MINUTE, run } from './runner.js';

await finish(() => {
  const argv = process.argv.slice(2);
  rejectUnknown(argv, ['--shard']);
  const shard = parseTestShard(option(argv, '--shard'));
  run(['node', 'scripts/test.js', 'node'], {
    label: shard ? `Node tests, shard ${shard}` : 'Node tests, exhaustive',
    env: shard ? { QAS_NODE_TEST_SHARD: shard } : {},
    timeoutMs: 30 * MINUTE,
  });
});
