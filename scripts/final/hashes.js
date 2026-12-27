#!/usr/bin/env node
/** Golden_Test, Start_Hash_Test, Property 1, and manifest coverage. */
import { option, rejectUnknown } from './args.js';
import { finish, KERNEL, MINUTE, run } from './runner.js';

export const HASH_GROUPS = Object.freeze(['golden', 'start', 'property', 'manifest']);

function runHashGroup(group, shard) {
  const cargo = (target, label, env = {}) =>
    run(['cargo', 'test', '--release', '--features', 'cli', '--test', target], {
      cwd: KERNEL,
      label,
      timeoutMs: 70 * MINUTE,
      env,
    });
  if (group === 'golden') return cargo('determinism', 'Golden_Test: every legacy fixture');
  if (group === 'start') {
    const env = shard ? { QAS_START_SHARD: shard } : {};
    const label = shard
      ? `Start_Hash_Test: shard ${shard}`
      : 'Start_Hash_Test: every manifest cell';
    return cargo('start_hashes', label, env);
  }
  if (group === 'property') return cargo('subatomic_inactive', 'Property 1: layer-off regressions');
  if (group === 'manifest') {
    const shardArgs = shard ? ['--shard', shard] : [];
    const label = shard
      ? `start manifest: shard ${shard}`
      : 'start manifest: all scenes and presets, no unrecorded baseline';
    return run(['node', 'scripts/golden/capture-start.js', '--check', ...shardArgs], {
      label,
      timeoutMs: 70 * MINUTE,
    });
  }
  throw new Error(`unknown hash group: ${group}`);
}

await finish(() => {
  const argv = process.argv.slice(2);
  rejectUnknown(argv, ['--group', '--shard']);
  const group = option(argv, '--group');
  const shard = option(argv, '--shard');
  for (const selected of group ? [group] : HASH_GROUPS) runHashGroup(selected, shard);
});
