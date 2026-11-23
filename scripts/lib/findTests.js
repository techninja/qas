/**
 * findTests.js — shared test-file discovery used by scripts/test.js and the
 * check command, so local and CI runs find the same *.test.js files.
 *
 * @module scripts/lib/findTests
 */

import { readdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Recursively find *.test.js files, skipping node_modules and vendor.
 * @param {string} dir - Absolute directory to search.
 * @returns {string[]} Absolute paths of matching files.
 */
export function findTests(dir) {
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
