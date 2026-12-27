import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { childEnv, resolveBin } from '../toolchain/probe.js';
import { finalEnv } from './env.js';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const KERNEL = resolve(ROOT, 'wasm-kernel');
export const MINUTE = 60_000;

/** Run one non-interactive command with the shared deterministic environment. */
export function run(argv, options = {}) {
  const [bin, ...args] = argv;
  const env = finalEnv(childEnv(), options.env, options.unset);
  const executable = bin === 'node' ? process.execPath : resolveBin(bin, env);
  if (!executable) throw new Error(`${bin}: not found on PATH or in the cargo bin directory`);
  const shown = [bin, ...args].join(' ');
  console.log(`\n── ${options.label ?? shown}`);
  const result = spawnSync(
    process.execPath,
    [
      fileURLToPath(new URL('./childProcess.js', import.meta.url)),
      JSON.stringify({ executable, args, timeoutMs: options.timeoutMs ?? 45 * MINUTE }),
    ],
    {
      cwd: options.cwd ?? ROOT,
      env,
      shell: false,
      stdio: ['ignore', 'inherit', 'inherit'],
    },
  );
  if (result.error) throw result.error;
  if (result.status === 124) throw new Error(`${shown}: timed out`);
  if (result.signal) throw new Error(`${shown}: wrapper killed by ${result.signal}`);
  if (result.status !== 0) throw new Error(`${shown}: exited ${result.status}`);
}

/** Run wrapper commands in order and report a useful failure. */
export function finish(main) {
  return Promise.resolve()
    .then(main)
    .catch((error) => {
      console.error(`\nfinal check failed: ${error.message}`);
      process.exitCode = 1;
    });
}
