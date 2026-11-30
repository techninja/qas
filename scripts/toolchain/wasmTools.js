/**
 * Wasm build toolchain resolution (side effects: `accessSync` only).
 * Resolves `wasm-pack`, `cargo`, and `rustc` to absolute paths through the
 * Toolchain_Probe search order (`$CARGO_HOME/bin` first, then PATH), so the
 * build works in a shell whose PATH lacks the cargo bin dir.
 * @module scripts/toolchain/wasmTools
 */
import { resolveBin, searchDirs } from './probe.js';

/**
 * @typedef {object} WasmToolchain
 * @property {string | null} wasmPack - Absolute path, or null when not found.
 * @property {string | null} cargo - Absolute path, or null when not found.
 * @property {string | null} rustc - Absolute path, or null when not found.
 * @property {string[]} searched - Directories searched, in order.
 */

/** Binary names keyed by WasmToolchain field. */
const BINS = /** @type {const} */ ({ wasmPack: 'wasm-pack', cargo: 'cargo', rustc: 'rustc' });

/**
 * Resolve the binaries the wasm build needs.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {WasmToolchain}
 */
export function resolveWasmToolchain(env = process.env) {
  return {
    wasmPack: resolveBin(BINS.wasmPack, env),
    cargo: resolveBin(BINS.cargo, env),
    rustc: resolveBin(BINS.rustc, env),
    searched: searchDirs(env),
  };
}

/**
 * Names of the binaries that were not resolved.
 * @param {WasmToolchain} tools
 * @returns {string[]}
 */
export function missingBins(tools) {
  return Object.entries(BINS)
    .filter(([key]) => !tools[/** @type {keyof typeof BINS} */ (key)])
    .map(([, bin]) => bin);
}

/**
 * Error text for a toolchain with missing binaries: each missing name, every
 * searched directory one per line, and the install command.
 * @param {WasmToolchain} tools
 * @returns {string}
 */
export function missingMessage(tools) {
  const dirs = tools.searched.length ? tools.searched : ['(none: PATH is empty)'];
  return [
    `wasm build toolchain incomplete, not found: ${missingBins(tools).join(', ')}`,
    'searched:',
    ...dirs.map((d) => `  ${d}`),
    'install: npm run toolchain:install',
  ].join('\n');
}
