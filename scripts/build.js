#!/usr/bin/env node
/**
 * Build script for Cloudflare Pages deployment.
 * 1. Builds the Rust/Wasm kernel into src/vendor/wasm-kernel/
 * 2. Copies src/ → dist/, excluding dev-only files
 * 3. Copies dist/index.html → dist/404.html (SPA fallback)
 *
 * Usage: node scripts/build.js
 * @module scripts/build
 */
import { cpSync, mkdirSync, rmSync, existsSync, copyFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DIST = resolve(ROOT, 'dist');

// 1. Build Wasm kernel (skipped if vendor already present, e.g. cached in CI)
const vendorDir = resolve(ROOT, 'src/vendor/wasm-kernel');
if (!existsSync(vendorDir)) {
  console.log('🦀 Building Wasm kernel...');
  execSync('node scripts/build-wasm.js', { cwd: ROOT, stdio: 'inherit' });
} else {
  console.log('✓ Wasm kernel already built, skipping');
}

// 2. Clean and copy src/ → dist/
console.log('→ Copying src/ to dist/...');
if (existsSync(DIST)) rmSync(DIST, { recursive: true });
mkdirSync(DIST, { recursive: true });

const DEV_ONLY = new Set(['server.js', 'liveReload.js']);

cpSync(resolve(ROOT, 'src'), DIST, {
  recursive: true,
  filter: (src) => {
    const rel = src.slice(resolve(ROOT, 'src').length + 1);
    // Exclude dev server, live reload, and test fixtures
    if (DEV_ONLY.has(rel.split('/').pop())) return false;
    return true;
  },
});

// 3. SPA 404 fallback
copyFileSync(resolve(DIST, 'index.html'), resolve(DIST, '404.html'));

console.log('✓ Build complete → dist/');
