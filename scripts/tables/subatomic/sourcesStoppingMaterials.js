/**
 * Water and argon additions to the Stopping_Table (subatomic-expansion
 * task 7.2; Req 7.4, 12.5, 13.4). NIST material 276 is liquid water and
 * material 18 is argon gas. The generated table labels their use by the
 * atom-scale deposition model illustrative.
 * @module scripts/tables/subatomic/sourcesStoppingMaterials
 */
const STAR = 'https://physics.nist.gov/cgi-bin/Star/';

/** Cached ESTAR/ASTAR pages beyond task 3.27's dry-air tables. */
export const MATERIAL_FORMS = Object.freeze({
  water_electron: {
    source: 'estar_water',
    file: 'nist-estar-water-276.html',
    url: `${STAR}e_table-t.pl`,
    form: 'matno=276&ShowDefault=on',
  },
  water_alpha: {
    source: 'astar_water',
    file: 'nist-astar-water-276.html',
    url: `${STAR}ap_table-t.pl`,
    form: 'prog=ASTAR&matno=276&ShowDefault=on',
  },
  argon_electron: {
    source: 'estar_argon',
    file: 'nist-estar-argon-018.html',
    url: `${STAR}e_table-t.pl`,
    form: 'matno=018&ShowDefault=on',
  },
  argon_alpha: {
    source: 'astar_argon',
    file: 'nist-astar-argon-018.html',
    url: `${STAR}ap_table-t.pl`,
    form: 'prog=ASTAR&matno=018&ShowDefault=on',
  },
});

const BASE =
  'M. J. Berger, J. S. Coursey, M. A. Zucker and J. Chang, NIST Standard Reference Database 124 (data last updated July 2017)';
/** Citations repeated in the committed JSON beside each downloaded page. */
export const MATERIAL_SOURCES = Object.freeze({
  estar_water: {
    citation: `${BASE}, ESTAR electron stopping powers and ranges; material 276, Water, Liquid; method in NISTIR 4999 (1992) and ICRU Report 37 (1984)`,
    doi: '10.18434/T4NC7P',
  },
  astar_water: {
    citation: `${BASE}, ASTAR helium-ion stopping powers and ranges; material 276, Water, Liquid; ICRU Report 49 (1993)`,
    doi: '10.18434/T4NC7P',
  },
  estar_argon: {
    citation: `${BASE}, ESTAR electron stopping powers and ranges; material 18, Argon; method in NISTIR 4999 (1992) and ICRU Report 37 (1984)`,
    doi: '10.18434/T4NC7P',
  },
  astar_argon: {
    citation: `${BASE}, ASTAR helium-ion stopping powers and ranges; material 18, Argon; ICRU Report 49 (1993)`,
    doi: '10.18434/T4NC7P',
  },
});
