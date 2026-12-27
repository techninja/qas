/*
 * Spectral_Table pipeline (subatomic-expansion task 5.1, Req 7.2, 7.4,
 * 7.5): cached NIST sources to JSON, JSON to Rust, and both comparisons.
 * @module scripts/tables/subatomic/spectra
 */
import { existsSync, readFileSync } from 'node:fs';
import { emitSpectraInc } from './emitSpectra.js';
import { parseStrongLines } from './parseSpectra.js';
import { assembleSpectra, serializeSpectra } from './spectraAssemble.js';
import { readManifest } from './sources.js';
import {
  SPECTRAL_ELEMENTS,
  SPECTRA_INC_PATH,
  SPECTRA_JSON_PATH,
  readSpectraSource,
  spectraCached,
} from './sourcesSpectra.js';
import { validateSpectra } from './spectraValidate.js';

/** Regenerate the JSON text from every cached NIST page. */
export function spectraJsonFromSources() {
  const parsed = Object.fromEntries(
    SPECTRAL_ELEMENTS.slice(1).map(([, symbol]) => [
      symbol,
      parseStrongLines(readSpectraSource(symbol), symbol),
    ]),
  );
  return serializeSpectra(assembleSpectra(parsed, readManifest()));
}

export const spectraOutputs = (doc) => [[SPECTRA_INC_PATH, emitSpectraInc(doc)]];

/** @returns {string[]} problems */
export function checkSpectra({ rel, firstDiff, log = console.log }) {
  if (!existsSync(SPECTRA_JSON_PATH)) return [`${rel(SPECTRA_JSON_PATH)} missing`];
  const text = readFileSync(SPECTRA_JSON_PATH, 'utf8');
  const doc = JSON.parse(text);
  const errs = validateSpectra(doc);
  for (const [path, want] of spectraOutputs(doc)) {
    const got = existsSync(path) ? readFileSync(path, 'utf8') : null;
    if (got === null) errs.push(`${rel(path)} missing`);
    else if (got !== want)
      errs.push(`${rel(path)} differs from the JSON (${firstDiff(got, want)})`);
  }
  if (spectraCached()) {
    const fresh = spectraJsonFromSources();
    if (fresh !== text)
      errs.push(
        `${rel(SPECTRA_JSON_PATH)} differs from a rebuild from the cached NIST pages (${firstDiff(text, fresh)})`,
      );
  } else {
    log('check: NIST strong-line pages not cached; Spectral_Table source rebuild skipped');
  }
  return errs;
}
