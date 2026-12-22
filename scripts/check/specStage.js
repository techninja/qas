#!/usr/bin/env node
/** Run every spec scope in a fresh process to isolate the type checker. */
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** All fourteen checks, grouped exactly as the interactive spec menu groups them. */
export const SPEC_SCOPES = Object.freeze([
  'lint',
  'format',
  'code',
  'tests',
  'docs',
  'types',
  'audit',
  'wasm',
  'tables',
  'imports',
]);

/**
 * Run each group in a fresh process. Clearstack's CI merge relocates the
 * frontend jsconfig without rebasing its relative includes (TS18003), so the
 * isolated type child uses the source config path selected outside CI.
 * @param {typeof spawnSync} [spawn]
 * @returns {number}
 */
export function runSpecStage(spawn = spawnSync) {
  for (const scope of SPEC_SCOPES) {
    const env = { ...process.env };
    if (scope === 'types') delete env.CI;
    const result = spawn(process.execPath, ['scripts/check/specScope.js', scope], {
      stdio: 'inherit',
      env,
    });
    if (result.status !== 0) return result.status ?? 1;
  }
  return 0;
}

const invoked =
  process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (invoked) process.exitCode = runSpecStage();
