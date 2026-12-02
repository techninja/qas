/**
 * `qas_sim` calls of the parity harness (split from knallgas.js).
 * @module scripts/parity/cli
 */
import { spawn, spawnSync } from 'node:child_process';

/** Run a process (`qas_sim` or a node leg); resolves with its exit code and combined output. */
export const run = (cmd, args) =>
  new Promise((resolve, reject) => {
    const p = spawn(cmd, args);
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('error', reject);
    p.on('close', (code) => resolve({ code, out }));
  });

/** Kernel state hash of `scene` after `f` frames with the spark at `sparkAt`. */
export const cliStateHash = (bin, scene, f, sparkAt) =>
  spawnSync(bin, [scene, String(f), '--spark-at', String(sparkAt), '--state-hash', '--no-timing'], {
    encoding: 'utf8',
  })
    .output.join('')
    .match(/HASH\t(\w+)/)[1];

/** Formula → count from the `molecules` line of a `qas_sim --molecules` run. */
export const parseMolecules = (out) => {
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
};
/** Formula → count from `qas_sim --molecules` after `n` frames. */
export const cliMolecules = (bin, scene, n, sparkAt) =>
  parseMolecules(
    spawnSync(
      bin,
      [scene, String(n), '--spark-at', String(sparkAt), '--molecules', '--no-timing'],
      {
        encoding: 'utf8',
      },
    ).output.join(''),
  );
/**
 * One CLI row: final state hash and Product_Counts of `scene` after `n`
 * frames, the ignition at `sparkAt` (null: none), under `config` (null: default).
 * @returns {{ hash: string|null, products: Record<string, number> }}
 */
export function cliRow(bin, scene, n, sparkAt, config = null) {
  const args = [scene, String(n), '--state-hash', '--molecules', '--no-timing'];
  if (sparkAt !== null) args.push('--spark-at', String(sparkAt));
  if (config) args.push('--config', config);
  const out = spawnSync(bin, args, { encoding: 'utf8' }).output.join('');
  return { hash: out.match(/HASH\t(\w+)/)?.[1] ?? null, products: parseMolecules(out) };
}
