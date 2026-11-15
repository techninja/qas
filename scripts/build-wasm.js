#!/usr/bin/env node
/**
 * Build the Rust/Wasm physics kernel and copy output to src/vendor/wasm-kernel/.
 * Run: node scripts/build-wasm.js
 */

import { execSync } from 'node:child_process';
import { cpSync, rmSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const kernelDir = resolve(root, 'wasm-kernel');
const outDir = resolve(root, 'src/vendor/wasm-kernel');

console.log('🦀 Building wasm-kernel...');
execSync('wasm-pack build --target web --out-dir pkg --release', {
  cwd: kernelDir,
  stdio: 'inherit',
});

if (existsSync(outDir)) rmSync(outDir, { recursive: true });
cpSync(resolve(kernelDir, 'pkg'), outDir, { recursive: true });

import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const wasm = readFileSync(resolve(outDir, 'wasm_kernel_bg.wasm'));
const hash = createHash('sha256').update(wasm).digest('hex').slice(0, 8);
console.log(`✅ wasm-kernel → src/vendor/wasm-kernel/  sha256=${hash}`);
