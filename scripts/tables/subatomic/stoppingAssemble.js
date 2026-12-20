/**
 * Stopping_Table assembly (subatomic-expansion tasks 3.27 and 7.2; Req
 * 7.4, 12.5, 13.4, 34.2). Dry-air ESTAR/PSTAR/ASTAR rows drive the
 * chamber transport. Water and argon ESTAR/ASTAR rows extend the same JSON
 * and kernel include for the illustrative nearby-atom deposition model.
 * @module scripts/tables/subatomic/stoppingAssemble
 */
import { FORMS, STOPPING_SOURCES } from "./sourcesStopping.js";

const ELECTRON_COLUMNS = ['t_mev', 's_collision', 's_radiative', 's_total', 'csda_g_cm2', 'radiation_yield', 'density_effect']; // prettier-ignore
const ION_COLUMNS = ['t_mev', 's_electronic', 's_nuclear', 's_total', 'csda_g_cm2', 'projected_g_cm2', 'detour']; // prettier-ignore
/** Tables in generated-file order. The original dry-air names stay fixed. */
export const TABLES = Object.freeze({
  electron: { source: "estar", columns: ELECTRON_COLUMNS },
  proton: { source: "pstar", columns: ION_COLUMNS },
  alpha: { source: "astar", columns: ION_COLUMNS },
  water_electron: { source: "estar_water", columns: ELECTRON_COLUMNS },
  water_alpha: { source: "astar_water", columns: ION_COLUMNS },
  argon_electron: { source: "estar_argon", columns: ELECTRON_COLUMNS },
  argon_alpha: { source: "astar_argon", columns: ION_COLUMNS },
});
/** Original kinds read by the page copy. */
export const KINDS = Object.freeze(
  Object.fromEntries(Object.entries(TABLES).slice(0, 3)),
);
/** Columns read by the kernel: energy, ionising and total stopping, range. */
export const COL = Object.freeze({ T: 0, S_ION: 1, S_TOTAL: 3, RANGE: 4 });
/** A 5 MeV alpha's dry-air range becomes a quarter of a 2000 pm box. */
export const RULE = Object.freeze({
  alpha_mev: "5.000E+00",
  target_pm: 500,
  digits: 3,
});

/** @param {string[][]} alpha @param {string} density */
export function rangeScaleDefault(alpha, density) {
  const row = alpha.find((r) => r[COL.T] === RULE.alpha_mev);
  if (!row) throw new Error(`ASTAR: no ${RULE.alpha_mev} MeV row`);
  const cm = Number(row[COL.RANGE]) / Number(density);
  const exact = cm / (RULE.target_pm * 1e-10);
  const [m, e] = exact.toExponential(RULE.digits - 1).split("e+");
  const text = `${m}e${e}`;
  return {
    text,
    exact,
    csda: row[COL.RANGE],
    range_pm: (cm / Number(text)) * 1e10,
  };
}

/** @param {Record<string, any>} parsed @param {Record<string, any>} manifest */
export function assembleStopping(parsed, manifest) {
  const sources = {};
  for (const f of Object.values(FORMS)) {
    const m = manifest[f.file];
    if (!m)
      throw new Error(
        `${f.file}: no manifest entry (run build.js to fetch it)`,
      );
    sources[f.source] = { ...STOPPING_SOURCES[f.source], url: f.url, method: m.method, ...(f.form ? { form: f.form } : {}), file: f.file, retrieved: m.retrieved, sha256: m.sha256 }; // prettier-ignore
  }
  const density = parsed.electron.density;
  const rs = rangeScaleDefault(parsed.alpha.rows, density);
  const doc = {
    title:
      "QAS Stopping_Table v1 (subatomic-expansion Requirements 34.2 and 7.2)",
    description:
      "NIST ESTAR/PSTAR/ASTAR stopping powers and CSDA ranges. Dry air drives the chamber transport. Liquid-water and argon ESTAR/ASTAR rows supply illustrative material ratios when an externally injected electron or positron deposits energy at a nearby atom; a positron takes the electron rows.",
    illustrative:
      "The Range_Scale shortens every range. Opt-in nearby-atom material assignment (H/O as water, Ar as argon, other atoms as dry air), continuous loss handed to one nearby atom, and secondary-electron production are illustrative rather than a microscopic track-structure calculation.",
    sources,
    material: { name: 'Air, Dry (near sea level)', nist_matno: 104, density_g_cm3: density, mean_excitation_ev: parsed.electron.mean_excitation_ev, x0_g_cm2: parsed.air.x0_g_cm2, pdg_density_g_cm3: parsed.air.density }, // prettier-ignore
    materials: {
      water: { name: 'Water, Liquid', nist_matno: 276, density_g_cm3: parsed.water_electron.density, mean_excitation_ev: parsed.water_electron.mean_excitation_ev }, // prettier-ignore
      argon: { name: 'Argon', nist_matno: 18, density_g_cm3: parsed.argon_electron.density, mean_excitation_ev: parsed.argon_electron.mean_excitation_ev }, // prettier-ignore
    },
    range_scale: {
      default: rs.text,
      rule: `the ${RULE.alpha_mev} MeV alpha CSDA range in dry air (${rs.csda} g/cm2 over the ESTAR density ${density} g/cm3) becomes ${RULE.target_pm} pm, a quarter of a 2000 pm box, to ${RULE.digits} significant digits`,
      exact: rs.exact.toPrecision(6),
      alpha_5mev_range_pm: rs.range_pm.toFixed(2),
    },
    columns: Object.fromEntries(
      Object.entries(TABLES).map(([k, v]) => [k, v.columns]),
    ),
    counts: Object.fromEntries(
      Object.keys(TABLES).map((k) => [k, parsed[k].rows.length]),
    ),
  };
  for (const k of Object.keys(TABLES)) doc[k] = parsed[k].rows;
  return doc;
}

/** JSON with one source-table row per line. @param {any} doc */
export function serializeStopping(doc) {
  const head = { ...doc };
  for (const k of Object.keys(TABLES)) delete head[k];
  const body = JSON.stringify(head, null, 2).slice(0, -2);
  const table = (k) =>
    `  "${k}": [\n${doc[k].map((r) => `    ${JSON.stringify(r)}`).join(",\n")}\n  ]`;
  return `${body},\n${Object.keys(TABLES).map(table).join(",\n")}\n}\n`;
}
