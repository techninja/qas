/**
 * The CLI runs of the Phase B half-life Target_Tests (subatomic-expansion
 * task 3.15): one `qas_sim --events --comp` run per seed of a case, at most
 * one per core at a time, each accounted (`subBAccount.js`) and pooled.
 *
 * A case is `{ scene, frames, target: {z, n}, seeds: [first, count] }` with
 * optional `scale` (the `--decay-scale`; none keeps the scene's clock),
 * `xsScale` (`--cross-section-scale`) and `host: {z, n}` with `op`: the
 * Composition op every atom loaded as `host` gets at frame 0 (`--tickle`),
 * which makes the target before the first decision. The host slots come from
 * a 0-frame `--comp` run at the first seed (the scenes load their components
 * in the same slot order at every seed; a seed that did not would show up as
 * a wrong atom count).
 * @module scripts/validate/tests/subBRuns
 */
import { availableParallelism } from 'node:os';
import { run as defaultRun } from '../harness.js';
import { account, counters, emptyAccount, hostSlots, merge } from './subBAccount.js';

/** Runs at a time: one per core, one core left for the rest. */
export const POOL = Math.max(1, availableParallelism() - 1);

/**
 * `fn` over `items`, at most `limit` at a time; results in item order.
 * @template T, R @param {T[]} items @param {(x: T) => Promise<R>} fn @param {number} [limit]
 */
export async function pool(items, fn, limit = POOL) {
  /** @type {R[]} */
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** The seeds of a case. @param {[number, number]} seeds */
export const seedList = ([first, count]) => Array.from({ length: count }, (_, i) => first + i);

/**
 * The CLI arguments of case `c` at `seed`, with the frame-0 op on `slots`.
 * @param {any} c @param {number} seed @param {number[]} [slots]
 */
export function caseArgs(c, seed, slots = []) {
  const args = [
    c.scene,
    String(c.frames),
    '--events',
    '--comp',
    '--no-timing',
    '--seed',
    String(seed),
  ];
  if (c.scale !== undefined) args.push('--decay-scale', String(c.scale));
  if (c.xsScale !== undefined) args.push('--cross-section-scale', String(c.xsScale));
  for (const s of slots) args.push('--tickle', `0:${s}:${c.op}`);
  return args;
}

/**
 * Run every seed of case `c` and pool the accounts. Also returns the
 * Decay_Clock of every run (`scales`, distinct values), the events the logs
 * lost or EC could not apply (`lost`), the host slots and the wall time.
 * @param {any} c @param {typeof defaultRun} [run]
 */
export async function runSeeds(c, run = defaultRun) {
  const t0 = performance.now();
  const seeds = seedList(c.seeds);
  const load = c.host
    ? await run([c.scene, '0', '--comp', '--no-timing', '--seed', String(seeds[0])])
    : null;
  const slots = load ? hostSlots(load.stderr, c.host) : [];
  const parts = await pool(seeds, async (seed) => {
    const { stderr } = await run(caseArgs(c, seed, slots));
    return { ...account(stderr, c.target, c.frames), ...counters(stderr) };
  });
  const total = parts.reduce(merge, emptyAccount());
  const scales = [...new Set(parts.map((p) => p.scale))];
  const lost = parts.reduce((a, p) => a + p.lost, 0);
  return { ...total, scales, lost, slots, seconds: (performance.now() - t0) / 1000 };
}
