/*
 * Assemble the small Spectral_Table from NIST neutral strong lines and the
 * hydrogen Rydberg marker (subatomic-expansion task 5.1, Req 7.2, 7.7).
 * @module scripts/tables/subatomic/spectraAssemble
 */
import { SPECTRAL_ELEMENTS, SPECTRA_SOURCES, spectralSourceFiles } from './sourcesSpectra.js';

const VISIBLE_ANGSTROM = Object.freeze([3800, 7800]);
const TAKE = 2;
const byStrength = (a, b) => Number(b.intensity) - Number(a.intensity) || Number(a.wavelength_angstrom) - Number(b.wavelength_angstrom); // prettier-ignore
const decimal = (value) => Number(value.toPrecision(12)).toString();

/** Two strongest visible and two strongest overall neutral lines, deduplicated. */
export function selectStrongLines(rows) {
  const visible = rows
    .filter(
      (r) =>
        Number(r.wavelength_angstrom) >= VISIBLE_ANGSTROM[0] &&
        Number(r.wavelength_angstrom) <= VISIBLE_ANGSTROM[1],
    )
    .sort(byStrength)
    .slice(0, TAKE);
  const overall = [...rows].sort(byStrength).slice(0, TAKE);
  const chosen = new Map([...visible, ...overall].map((r) => [r.wavelength_angstrom, r]));
  const strongest = Math.max(...chosen.values().map((r) => Number(r.intensity)));
  return [...chosen.values()]
    .sort((a, b) => Number(a.wavelength_angstrom) - Number(b.wavelength_angstrom))
    .map((r) => ({
      id: `${r.wavelength_angstrom}A`,
      wavelength_nm: r.wavelength_nm,
      wavelength_angstrom: r.wavelength_angstrom,
      rel_intensity: decimal(Number(r.intensity) / strongest),
      intensity: r.intensity,
      medium: r.medium,
      wavelength_uncertainty_nm: null,
      line_ref: r.line_ref,
      source: 'nist_asd',
    }));
}

const usedBy = (symbol) => [
  'Excitation_Engine',
  ...(['H', 'O'].includes(symbol) ? ['knallgas'] : []),
  ...(symbol === 'Na' ? ['flame_test'] : []),
];

/** @param {Record<string, any[]>} parsed @param {Record<string, any>} manifest */
export function assembleSpectra(parsed, manifest) {
  const files = spectralSourceFiles().map((f) => {
    const m = manifest[f.file];
    if (!m) throw new Error(`${f.file}: no manifest entry (run build.js to fetch it)`);
    return { symbol: f.symbol, file: f.file, url: f.url, retrieved: m.retrieved, sha256: m.sha256 };
  });
  const elements = SPECTRAL_ELEMENTS.map(([z, symbol]) =>
    symbol === 'H'
      ? { z, symbol, rydberg: true, source: 'rydberg', used_by: usedBy(symbol), lines: [] }
      : {
          z,
          symbol,
          rydberg: false,
          source: 'nist_asd',
          used_by: usedBy(symbol),
          lines: selectStrongLines(parsed[symbol] ?? []),
        },
  );
  return {
    title: 'QAS Spectral_Table v1 (subatomic-expansion Requirement 7.2)',
    description:
      'Hydrogen is computed from the Rydberg formula. Each other kernel Element_Table element keeps the two strongest numeric-intensity neutral lines in the visible interval 380-780 nm and the two strongest neutral lines overall from its NIST Handbook strong-line page, deduplicated.',
    sources: { rydberg: SPECTRA_SOURCES.rydberg, nist_asd: { ...SPECTRA_SOURCES.nist_asd, files } },
    selection: {
      spectra: 'neutral atoms (I)',
      visible_nm: [380, 780],
      strongest_visible: TAKE,
      strongest_overall: TAKE,
    },
    counts: {
      elements: elements.length,
      tabulated_elements: elements.length - 1,
      lines: elements.reduce((n, e) => n + e.lines.length, 0),
    },
    elements,
  };
}

export const serializeSpectra = (doc) => `${JSON.stringify(doc, null, 2)}\n`;
