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
const WORKER_SCOPE = [
  'src/sim/simWorker.js',
  'src/sim/ehtSolver.js',
  'src/sim/ehtLowdin.js',
  'src/sim/simCoreReads.js',
];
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
    // Reference_Tables (subatomic-expansion Req 7.4, 7.5, 7.6, 26.4): the committed
    // JSON is cited and complete, and each generated Rust include and the
    // page module src/data/nuclides.js (task 1.13) equal it; likewise the
    // Full_Tier blob nuclides_full.bin, its include and src/data/nuclidesFull.json
    // (task 11.1); and the Ionization_Table, its include and src/data/ionization*.js
    // from the NIST ASD cache and the committed Ning–Lu CSV (task 3.17). Needs no
    // network. `node scripts/spec.js tables` runs it and the elements check
    // below; `tables nuclides` runs it alone.
    key: 'nuclides',
    parent: 'tables',
    name: 'Reference tables (Nuclide_Table JSON ↔ Rust include)',
    watchExts: ['.json', '.inc', '.bin', '.js', '.csv'],
    watchPaths: [
      'reference',
      'wasm-kernel/src/tables',
      'src/data/nuclides.js',
      'src/data/nuclidesFull.json',
      'src/data/ionization.js',
      'src/data/ionizationZ1to59.js',
      'src/data/ionizationZ60to118.js',
      'scripts/tables/subatomic/data',
    ],
    run: (opts) =>
      runExtCmd(
        'Reference tables (Nuclide_Table JSON ↔ Rust include)',
        `"${process.execPath}" scripts/tables/subatomic/check.js`,
        { ...opts, cwd: root },
      ),
  },
  {
    // Element_Display_Records (subatomic-expansion task 11.7, Req 28.1, 28.2):
    // src/data/elementsAll.js and its two halves equal a rebuild from Jmol's
    // cached PAL.java (or, without the cache, from the committed colours) and
    // the committed radii and names CSVs. Needs no network.
    key: 'elements',
    parent: 'tables',
    name: 'Element_Display_Records (elementsAll.js ↔ Jmol, Pyykkö–Atsumi, IUPAC)',
    watchExts: ['.js', '.csv'],
    watchPaths: [
      'scripts/tables/elements',
      'src/data/elementsAll.js',
      'src/data/elementsAllP1to5.js',
      'src/data/elementsAllP6to7.js',
    ],
    run: (opts) =>
      runExtCmd(
        'Element_Display_Records (elementsAll.js ↔ Jmol, Pyykkö–Atsumi, IUPAC)',
        `"${process.execPath}" scripts/tables/elements/check.js`,
        { ...opts, cwd: root },
      ),
  },
  {
    key: 'imports',
    name: IMPORTS_LABEL,
    run: (opts) =>
      checkImports(root, loadConfig(root).ignore, IMPORTS_LABEL, { ...opts, ignore: WORKER_SCOPE }),
  },
];
