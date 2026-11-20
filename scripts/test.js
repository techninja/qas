#!/usr/bin/env node
/**
 * test.js — unified test runner
 *
 * Usage:
 *   npm test                        # run all suites
 *   npm test validate               # physics/CLI suite (validate.js)
 *   npm test node                   # *.test.js files via node --test
 *   npm test browser                # component tests via web-test-runner
 *   npm test validate node          # multiple suites
 *
 * Exit 0 if all selected suites pass, 1 if any fail.
 *
 * @module scripts/test
 */

import { execSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readdirSync, existsSync } from 'node:fs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

// ── Suite definitions ─────────────────────────────────────────────────────────

const SUITES = {
  /**
   * Physics / CLI validation — runs validate.js which builds scenes and
   * exercises the Rust kernel via cargo.  Slowest suite (~30s).
   */
  validate: () => {
    console.log('\n── validate (physics/CLI) ───────────────────────────────────\n');
    execSync('node scripts/validate.js', { cwd: ROOT, stdio: 'inherit' });
  },

  /**
   * Node unit tests — any *.test.js outside src/components/ (pure JS, no DOM).
   */
  node: () => {
    const files = findTests(ROOT).filter((f) => !f.startsWith(resolve(ROOT, 'src/components')));
    if (!files.length) { console.log('\n── node: no *.test.js files found\n'); return; }
    console.log(`\n── node (${files.length} file${files.length > 1 ? 's' : ''}) ──────────────────────────────────────────\n`);
    execSync(`node --test ${files.join(' ')}`, { cwd: ROOT, stdio: 'inherit' });
  },

  /**
   * Browser component tests — *.test.js inside src/components/ via web-test-runner.
   */
  browser: () => {
    const files = findTests(resolve(ROOT, 'src/components'));
    if (!files.length) { console.log('\n── browser: no component test files found\n'); return; }
    console.log(`\n── browser (${files.length} file${files.length > 1 ? 's' : ''}) ────────────────────────────────────────\n`);
    execSync('npx web-test-runner --config .configs/web-test-runner.config.js', { cwd: ROOT, stdio: 'inherit' });
  },
};

const ALL = Object.keys(SUITES);

// ── Argument parsing ──────────────────────────────────────────────────────────

const args = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const requested = args.length ? args : ALL;
const unknown = requested.filter((s) => !SUITES[s]);
if (unknown.length) {
  console.error(`Unknown suite(s): ${unknown.join(', ')}\nAvailable: ${ALL.join(', ')}`);
  process.exit(1);
}

// ── Run ───────────────────────────────────────────────────────────────────────

let failed = false;
for (const name of requested) {
  try {
    SUITES[name]();
  } catch {
    failed = true;
    // Continue running remaining suites so all results are visible.
  }
}

if (failed) process.exit(1);

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Recursively find *.test.js files, skipping node_modules and vendor. */
function findTests(dir) {
  const results = [];
  if (!existsSync(dir)) return results;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'vendor') continue;
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) results.push(...findTests(full));
    else if (entry.name.endsWith('.test.js')) results.push(full);
  }
  return results;
}
