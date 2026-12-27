/**
 * Element_Display_Record sources, paths and the Jmol cache (subatomic-expansion
 * task 11.7, design Component 15, Req 28.1, 28.2).
 *
 * - Colours: Jmol's CPK table `PAL.argbsCpk` in `PAL.java`, pinned to the
 *   Jmol-SwingJS commit 709fd54. It is downloaded with `/usr/bin/curl -sL -o`
 *   into `.check/tables/elements/sources/` (git-ignored, as the Nuclide_Table
 *   sources of task 1.4 are), with a `manifest.json` of URL, retrieval date
 *   and SHA-256.
 * - Radii and names: the committed CSVs next to this file, `pyykko2009.csv`
 *   (Pyykkö–Atsumi 2009 single-bond radii) and `iupacNames.csv`, each citing
 *   its source in its `#` header.
 * - Placement_Defaults (task 13.7): the committed Full_Tier
 *   `reference/nuclides.full.v1.json` (NUBASE2020, AME2020), read by
 *   `placement.js`.
 * @module scripts/tables/elements/sources
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
export const DIR = join(ROOT, 'scripts', 'tables', 'elements');
export const CACHE = join(ROOT, '.check', 'tables', 'elements', 'sources');
export const RADII_CSV = join(DIR, 'pyykko2009.csv');
export const NAMES_CSV = join(DIR, 'iupacNames.csv');
/** The committed Full_Tier, the source of the Placement_Defaults (task 13.7). */
export const FULL_JSON = join(ROOT, 'reference', 'nuclides.full.v1.json');
/** The generated page modules: the index and its two period halves. */
export const OUT = Object.freeze({
  index: join(ROOT, 'src', 'data', 'elementsAll.js'),
  p1to5: join(ROOT, 'src', 'data', 'elementsAllP1to5.js'),
  p6to7: join(ROOT, 'src', 'data', 'elementsAllP6to7.js'),
});
/** Jmol-SwingJS commit of the cached `PAL.java` (Jmol 16.5.10, 2026-10-28). */
export const JMOL_COMMIT = '709fd54f917c3707f550cc6fd3a27c4d39d280fa';
export const PAL_FILE = 'PAL.java';
export const PAL_URL = `https://raw.githubusercontent.com/BobHanson/Jmol-SwingJS/${JMOL_COMMIT}/src/org/jmol/c/PAL.java`;
/** The Unsupported_Fallback grey, for an element Jmol gives no colour. */
export const FALLBACK_GREY = '#94a3b8';
export const NO_STANDARD_COLOUR = 'no standard colour';

const MANIFEST = join(CACHE, 'manifest.json');
const sha256 = (/** @type {Buffer} */ b) => createHash('sha256').update(b).digest('hex');
/** @returns {Record<string, { url: string, retrieved: string, sha256: string }>} */
export const readManifest = () =>
  existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : {};
/** Whether `PAL.java` is cached. */
export const palCached = () => existsSync(join(CACHE, PAL_FILE));

/**
 * Download `PAL.java` with `/usr/bin/curl -sL -o` into a temporary file,
 * renamed only on HTTP 200, unless it is cached (always with `refresh`), and
 * record it in the manifest.
 * @param {{ refresh?: boolean, log?: (s: string) => void }} [opts]
 */
export function fetchPal({ refresh = false, log = console.log } = {}) {
  mkdirSync(CACHE, { recursive: true });
  const path = join(CACHE, PAL_FILE);
  const man = readManifest();
  if (refresh || !existsSync(path)) {
    const tmp = `${path}.part`;
    const code = execFileSync('/usr/bin/curl', ['-sL', '-o', tmp, '-w', '%{http_code}', PAL_URL], {
      encoding: 'utf8',
    }).trim();
    if (code !== '200') {
      rmSync(tmp, { force: true });
      throw new Error(`${PAL_URL}: HTTP ${code}`);
    }
    renameSync(tmp, path);
    log(`fetched ${PAL_FILE}`);
    man[PAL_FILE] = { url: PAL_URL, retrieved: new Date().toISOString().slice(0, 10), sha256: '' };
  }
  const retrieved = man[PAL_FILE]?.retrieved ?? new Date().toISOString().slice(0, 10);
  man[PAL_FILE] = { url: PAL_URL, retrieved, sha256: sha256(readFileSync(path)) };
  writeFileSync(MANIFEST, `${JSON.stringify(man, null, 2)}\n`);
}

/**
 * The cached `PAL.java` with its manifest entry, checked against the
 * manifest's SHA-256.
 * @returns {{ text: string, url: string, retrieved: string, sha256: string }}
 */
export function readPal() {
  const path = join(CACHE, PAL_FILE);
  if (!existsSync(path)) throw new Error(`${PAL_FILE} not cached (run build.js to fetch it)`);
  const buf = readFileSync(path);
  const meta = readManifest()[PAL_FILE];
  if (!meta) throw new Error(`${PAL_FILE} has no manifest entry (run build.js)`);
  if (meta.sha256 !== sha256(buf)) throw new Error(`${PAL_FILE}: SHA-256 differs from manifest`);
  return { text: buf.toString('utf8'), ...meta };
}
