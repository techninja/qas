/**
 * The Ionization_Table pipeline (subatomic-expansion task 3.17, Req 30.1–30.3;
 * design Component 17), in the Nuclide_Table pattern: the JSON from the
 * cached NIST ASD CSV and the committed Ning–Lu transcription, the kernel
 * include and the page modules from the JSON, and the check that regenerates
 * all of them in memory and fails on any difference. The check never needs
 * the network: without the NIST cache it still rebuilds the electron
 * affinities from the committed CSV, and says what it skipped.
 * @module scripts/tables/subatomic/ionTier
 */
import { existsSync, readFileSync } from 'node:fs';
import { assembleIon, serializeIon } from './ionAssemble.js';
import { emitIonInc } from './emitIonInc.js';
import { emitIonPage } from './emitIonPage.js';
import { validateIon } from './ionValidate.js';
import { NIST_HEADER } from './parseIon.js';
import { readManifest, readSource } from './sources.js';
import * as S from './sourcesIon.js';

/** The JSON text from the cached NIST CSV and the committed transcription. */
export function ionJsonFromSources() {
  const meta = readManifest()[S.NIST_FILE];
  if (!meta) throw new Error(`${S.NIST_FILE}: no manifest entry (run build.js to fetch it)`);
  const nistText = readSource(S.NIST_FILE);
  const eaText = readFileSync(S.EA_CSV_PATH, 'utf8');
  return serializeIon(assembleIon({ nistText, nistMeta: meta, eaText }));
}

/** Every generated file of the JSON document, by path. @param {any} doc */
export function ionOutputs(doc) {
  const page = emitIonPage(doc);
  return /** @type {[string, string][]} */ ([
    [S.ION_INC_PATH, emitIonInc(doc)],
    [S.ION_PAGE_PATHS.index, page.index],
    [S.ION_PAGE_PATHS.low, page.low],
    [S.ION_PAGE_PATHS.high, page.high],
  ]);
}

/**
 * @param {{ rel: (p: string) => string, firstDiff: (a: string, b: string) => string,
 *   log?: (s: string) => void }} io
 * @returns {string[]} problems
 */
export function checkIon({ rel, firstDiff, log = console.log }) {
  if (!existsSync(S.ION_JSON_PATH)) return [`${rel(S.ION_JSON_PATH)} missing`];
  const text = readFileSync(S.ION_JSON_PATH, 'utf8');
  const doc = JSON.parse(text);
  const errs = validateIon(doc);
  for (const [path, want] of ionOutputs(doc)) {
    const got = existsSync(path) ? readFileSync(path, 'utf8') : null;
    if (got === null) errs.push(`${rel(path)} missing`);
    else if (got !== want)
      errs.push(`${rel(path)} differs from the JSON (${firstDiff(got, want)})`);
  }
  if (S.nistCached()) {
    const fresh = ionJsonFromSources();
    if (fresh !== text)
      errs.push(
        `${rel(S.ION_JSON_PATH)} differs from a rebuild from the sources (${firstDiff(text, fresh)})`,
      );
  } else {
    // The transcription is committed: its rows and hash are still rebuilt and compared.
    const eaText = readFileSync(S.EA_CSV_PATH, 'utf8');
    const nistMeta = doc.sources.nist_asd;
    const ea = assembleIon({ nistText: `${NIST_HEADER}\n`, nistMeta, eaText });
    const same = JSON.stringify(ea.ea) === JSON.stringify(doc.ea);
    if (!same || ea.sources.ning_lu_2022.sha256 !== doc.sources.ning_lu_2022.sha256)
      errs.push(`${rel(S.ION_JSON_PATH)}: electron affinities differ from ${rel(S.EA_CSV_PATH)}`);
    log(
      'check: NIST ASD CSV not cached; ionization energies not rebuilt from the source (build.js fetches it)',
    );
  }
  return errs;
}
