/**
 * `qas_sim` calls of the parity harness (split from knallgas.js).
 * @module scripts/parity/cli
 */
import { spawnSync } from 'node:child_process';

/** Kernel state hash of `scene` after `f` frames with the spark at `sparkAt`. */
export const cliStateHash = (bin, scene, f, sparkAt) =>
  spawnSync(bin, [scene, String(f), '--spark-at', String(sparkAt), '--state-hash', '--no-timing'], {
    encoding: 'utf8',
  })
    .output.join('')
    .match(/HASH\t(\w+)/)[1];

/** Formula → count from `qas_sim --molecules` after `n` frames. */
export function cliMolecules(bin, scene, n, sparkAt) {
  const out = spawnSync(
    bin,
    [scene, String(n), '--spark-at', String(sparkAt), '--molecules', '--no-timing'],
    { encoding: 'utf8' },
  ).output.join('');
  const line = out.match(/^\s*molecules\s+(.*)$/m)?.[1] ?? '';
  return Object.fromEntries(
    line
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((t) => {
        const i = t.lastIndexOf(':');
        return [t.slice(0, i), Number(t.slice(i + 1))];
      }),
  );
}
