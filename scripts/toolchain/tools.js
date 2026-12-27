/**
 * Required_Tools table for the Rust/Wasm toolchain (design Component 1).
 * Re-exports the pure version and planning functions.
 * @module scripts/toolchain/tools
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './probe.js';

export { parseVersion, compareVersions, formatVersion } from './version.js';
export { evaluateTool, planInstall, dependencyOrder, commandLine } from './plan.js';

/** Directory holding `rust-toolchain.toml`, relative to the repo root. */
export const KERNEL_DIR = 'wasm-kernel';

const RUSTUP_URL = 'https://sh.rustup.rs';
const RUSTUP_INSTALL = `curl --proto '=https' --tlsv1.2 -sSf ${RUSTUP_URL} | sh -s -- -y --no-modify-path --default-toolchain none`;

/**
 * Read the pinned channel from a `rust-toolchain.toml` text.
 * @param {string} text
 * @returns {string | null}
 */
export function parseChannel(text) {
  const m = /^\s*channel\s*=\s*"([^"]+)"/m.exec(text);
  return m ? m[1] : null;
}

/**
 * Pinned channel from `wasm-kernel/rust-toolchain.toml`, or null if absent.
 * @param {string} [root]
 * @returns {string | null}
 */
export function readChannel(root = ROOT) {
  try {
    return parseChannel(readFileSync(join(root, KERNEL_DIR, 'rust-toolchain.toml'), 'utf8'));
  } catch {
    return null;
  }
}

/**
 * The `playwright` devDependency range from package.json, or null.
 * @param {string} [root]
 * @returns {string | null}
 */
export function readPlaywrightRange(root = ROOT) {
  try {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    return pkg.devDependencies?.playwright ?? null;
  } catch {
    return null;
  }
}

/**
 * Build the Required_Tools table.
 * @param {{ ci?: boolean, root?: string }} [opts] - `ci` adds `--with-deps` to the Chromium install.
 * @returns {import('./plan.js').ToolSpec[]}
 */
export function requiredTools({ ci = false, root = ROOT } = {}) {
  const channel = readChannel(root);
  const pinned = channel && /^\d+\.\d+(\.\d+)?$/.test(channel) ? channel : null;
  const playwrightBin = join(root, 'node_modules', '.bin', 'playwright');
  return [
    {
      name: 'node',
      probe: { bin: process.execPath, args: ['--version'] },
      regex: /v(\d+)\.(\d+)\.(\d+)/,
      minimum: '24.0.0',
      install: null,
      hint: 'Install Node.js >= 24 (https://nodejs.org) and re-run.',
      deps: [],
    },
    {
      name: 'rustup',
      probe: { bin: 'rustup', args: ['--version'] },
      regex: /rustup (\d+)\.(\d+)\.(\d+)/,
      minimum: '1.28.0',
      install: { bin: 'sh', args: ['-c', RUSTUP_INSTALL] },
      deps: [],
    },
    {
      name: 'rust toolchain',
      // Via rustup, so a non-rustup rustc on PATH cannot stand in for the pinned toolchain.
      probe: {
        bin: 'rustup',
        args: ['run', pinned ?? channel ?? 'stable', 'rustc', '--version'],
        cwd: KERNEL_DIR,
      },
      regex: /rustc (\d+)\.(\d+)\.(\d+)/,
      minimum: pinned,
      exact: Boolean(pinned),
      install: { bin: 'rustup', args: ['toolchain', 'install'], cwd: KERNEL_DIR },
      deps: ['rustup'],
    },
    {
      name: 'wasm32 target',
      probe: { bin: 'rustup', args: ['target', 'list', '--installed'], cwd: KERNEL_DIR },
      regex: null,
      match: /^wasm32-unknown-unknown$/m,
      minimum: null,
      install: {
        bin: 'rustup',
        args: ['target', 'add', 'wasm32-unknown-unknown'],
        cwd: KERNEL_DIR,
      },
      deps: ['rust toolchain'],
    },
    {
      name: 'wasm-pack',
      probe: { bin: 'wasm-pack', args: ['--version'] },
      regex: /wasm-pack (\d+)\.(\d+)\.(\d+)/,
      minimum: '0.13.1',
      // From KERNEL_DIR so rustup's cargo proxy uses the pinned toolchain; rustup
      // is installed with `--default-toolchain none`, so the repo root has none.
      install: { bin: 'cargo', args: ['install', 'wasm-pack', '--locked'], cwd: KERNEL_DIR },
      deps: ['rust toolchain'],
    },
    {
      name: 'Playwright Chromium',
      probe: {
        bin: process.execPath,
        args: [join(root, 'scripts', 'toolchain', 'probe-playwright.js')],
      },
      regex: /Version (\d+)\.(\d+)\.(\d+)/,
      minimum: readPlaywrightRange(root),
      install: {
        bin: playwrightBin,
        args: ['install', ...(ci ? ['--with-deps'] : []), 'chromium'],
      },
      deps: ['node'],
    },
  ];
}

/** Required_Tools for local (non-CI) runs. */
export const TOOLS = requiredTools();
