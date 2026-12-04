/**
 * findTests.js — shared test-file discovery used by scripts/test.js and the
 * check command, so local and CI runs find the same *.test.js files.
 *
 * @module scripts/lib/findTests
 */

import { readdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

/** Directories never searched: dependencies, vendored code, and `.check/` (task scratch, which holds copies of tests). */
const SKIP = new Set(['node_modules', 'vendor', '.check']);

/**
 * Recursively find *.test.js files, skipping node_modules, vendor and .check.
 * @param {string} dir - Absolute directory to search.
 * @returns {string[]} Absolute paths of matching files.
 */
export function findTests(dir) {
  const results = [];
  if (!existsSync(dir)) return results;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) results.push(...findTests(full));
    else if (entry.name.endsWith('.test.js')) results.push(full);
  }
  return results;
}
