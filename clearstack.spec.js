/**
 * Clearstack spec extensions for QAS.
 * Adds Rust/Wasm sub-build triggered by .rs / .toml changes in wasm-kernel/,
 * and overrides the import-alias check to exempt worker-scope modules.
 * @see docs/clearstack/SPEC_WORKFLOW.md
 */

import { checkImports, loadConfig, runExtCmd } from '@techninja/clearstack/lib/check.js';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)));
/**
 * Modules loaded inside a Web Worker (`simWorker.js`, `ehtWorker.js` and their
 * imports). Worker scope has no page import map, so `#alias/` specifiers would
 * fail to resolve there; these files must use relative `../` imports.
 */
const WORKER_SCOPE = ['src/sim/simWorker.js', 'src/sim/ehtSolver.js', 'src/sim/ehtLowdin.js'];
const IMPORTS_LABEL = 'Import map aliases (no ../ imports)';

/** @type {import('@techninja/clearstack/lib/check.js').Check[]} */
export default [
  {
    key: 'wasm',
    name: 'Rust/Wasm kernel build',
    watchExts: ['.rs', '.toml'],
    watchPaths: ['wasm-kernel'],
    run: (opts) =>
      runExtCmd('Rust/Wasm kernel build', `"${process.execPath}" scripts/build-wasm.js`, {
        ...opts,
        cwd: root,
        ignorePaths: ['wasm-kernel/pkg', 'wasm-kernel/target'],
      }),
  },
  {
    key: 'imports',
    name: IMPORTS_LABEL,
    run: (opts) =>
      checkImports(root, loadConfig(root).ignore, IMPORTS_LABEL, { ...opts, ignore: WORKER_SCOPE }),
  },
];
