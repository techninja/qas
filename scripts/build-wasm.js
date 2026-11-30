#!/usr/bin/env node
/**
 * Build the Rust/Wasm physics kernel and copy output to src/vendor/wasm-kernel/.
 * Run: node scripts/build-wasm.js
 *
 * wasm-pack runs from `wasm-kernel/` so rustup picks the pinned toolchain from
 * `wasm-kernel/rust-toolchain.toml`. It and its cargo child resolve through
 * `$CARGO_HOME/bin` first, because `~/.cargo/bin` may not be on PATH.
 * @module scripts/build-wasm
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT, childEnv } from './toolchain/probe.js';
import { missingBins, missingMessage, resolveWasmToolchain } from './toolchain/wasmTools.js';

const kernelDir = resolve(ROOT, 'wasm-kernel');
const outDir = resolve(ROOT, 'src/vendor/wasm-kernel');

const tools = resolveWasmToolchain(process.env);
if (missingBins(tools).length) {
  console.error(missingMessage(tools));
  process.exit(1);
}
const wasmPack = /** @type {string} */ (tools.wasmPack);

console.log('🦀 Building wasm-kernel...');
const r = spawnSync(wasmPack, ['build', '--target', 'web', '--out-dir', 'pkg', '--release'], {
  cwd: kernelDir,
  env: childEnv(process.env),
  stdio: 'inherit',
  shell: false,
});
if (r.error || r.status !== 0) {
  console.error(
    `wasm-pack build failed${r.error ? `: ${r.error.message}` : ` (exit ${r.status})`}`,
  );
  process.exit(1);
}

if (existsSync(outDir)) rmSync(outDir, { recursive: true });
cpSync(resolve(kernelDir, 'pkg'), outDir, { recursive: true });

const wasm = readFileSync(resolve(outDir, 'wasm_kernel_bg.wasm'));
const hash = createHash('sha256').update(wasm).digest('hex').slice(0, 8);
console.log(`✅ wasm-kernel → src/vendor/wasm-kernel/  sha256=${hash}`);
