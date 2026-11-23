#!/usr/bin/env node
/**
 * validate.js — Validation_Suite entry point.
 *
 * Usage:
 *   npm run validate                       # every test
 *   node scripts/validate.js T1 T4         # named tests
 *   node scripts/validate.js --gates-only  # Gate_Tests only
 *   node scripts/validate.js --json [--json-out path] [--config name]
 *
 * Builds the CLI_Harness once, loads every module in `scripts/validate/tests/`
 * (each registers its tests), and runs the selected tests in parallel.
 * Promotion candidates come from `.check/history.json` plus this run (Req 12.11).
 * Exits 1 iff a Gate_Test failed, an id is unknown, or the build failed.
 * @module scripts/validate
 */
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildCli } from './validate/harness.js';
import { candidatesFromFile, HISTORY_PATH } from './validate/promotion.js';
import { main } from './validate/registry.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const TESTS_DIR = join(HERE, 'validate', 'tests');
const HISTORY = join(HERE, '..', HISTORY_PATH);

/** Test modules in `dir`: `*.js` files that are not `*.test.js`, sorted. */
export function testModules(dir = TESTS_DIR) {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.js') && !f.endsWith('.test.js'))
    .sort()
    .map((f) => join(dir, f));
}

for (const file of testModules()) await import(pathToFileURL(file).href);

process.exitCode = await main(process.argv.slice(2), {
  promotionCandidates: (results) => candidatesFromFile(results, HISTORY),
  async setup() {
    try {
      await buildCli();
    } catch (e) {
      process.stderr.write(
        `validate: CLI_Harness build failed: ${/** @type {Error} */ (e).message}\n`,
      );
      process.exit(1);
    }
  },
});
