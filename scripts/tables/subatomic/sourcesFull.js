/**
 * Full_Tier sources and output paths (task 11.1, design Component 14). The
 * Detailed_Tier's `SOURCES` (sources.js) stay as they are, so its JSON and
 * include are unchanged; the Full_Tier adds AME2020 rct2_1.mas20 (S_n, S_p)
 * to the same cache.
 * @module scripts/tables/subatomic/sourcesFull
 */
import { join } from 'node:path';
import { ROOT, SOURCES } from './sources.js';

const AMDC = 'https://www-nds.iaea.org/amdc/ame2020/';
export const FULL_JSON_PATH = join(ROOT, 'reference', 'nuclides.full.v1.json');
export const FULL_BIN_PATH = join(ROOT, 'wasm-kernel', 'src', 'tables', 'nuclides_full.bin');
export const FULL_INC_PATH = join(ROOT, 'wasm-kernel', 'src', 'tables', 'nuclides_full.inc');
export const FULL_PAGE_PATH = join(ROOT, 'src', 'data', 'nuclidesFull.json');

/** The AMDC files the Full_Tier reads, with their citations. */
export const FULL_AMDC = {
  ame2020_mass: SOURCES.ame2020_mass,
  ame2020_rct1: {
    ...SOURCES.ame2020_rct1,
    citation: SOURCES.ame2020_rct1.citation.replace(
      'alpha-decay energies Q(a)',
      'S(2n), S(2p), Q(a), Q(2B-), Q(ep), Q(B-n)',
    ),
  },
  ame2020_rct2: {
    citation: SOURCES.ame2020_rct1.citation.replace(
      'rct1.mas20 (alpha-decay energies Q(a))',
      'rct2_1.mas20 (separation energies S(n), S(p))',
    ),
    doi: SOURCES.ame2020_rct1.doi,
    url: `${AMDC}rct2_1.mas20.txt`,
  },
  nubase2020: SOURCES.nubase2020,
};
/** Constants the Full_Tier cites (u c², 1 y). */
export const FULL_CONSTANT_SOURCES = {
  codata2018: SOURCES.codata2018,
  iaea_year: SOURCES.iaea_year,
};
/** Cache file name of a Full_Tier AMDC source. @param {keyof typeof FULL_AMDC} key */
export const fullAmdcFile = (key) => FULL_AMDC[key].url.slice(AMDC.length);
/** Every cached file the Full_Tier reads, with its URL. */
export const fullSourceFiles = () =>
  Object.keys(FULL_AMDC).map((k) => ({
    file: fullAmdcFile(/** @type {keyof typeof FULL_AMDC} */ (k)),
    url: FULL_AMDC[k].url,
  }));
