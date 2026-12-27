/**
 * The Full_Tier part of `check.js` (task 11.1, Req 26.3, 26.4, 7.5, 7.6):
 * validate the committed JSON and its agreement with the Detailed_Tier,
 * regenerate the blob, its include and the Nuclide_Page_Data from it and
 * compare them byte for byte, and, when the raw sources are cached, rebuild
 * the JSON from them and compare that too (skipped, and said so, when they
 * are not: the check never needs the network).
 * @module scripts/tables/subatomic/fullCheck
 */
import { existsSync, readFileSync } from 'node:fs';
import { fullJsonFromSources, fullOutputs } from './fullTier.js';
import { validateFull } from './fullValidate.js';
import { cached, readManifest, readSource } from './sources.js';
import {
  FULL_BIN_PATH,
  FULL_INC_PATH,
  FULL_JSON_PATH,
  FULL_PAGE_PATH,
  fullSourceFiles,
} from './sourcesFull.js';

/** First differing byte of two buffers. @param {Buffer} a @param {Buffer} b */
const firstByte = (a, b) => {
  const k = a.findIndex((x, i) => x !== b[i]);
  return `byte ${k < 0 ? Math.min(a.length, b.length) : k} (lengths ${a.length}, ${b.length})`;
};

/**
 * @param {any} detailed - the committed Detailed_Tier document
 * @param {{ rel: (p: string) => string, firstDiff: (a: string, b: string) => string,
 *   log?: (s: string) => void }} io
 * @returns {string[]} problems
 */
export function checkFull(detailed, { rel, firstDiff, log = console.log }) {
  if (!existsSync(FULL_JSON_PATH)) return [`${rel(FULL_JSON_PATH)} missing`];
  const text = readFileSync(FULL_JSON_PATH, 'utf8');
  const doc = JSON.parse(text);
  const errs = validateFull(doc, detailed);
  const want = fullOutputs(doc, detailed);
  const files = [
    [FULL_BIN_PATH, want.bin],
    [FULL_INC_PATH, want.inc],
    [FULL_PAGE_PATH, want.page],
  ];
  for (const [path, w] of /** @type {[string, Buffer|string][]} */ (files)) {
    if (!existsSync(path)) {
      errs.push(`${rel(path)} missing`);
      continue;
    }
    const got = readFileSync(path);
    if (Buffer.isBuffer(w) ? !got.equals(w) : got.toString('utf8') !== w) {
      const where = Buffer.isBuffer(w) ? firstByte(got, w) : firstDiff(got.toString('utf8'), w);
      errs.push(`${rel(path)} differs from the Full_Tier JSON (${where})`);
    }
  }
  if (cached(fullSourceFiles().map((f) => f.file))) {
    const fresh = fullJsonFromSources(readSource, readManifest(), detailed);
    if (fresh !== text)
      errs.push(
        `${rel(FULL_JSON_PATH)} differs from a rebuild from the cached sources (${firstDiff(text, fresh)})`,
      );
  } else {
    log('check: Full_Tier sources not cached; JSON-from-sources comparison skipped');
  }
  return errs;
}
