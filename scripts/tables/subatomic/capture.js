/**
 * The Capture_Table pipeline (subatomic-expansion task 3.22, Req 31.3, 7.4,
 * 7.5; design Component 18), in the Nuclide_Table pattern: the JSON from the
 * cached NCNR page (Sears 1992) and the committed Full_Tier, the kernel
 * include from the JSON, and the check that regenerates both in memory and
 * fails on any difference. The check never needs the network: without the
 * cached page it still validates the JSON and its include, and says what it
 * skipped. `build.js` writes the files; `check.js` runs `checkCapture`.
 * @module scripts/tables/subatomic/capture
 */
import { existsSync, readFileSync } from 'node:fs';
import { assembleCapture, serializeCapture } from './captureAssemble.js';
import { validateCapture } from './captureValidate.js';
import { emitCaptureInc } from './emitCaptureInc.js';
import { readManifest, readSource } from './sources.js';
import * as S from './sourcesCapture.js';

/** The committed Full_Tier JSON. */
export const readFull = () => JSON.parse(readFileSync(S.FULL_JSON, 'utf8'));

/** `${z}-${n}` of every Full_Tier ground state. @param {any} full */
export const groundStateKeys = (full) =>
  new Set(full.nuclides.filter((r) => r[2] === 0).map((r) => `${r[0]}-${r[1]}`));

/** The JSON text from the cached NCNR page. @param {any} [full] */
export function captureJsonFromSources(full = readFull()) {
  const meta = readManifest()[S.NCNR_FILE];
  if (!meta) throw new Error(`${S.NCNR_FILE}: no manifest entry (run build.js to fetch it)`);
  return serializeCapture(assembleCapture({ html: readSource(S.NCNR_FILE), meta, full }));
}

/** Every generated file of the JSON document, by path. @param {any} doc */
export const captureOutputs = (doc) =>
  /** @type {[string, string][]} */ ([[S.CAPTURE_INC_PATH, emitCaptureInc(doc)]]);

/**
 * @param {{ rel: (p: string) => string, firstDiff: (a: string, b: string) => string,
 *   log?: (s: string) => void }} io
 * @returns {string[]} problems
 */
export function checkCapture({ rel, firstDiff, log = console.log }) {
  if (!existsSync(S.CAPTURE_JSON_PATH)) return [`${rel(S.CAPTURE_JSON_PATH)} missing`];
  const text = readFileSync(S.CAPTURE_JSON_PATH, 'utf8');
  const doc = JSON.parse(text);
  const full = readFull();
  const errs = validateCapture(doc, groundStateKeys(full));
  for (const [path, want] of captureOutputs(doc)) {
    const got = existsSync(path) ? readFileSync(path, 'utf8') : null;
    if (got === null) errs.push(`${rel(path)} missing`);
    else if (got !== want)
      errs.push(`${rel(path)} differs from the JSON (${firstDiff(got, want)})`);
  }
  if (S.ncnrCached()) {
    const fresh = captureJsonFromSources(full);
    if (fresh !== text)
      errs.push(
        `${rel(S.CAPTURE_JSON_PATH)} differs from a rebuild from the cached NCNR page (${firstDiff(text, fresh)})`,
      );
  } else {
    log(
      'check: NCNR page not cached; Capture_Table not rebuilt from the source (build.js fetches it)',
    );
  }
  return errs;
}
