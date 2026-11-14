/**
 * Clearstack spec extensions for QAS.
 * Adds Rust/Wasm sub-build triggered by .rs / .toml changes in wasm-kernel/.
 * @see docs/clearstack/SPEC_WORKFLOW.md
 */

import { runExtCmd } from '@techninja/clearstack/lib/check.js';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)));

/** @type {import('@techninja/clearstack/lib/check.js').Check[]} */
export default [
  {
    key: 'wasm',
    name: 'Rust/Wasm kernel build',
    watchExts: ['.rs', '.toml'],
    watchPaths: ['wasm-kernel'],
    run: (opts) =>
      runExtCmd('Rust/Wasm kernel build', 'node scripts/build-wasm.js', {
        ...opts,
        cwd: root,
        ignorePaths: ['wasm-kernel/pkg', 'wasm-kernel/target'],
      }),
  },
];
