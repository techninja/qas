import { readdirSync } from 'node:fs';
import { join } from 'node:path';

/** Hash/golden targets run in the separately bounded hash group. */
export const HASH_TARGETS = Object.freeze(['determinism', 'start_hashes', 'subatomic_inactive']);
/** Allocation coverage is intentionally isolated because it is the longest non-hash target. */
export const SLOW_TARGETS = Object.freeze(['alloc']);

/** Parse a one-based I/N shard. */
export function parseShard(value) {
  const match = /^(\d+)\/(\d+)$/.exec(value ?? '');
  if (!match) throw new Error(`--shard must be I/N, got ${value ?? ''}`);
  const index = Number(match[1]);
  const total = Number(match[2]);
  if (index < 1 || index > total) throw new Error(`--shard must satisfy 1 <= I <= N, got ${value}`);
  return { index, total };
}

/** Stable round-robin partition for bounded CI jobs. */
export function shardTargets(targets, { index, total }) {
  return [...targets].sort().filter((_, position) => position % total === index - 1);
}

/** Every root Rust integration target except the separately run hash targets. */
export function integrationTargets(kernelDir) {
  return readdirSync(join(kernelDir, 'tests'), { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.rs'))
    .map((entry) => entry.name.slice(0, -3))
    .filter((name) => !HASH_TARGETS.includes(name) && !SLOW_TARGETS.includes(name))
    .sort();
}

/** Cargo arguments selecting a set of integration targets exactly once. */
export function targetArgs(targets) {
  return targets.flatMap((target) => ['--test', target]);
}
