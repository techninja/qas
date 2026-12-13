/**
 * Capture_Table sources, paths and the NCNR download (subatomic-expansion
 * task 3.22, Req 31.3; design Component 18, OD11).
 *
 * - The NIST NCNR page "Neutron scattering lengths and cross sections", a
 *   hand transcription of Sears (1992), cached (not committed) in the
 *   Nuclide_Table cache `.check/tables/subatomic/sources/` with its URL,
 *   retrieval date and SHA-256 in the same `manifest.json`.
 * - Cloudflare rewrites every response with per-request tokens (the
 *   email-protection key, `data-cfemail`, the challenge script's `r`, `t` and
 *   ray id), so two downloads of the same table differ. As the LiveChart CSVs
 *   are row-sorted (`sources.js::canonicalCsv`), the cache stores the page with
 *   those tokens blanked (`canonicalNcnr`), and the SHA-256 is of that form.
 * @module scripts/tables/subatomic/sourcesCapture
 */
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { CACHE, ROOT, readManifest } from './sources.js';
import { sha256 } from './sourcesIon.js';

export const CAPTURE_JSON_PATH = join(ROOT, 'reference', 'capture.subatomic.v1.json');
export const CAPTURE_INC_PATH = join(ROOT, 'wasm-kernel', 'src', 'tables', 'capture.inc');
/** The committed Full_Tier JSON: the A of a mono-isotopic element row, and the cross-check. */
export const FULL_JSON = join(ROOT, 'reference', 'nuclides.full.v1.json');
/** Cache file name of the NCNR page. */
export const NCNR_FILE = 'ncnr-n-lengths-list.html';
export const NCNR_URL = 'https://www.ncnr.nist.gov/resources/n-lengths/list.html';
export const CAPTURE_SOURCES = {
  ncnr_sears1992: {
    citation:
      'V. F. Sears, "Neutron scattering lengths and cross sections", Neutron News 3(3), 26-37 (1992), as transcribed by hand on the NIST Center for Neutron Research page "Neutron scattering lengths and cross sections" (A. Munter), column 8: absorption cross section for 2200 m/s neutrons, in barns',
    doi: '10.1080/10448639208218770',
    url: NCNR_URL,
    page_dates: 'table last modified 23 November 1999; page last modified 30 January 2003',
    cache:
      'stored with the Cloudflare per-request tokens blanked (email-protection key, data-cfemail, __CF$cv$params r and t, ray id); the SHA-256 is of that form',
  },
  endf_b8: {
    citation:
      'D. A. Brown et al., "ENDF/B-VIII.0: The 8th Major Release of the Nuclear Reaction Data Library", Nucl. Data Sheets 148, 1-142 (2018): the thermal channel split behind the np, na and nf marks (rounded shares; not read by the build)',
    doi: '10.1016/j.nds.2018.02.001',
  },
  nubase2020: {
    citation:
      'Kondev et al., NUBASE2020, Chin. Phys. C 45, 030001 (2021), through the committed Full_Tier reference/nuclides.full.v1.json: the mass number of each mono-isotopic element row, and the check that every row is a known ground state',
    doi: '10.1088/1674-1137/abddae',
  },
};

/**
 * The page with Cloudflare's per-request tokens blanked, so the cached bytes
 * and their SHA-256 depend only on the served table. Pure.
 * @param {string} html
 */
export const canonicalNcnr = (html) =>
  html
    .replace(/email-protection#[0-9a-f]+/g, 'email-protection#')
    .replace(/data-cfemail="[0-9a-f]+"/g, 'data-cfemail=""')
    .replace(
      /__CF\$cv\$params=\{r:'[0-9a-f]*',t:'[A-Za-z0-9+/=]*'\}/g,
      () => "__CF$cv$params={r:'',t:''}",
    )
    .replace(/\?ray=[0-9a-f]+/g, '?ray=');

/** True when the NCNR page is cached. */
export const ncnrCached = () => existsSync(join(CACHE, NCNR_FILE));

/**
 * Download the NCNR page with `/usr/bin/curl -sL -o` (into a temporary file,
 * kept only on HTTP 200) when it is missing or `refresh`, store its
 * canonical form, and record its URL, date and SHA-256 in the manifest.
 * @param {{ refresh?: boolean, log?: (s: string) => void }} [opts]
 */
export function fetchNcnr({ refresh = false, log = console.log } = {}) {
  mkdirSync(CACHE, { recursive: true });
  const path = join(CACHE, NCNR_FILE);
  const man = readManifest();
  if (refresh || !existsSync(path)) {
    const tmp = `${path}.part`;
    const args = ['-sL', '-o', tmp, '-w', '%{http_code}', NCNR_URL];
    const code = execFileSync('/usr/bin/curl', args, { encoding: 'utf8' }).trim();
    if (code !== '200') {
      rmSync(tmp, { force: true });
      throw new Error(`${NCNR_URL}: HTTP ${code}`);
    }
    writeFileSync(tmp, canonicalNcnr(readFileSync(tmp, 'utf8')));
    renameSync(tmp, path);
    man[NCNR_FILE] = {
      url: NCNR_URL,
      retrieved: new Date().toISOString().slice(0, 10),
      sha256: '',
    };
    log(`fetched ${NCNR_FILE}`);
  }
  const day = statSync(path).mtime.toISOString().slice(0, 10);
  const retrieved = man[NCNR_FILE]?.retrieved ?? day;
  man[NCNR_FILE] = { url: NCNR_URL, retrieved, sha256: sha256(readFileSync(path)) };
  writeFileSync(join(CACHE, 'manifest.json'), `${JSON.stringify(man, null, 2)}\n`);
}
