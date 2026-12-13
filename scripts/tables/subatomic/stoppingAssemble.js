/**
 * The Stopping_Table JSON (subatomic-expansion task 3.27, Req 34.2, 7.4,
 * 7.5; design Component 5 "Continuous slowing-down"): the dry-air ESTAR,
 * PSTAR and ASTAR rows as the pages print them, the PDG radiation length,
 * the sources with their URLs, POST fields, dates and SHA-256s, and the
 * Range_Scale default with the rule that sets it. `stoppingValidate.js`
 * checks a document (also the committed one, with no cache). Pure.
 * @module scripts/tables/subatomic/stoppingAssemble
 */
import { FORMS, STOPPING_SOURCES } from './sourcesStopping.js';

/** Kinds in table order, the source key of each and its columns. */
export const KINDS = Object.freeze({
  electron: {
    source: 'estar',
    columns: [
      't_mev',
      's_collision',
      's_radiative',
      's_total',
      'csda_g_cm2',
      'radiation_yield',
      'density_effect',
    ],
  },
  proton: {
    source: 'pstar',
    columns: [
      't_mev',
      's_electronic',
      's_nuclear',
      's_total',
      'csda_g_cm2',
      'projected_g_cm2',
      'detour',
    ],
  },
  alpha: {
    source: 'astar',
    columns: [
      't_mev',
      's_electronic',
      's_nuclear',
      's_total',
      'csda_g_cm2',
      'projected_g_cm2',
      'detour',
    ],
  },
});
/** Columns of a row the kernel and the page read: energy, the ionising and total stopping powers, the range. */
export const COL = Object.freeze({ T: 0, S_ION: 1, S_TOTAL: 3, RANGE: 4 });
/** The Range_Scale rule: a 5 MeV α's CSDA range becomes a quarter of a 2000 pm box. */
export const RULE = Object.freeze({ alpha_mev: '5.000E+00', target_pm: 500, digits: 3 });

/**
 * The Range_Scale default: the 5 MeV α CSDA range in dry air over
 * `RULE.target_pm`, to `RULE.digits` significant digits, as text (`7.25e7`).
 * @param {string[][]} alpha @param {string} density
 */
export function rangeScaleDefault(alpha, density) {
  const row = alpha.find((r) => r[COL.T] === RULE.alpha_mev);
  if (!row) throw new Error(`ASTAR: no ${RULE.alpha_mev} MeV row`);
  const cm = Number(row[COL.RANGE]) / Number(density);
  const exact = cm / (RULE.target_pm * 1e-10);
  const [m, e] = exact.toExponential(RULE.digits - 1).split('e+');
  const text = `${m}e${e}`;
  return { text, exact, csda: row[COL.RANGE], range_pm: (cm / Number(text)) * 1e10 };
}

/**
 * Assemble the document from the parsed pages and their manifest entries.
 * @param {{ electron: any, proton: any, alpha: any, air: any }} parsed  `parseStopping.js` results
 * @param {Record<string, any>} manifest  the cache manifest
 */
export function assembleStopping(parsed, manifest) {
  const sources = {};
  for (const [kind, f] of Object.entries(FORMS)) {
    const key = kind === 'air' ? 'pdg_air' : KINDS[kind].source;
    const m = manifest[f.file];
    if (!m) throw new Error(`${f.file}: no manifest entry (run build.js to fetch it)`);
    sources[key] = { ...STOPPING_SOURCES[key], url: f.url, method: m.method, ...(f.form ? { form: f.form } : {}), file: f.file, retrieved: m.retrieved, sha256: m.sha256 }; // prettier-ignore
  }
  const density = parsed.electron.density;
  const rs = rangeScaleDefault(parsed.alpha.rows, density);
  return {
    title: 'QAS Stopping_Table v1 (subatomic-expansion Requirement 34.2)',
    description:
      'Stopping powers and CSDA ranges of electrons (ESTAR), protons (PSTAR) and alpha particles (ASTAR) in dry air near sea level, as printed by the NIST programs with their default energies, and the radiation length of dry air (PDG). The kernel slows charged Radiation_Particles by the CSDA range in log-log interpolation, scaled by the Range_Scale; a positron takes the electron rows.',
    illustrative:
      'The Range_Scale (default below) shortens every range by the same factor, so the ratios of ranges stay physical but the lengths do not: an Illustrative_Marker quantity whenever it is not 1. Below the first row and above the last the range is extended by the power law of the end interval.',
    sources,
    material: { name: 'Air, Dry (near sea level)', nist_matno: 104, density_g_cm3: density, mean_excitation_ev: parsed.electron.mean_excitation_ev, x0_g_cm2: parsed.air.x0_g_cm2, pdg_density_g_cm3: parsed.air.density }, // prettier-ignore
    range_scale: {
      default: rs.text,
      rule: `the ${RULE.alpha_mev} MeV alpha CSDA range in dry air (${rs.csda} g/cm2 over the ESTAR density ${density} g/cm3) becomes ${RULE.target_pm} pm, a quarter of a 2000 pm box, to ${RULE.digits} significant digits`,
      exact: rs.exact.toPrecision(6),
      alpha_5mev_range_pm: rs.range_pm.toFixed(2),
    },
    columns: Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, v.columns])),
    counts: Object.fromEntries(Object.keys(KINDS).map((k) => [k, parsed[k].rows.length])),
    electron: parsed.electron.rows,
    proton: parsed.proton.rows,
    alpha: parsed.alpha.rows,
  };
}

/** The JSON text: the header indented, one table row per line. @param {any} doc */
export function serializeStopping(doc) {
  const { electron, proton, alpha, ...head } = doc;
  const body = JSON.stringify(head, null, 2).slice(0, -2);
  const table = (/** @type {string} */ k, /** @type {string[][]} */ rows) =>
    `  "${k}": [\n${rows.map((r) => `    ${JSON.stringify(r)}`).join(',\n')}\n  ]`;
  return `${body},\n${[table('electron', electron), table('proton', proton), table('alpha', alpha)].join(',\n')}\n}\n`;
}
