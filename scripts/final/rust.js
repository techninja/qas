#!/usr/bin/env node
/** Focused Rust groups; the local default runs every non-hash target. */
import { option, rejectUnknown } from './args.js';
import { finish, KERNEL, MINUTE, run } from './runner.js';
import { integrationTargets, parseShard, shardTargets, targetArgs } from './rustTargets.js';

const BASE = ['cargo', 'test', '--release', '--features', 'cli'];
const cargo = (args, label, env = {}) =>
  run([...BASE, ...args], { cwd: KERNEL, env, label, timeoutMs: 55 * MINUTE });

await finish(() => {
  const argv = process.argv.slice(2);
  rejectUnknown(argv, ['--group', '--shard']);
  const group = option(argv, '--group');
  const shardValue = option(argv, '--shard');
  if (group && shardValue) throw new Error('use either --group or --shard');
  if (group === 'core')
    return cargo(['--lib', '--bin', 'qas_sim'], 'Rust library and CLI unit tests');
  if (group === 'docs') return cargo(['--doc'], 'Rust documentation tests');
  if (group === 'alloc') {
    const trace = process.env.QAS_ALLOC_TRACE === '1' ? { QAS_ALLOC_TRACE: '1' } : {};
    return cargo(['--test', 'alloc'], 'Rust allocation and no-allocation tests', trace);
  }
  if (group) throw new Error(`unknown Rust group: ${group}`);

  const all = integrationTargets(KERNEL);
  if (shardValue) {
    const shard = parseShard(shardValue);
    const targets = shardTargets(all, shard);
    if (!targets.length) throw new Error(`Rust shard ${shardValue} is empty`);
    return cargo(
      targetArgs(targets),
      `Rust integration shard ${shardValue} (${targets.length} targets)`,
    );
  }
  cargo(['--lib', '--bin', 'qas_sim'], 'Rust library and CLI unit tests');
  cargo(['--doc'], 'Rust documentation tests');
  cargo(['--test', 'alloc'], 'Rust allocation and no-allocation tests');
  cargo(targetArgs(all), `Rust integration tests (${all.length} focused targets)`);
});
