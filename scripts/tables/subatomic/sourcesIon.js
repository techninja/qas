/**
 * Ionization_Table sources, paths and the NIST ASD download (subatomic-expansion
 * task 3.17, Req 30.1–30.3; design Component 17).
 *
 * - NIST ASD ionization energies, every stage of H–Og as CSV, cached (not
 *   committed) in the Nuclide_Table cache `.check/tables/subatomic/sources/`
 *   with its URL, retrieval date and SHA-256 in the same `manifest.json`. The
 *   file is stored exactly as served (no row sorting: the response is in
 *   Z, charge order), so its SHA-256 is that of the download.
 * - Ning and Lu 2022 electron affinities, transcribed into the committed
 *   `data/ea-ning-lu-2022.csv`, because the paper has no machine-readable form.
 * @module scripts/tables/subatomic/sourcesIon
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
import { CACHE, ROOT, readManifest } from './sources.js';

export const ION_JSON_PATH = join(ROOT, 'reference', 'ionization.subatomic.v1.json');
export const ION_INC_PATH = join(ROOT, 'wasm-kernel', 'src', 'tables', 'ionization.inc');
/** The page module and its two halves of NIST stage text (Z 1–59, Z 60–118). */
export const ION_PAGE_PATHS = {
  index: join(ROOT, 'src', 'data', 'ionization.js'),
  low: join(ROOT, 'src', 'data', 'ionizationZ1to59.js'),
  high: join(ROOT, 'src', 'data', 'ionizationZ60to118.js'),
};
export const EA_CSV_PATH = join(
  ROOT,
  'scripts',
  'tables',
  'subatomic',
  'data',
  'ea-ning-lu-2022.csv',
);
/** Cache file name of the NIST ASD CSV. */
export const NIST_FILE = 'nist-asd-ie-v5.12-H-Og.csv';
/** The NIST ASD ionization-energy request: H–Og, eV, CSV, Z order, with charges and uncertainties. */
export const NIST_URL =
  'https://physics.nist.gov/cgi-bin/ASD/ie.pl?spectra=H-Og&units=1&format=2&order=0&at_num_out=on&ion_charge_out=on&e_out=0&unc_out=on';
/** Citations (the NIST form's own "how to reference" text, and the paper). */
export const ION_SOURCES = {
  nist_asd: {
    citation:
      'Kramida, A., Ralchenko, Yu., Reader, J., and NIST ASD Team (2024). NIST Atomic Spectra Database (ver. 5.12), ionization energies. National Institute of Standards and Technology, Gaithersburg, MD',
    doi: '10.18434/T4W30F',
    url: NIST_URL,
    marks:
      'NIST ASD: square brackets = interpolation, extrapolation or another semi-empirical procedure; parentheses = ab initio or otherwise not from evaluated experimental data',
  },
  ning_lu_2022: {
    citation:
      'C. Ning and Y. Lu, "Electron Affinities of Atoms and Structures of Atomic Negative Ions", J. Phys. Chem. Ref. Data 51, 021502 (2022), Tables 2 and 3 and Sec. 7',
    doi: '10.1063/5.0080243',
    file: 'scripts/tables/subatomic/data/ea-ning-lu-2022.csv',
    transcribed_from: {
      url: 'https://info.phys.tsinghua.edu.cn/henucl/ning/148.pdf',
      retrieved: '2026-12-12',
      sha256: '5504c5ac167a70ec591b4292ee1563b241c1743240309a32af330536fbec9c8d',
    },
  },
  slater_1930: {
    citation:
      'J. C. Slater, "Atomic Shielding Constants", Phys. Rev. 36, 57 (1930): the estimate of a stage NIST ASD does not list',
    doi: '10.1103/PhysRev.36.57',
  },
  codata2018: {
    citation: 'CODATA 2018: Rydberg energy 13.605693122994 eV; 1 eV/hc = 8065.543937 cm-1',
    url: 'https://physics.nist.gov/cuu/Constants/',
  },
};
export const sha256 = (/** @type {Buffer|string} */ b) =>
  createHash('sha256').update(b).digest('hex');
/** True when the NIST ASD CSV is cached. */
export const nistCached = () => existsSync(join(CACHE, NIST_FILE));

/**
 * Download the NIST ASD CSV with `/usr/bin/curl -sL -o` (into a temporary
 * file, renamed only on HTTP 200) when it is missing or `refresh`, and record
 * its URL, date and SHA-256 in the cache manifest.
 * @param {{ refresh?: boolean, log?: (s: string) => void }} [opts]
 */
export function fetchNist({ refresh = false, log = console.log } = {}) {
  mkdirSync(CACHE, { recursive: true });
  const path = join(CACHE, NIST_FILE);
  const man = readManifest();
  if (refresh || !existsSync(path)) {
    const tmp = `${path}.part`;
    const args = ['-sL', '-o', tmp, '-w', '%{http_code}', NIST_URL];
    const code = execFileSync('/usr/bin/curl', args, { encoding: 'utf8' }).trim();
    if (code !== '200') {
      rmSync(tmp, { force: true });
      throw new Error(`${NIST_URL}: HTTP ${code}`);
    }
    renameSync(tmp, path);
    man[NIST_FILE] = {
      url: NIST_URL,
      retrieved: new Date().toISOString().slice(0, 10),
      sha256: '',
    };
    log(`fetched ${NIST_FILE}`);
  }
  const day = statSync(path).mtime.toISOString().slice(0, 10);
  const retrieved = man[NIST_FILE]?.retrieved ?? day;
  man[NIST_FILE] = { url: NIST_URL, retrieved, sha256: sha256(readFileSync(path)) };
  writeFileSync(join(CACHE, 'manifest.json'), `${JSON.stringify(man, null, 2)}\n`);
}
