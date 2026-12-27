/**
 * The Full_Tier pipeline in one place for `build.js` and `check.js` (task
 * 11.1, Req 26.4): the JSON text from the cached sources, and the three
 * files generated from the committed JSON (the kernel blob, its include
 * header and the Nuclide_Page_Data).
 * @module scripts/tables/subatomic/fullTier
 */
import { assembleFull } from './fullAssemble.js';
import { serializeFull } from './fullJson.js';
import { emitFullBin } from './emitFullBin.js';
import { emitFullInc } from './emitFullInc.js';
import { emitFullPage } from './emitFullPage.js';

/**
 * `reference/nuclides.full.v1.json` text from the cache.
 * @param {(file: string) => string} read
 * @param {Record<string, { url: string, retrieved: string, sha256: string }>} manifest
 * @param {any} detailed - the Detailed_Tier document
 */
export const fullJsonFromSources = (read, manifest, detailed) =>
  serializeFull(assembleFull(read, manifest, detailed));

/**
 * The generated files of a parsed Full_Tier JSON document.
 * @param {any} doc
 * @param {any} detailed
 * @returns {{ bin: Buffer, inc: string, page: string }}
 */
export function fullOutputs(doc, detailed) {
  const bin = emitFullBin(doc);
  return { bin, inc: emitFullInc(doc, detailed, bin), page: emitFullPage(doc, detailed) };
}
