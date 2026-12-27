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
import { findTests } from './lib/findTests.js';
import { buildCli } from './lib/cli.js';
import { testShardArgs } from './testShard.js';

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
   * The `qas_sim` CLI is built once, before any file runs, and QAS_SIM_PREBUILT
   * tells the files' `buildCli` not to run cargo again: cargo re-copies
   * `target/release/qas_sim` on every build, even one that compiles nothing,
   * so a build in one file could make another file's spawn of it miss the
   * binary. After a failed build the files build for themselves, as before,
   * and the suite fails.
   */
  node: async () => {
    const files = findTests(ROOT).filter((f) => !f.startsWith(resolve(ROOT, 'src/components')));
    if (!files.length) {
      console.log('\n── node: no *.test.js files found\n');
      return;
    }
    const built = await buildCli().then(
      () => true,
      (e) => (console.error(`qas_sim: ${e.message}`), false),
    );
    console.log(
      `\n── node (${files.length} file${files.length > 1 ? 's' : ''}) ──────────────────────────────────────────\n`,
    );
    const env = built ? { ...process.env, QAS_SIM_PREBUILT: '1' } : process.env;
    const shardArgs = testShardArgs(process.env.QAS_NODE_TEST_SHARD);
    execSync(`node --test ${shardArgs.join(' ')} ${files.join(' ')}`, {
      cwd: ROOT,
      stdio: 'inherit',
      env,
    });
    if (!built) throw new Error('qas_sim build failed');
  },

  /**
   * Browser component tests — *.test.js inside src/components/ via web-test-runner.
   */
  browser: () => {
    const files = findTests(resolve(ROOT, 'src/components'));
    if (!files.length) {
      console.log('\n── browser: no component test files found\n');
      return;
    }
    console.log(
      `\n── browser (${files.length} file${files.length > 1 ? 's' : ''}) ────────────────────────────────────────\n`,
    );
    execSync('npx web-test-runner --config .configs/web-test-runner.config.js', {
      cwd: ROOT,
      stdio: 'inherit',
    });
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
    await SUITES[name]();
  } catch {
    failed = true;
    // Continue running remaining suites so all results are visible.
  }
}

if (failed) process.exit(1);
