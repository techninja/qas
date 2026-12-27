/**
 * Nuclide_Table sources, paths and the raw-file cache (subatomic-expansion
 * task 1.4, design D8, Req 7.1).
 *
 * Raw downloads are cached, not committed: they live under
 * `.check/tables/subatomic/sources/` (git-ignored, like the EEQBC Fortran
 * inputs of realism task 5.34, which are read from a download directory and
 * not committed), and `manifest.json` there records each file's URL,
 * retrieval date and SHA-256. The committed JSON carries the same metadata,
 * so the table can be audited without the cache and rebuilt from it.
 * @module scripts/tables/subatomic/sources
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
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
import { fileURLToPath } from 'node:url';
export const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
export const JSON_PATH = join(ROOT, 'reference', 'nuclides.subatomic.v1.json');
export const INC_PATH = join(ROOT, 'wasm-kernel', 'src', 'tables', 'nuclides.inc');
export const CACHE = join(ROOT, '.check', 'tables', 'subatomic', 'sources');
const AMDC = 'https://www-nds.iaea.org/amdc/ame2020/';
const LIVECHART = 'https://nds.iaea.org/relnsd/v1/data';
const AME =
  'Wang, Huang, Kondev, Audi & Naimi, "The AME 2020 atomic mass evaluation (II)", Chin. Phys. C 45, 030003 (2021)';
/** Source groups; every entry's `provenance` names one per quantity. */
export const SOURCES = {
  ame2020_mass: {
    citation: `${AME}, mass.mas20 (atomic masses, beta-decay energies)`,
    doi: '10.1088/1674-1137/abddaf',
    url: `${AMDC}mass_1.mas20.txt`,
  },
  ame2020_rct1: {
    citation: `${AME}, rct1.mas20 (alpha-decay energies Q(a))`,
    doi: '10.1088/1674-1137/abddaf',
    url: `${AMDC}rct1.mas20.txt`,
  },
  nubase2020: {
    citation:
      'Kondev, Wang, Huang, Naimi & Audi, "The NUBASE2020 evaluation of nuclear physics properties", Chin. Phys. C 45, 030001 (2021)',
    doi: '10.1088/1674-1137/abddae',
    url: `${AMDC}nubase_4.mas20.txt`,
  },
  ensdf: {
    citation:
      'ENSDF decay data (level feeding, beta/alpha/gamma energies) via the IAEA LiveChart of Nuclides API, fields=decay_rads',
    url: `${LIVECHART}?fields=decay_rads`,
  },
  iaea_year: {
    citation: 'IAEA Nuclear Data Section, nuclear data for safeguards: 1 y = 365.24219878 d',
    url: 'https://nds.iaea.org/sgnucdat/d1.htm',
  },
  codata2018: {
    citation:
      'CODATA 2018 recommended values, Tiesinga et al., Rev. Mod. Phys. 93, 025010 (2021): m_e c^2, u c^2, alpha',
    url: 'https://physics.nist.gov/cuu/Constants/',
  },
};
/** File name of an AMDC source in the cache. */
export const amdcFile = (/** @type {string} */ key) => SOURCES[key].url.slice(AMDC.length);
/** LiveChart decay-radiation types read per radioactive nuclide. */
export const RAD_TYPES = ['bm', 'bp', 'a', 'g'];
/** LiveChart nuclide key: mass number then lower-case symbol (`3h`, `22na`). */
export const livechartKey = (/** @type {string} */ sym, /** @type {number} */ a) =>
  `${a}${sym.toLowerCase()}`;
export const livechartFile = (/** @type {string} */ key, /** @type {string} */ t) =>
  `livechart-decay_rads-${key}-${t}.csv`;
export const livechartUrl = (/** @type {string} */ key, /** @type {string} */ t) =>
  `${LIVECHART}?fields=decay_rads&nuclides=${key}&rad_types=${t}`;
const MANIFEST = join(CACHE, 'manifest.json');
const sha256 = (/** @type {Buffer|string} */ b) => createHash('sha256').update(b).digest('hex');
/** @returns {Record<string, { url: string, retrieved: string, sha256: string }>} */
export function readManifest() {
  return existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : {};
}
/**
 * A CSV with its data rows in sorted order: the LiveChart API returns the
 * same rows in a varying order, so the cached file (and its SHA-256) would
 * change between downloads of the same data.
 * @param {string} text
 */
export function canonicalCsv(text) {
  const [head = '', ...rows] = text.split('\n').map((l) => l.replace(/\r$/, ''));
  return `${[head, ...rows.filter((l) => l.trim()).sort()].join('\n')}\n`;
}
/**
 * Download `url` to `path` with `/usr/bin/curl -sL -o` (into a temporary
 * file, renamed only on HTTP 200, so a failed download never enters the
 * cache). A CSV is stored with `canonicalCsv` row order.
 * @param {string} url @param {string} path
 */
function curl(url, path) {
  const tmp = `${path}.part`;
  const code = execFileSync('/usr/bin/curl', ['-sL', '-o', tmp, '-w', '%{http_code}', url], {
    encoding: 'utf8',
  }).trim();
  if (code !== '200') {
    rmSync(tmp, { force: true });
    throw new Error(`${url}: HTTP ${code}`);
  }
  if (path.endsWith('.csv')) writeFileSync(tmp, canonicalCsv(readFileSync(tmp, 'utf8')));
  renameSync(tmp, path);
}
/**
 * Download every `{ file, url }` missing from the cache (all of them with
 * `refresh`) and record it in the manifest. A file already present without a
 * manifest entry is recorded with its modification date.
 * @param {{ file: string, url: string }[]} list
 * @param {{ refresh?: boolean, log?: (s: string) => void }} [opts]
 */
export function fetchSources(list, { refresh = false, log = console.log } = {}) {
  mkdirSync(CACHE, { recursive: true });
  const man = readManifest();
  for (const { file, url } of list) {
    const path = join(CACHE, file);
    if (refresh || !existsSync(path)) {
      curl(url, path);
      log(`fetched ${file}`);
      man[file] = { url, retrieved: new Date().toISOString().slice(0, 10), sha256: '' };
    }
    const day = statSync(path).mtime.toISOString().slice(0, 10);
    man[file] = { url, retrieved: man[file]?.retrieved ?? day, sha256: sha256(readFileSync(path)) };
  }
  writeFileSync(MANIFEST, `${JSON.stringify(man, null, 2)}\n`);
  return man;
}
/**
 * Read a cached source, checking it against the manifest's SHA-256.
 * @param {string} file
 * @returns {string}
 */
export function readSource(file) {
  const path = join(CACHE, file);
  if (!existsSync(path)) throw new Error(`source ${file} not cached (run build.js to fetch it)`);
  const buf = readFileSync(path);
  const want = readManifest()[file]?.sha256;
  if (want && want !== sha256(buf))
    throw new Error(`source ${file}: SHA-256 differs from manifest`);
  return buf.toString('utf8');
}
/** True when every file is cached. @param {string[]} files */
export const cached = (files) => files.every((f) => existsSync(join(CACHE, f)));
