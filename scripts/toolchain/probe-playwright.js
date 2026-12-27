#!/usr/bin/env node
/**
 * Playwright Chromium probe: prints `Version x.y.z` of the installed
 * `playwright` package and exits 1 unless its Chromium binary exists.
 * Read-only; never downloads anything.
 * @module scripts/toolchain/probe-playwright
 */
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
try {
  const { version } = require('playwright/package.json');
  const { chromium } = await import('playwright');
  const exe = chromium.executablePath();
  if (!exe || !existsSync(exe)) {
    console.log(`Version ${version}\nchromium missing: ${exe || '(no path)'}`);
    process.exit(1);
  }
  console.log(`Version ${version}\nchromium ${exe}`);
} catch (e) {
  console.log(`playwright not installed: ${e instanceof Error ? e.message : e}`);
  process.exit(1);
}
