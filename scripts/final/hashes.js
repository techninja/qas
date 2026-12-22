#!/usr/bin/env node
/** Golden_Test, Start_Hash_Test, Property 1, and manifest coverage. */
import { option, rejectUnknown } from './args.js';
import { finish, KERNEL, MINUTE, run } from './runner.js';

export const HASH_GROUPS = Object.freeze(['golden', 'start', 'property', 'manifest']);

function runHashGroup(group) {
  const cargo = (target, label) =>
    run(['cargo', 'test', '--release', '--features', 'cli', '--test', target], {
      cwd: KERNEL,
      label,
      timeoutMs: 70 * MINUTE,
    });
  if (group === 'golden') return cargo('determinism', 'Golden_Test: every legacy fixture');
  if (group === 'start') return cargo('start_hashes', 'Start_Hash_Test: every manifest cell');
  if (group === 'property') return cargo('subatomic_inactive', 'Property 1: layer-off regressions');
  if (group === 'manifest')
    return run(['node', 'scripts/golden/capture-start.js', '--check'], {
      label: 'start manifest: all scenes and presets, no unrecorded baseline',
      timeoutMs: 70 * MINUTE,
    });
  throw new Error(`unknown hash group: ${group}`);
}

await finish(() => {
  const argv = process.argv.slice(2);
  rejectUnknown(argv, ['--group']);
  const group = option(argv, '--group');
  for (const selected of group ? [group] : HASH_GROUPS) runHashGroup(selected);
});
