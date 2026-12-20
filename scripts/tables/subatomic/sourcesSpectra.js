/*
 * Spectral_Table sources and paths (subatomic-expansion task 5.1, Req 7.2).
 * Neutral-atom strong-line pages from the NIST Handbook are cached beside
 * the other subatomic sources; hydrogen is represented by the Rydberg formula.
 * @module scripts/tables/subatomic/sourcesSpectra
 */
import { join } from 'node:path';
import { ROOT, cached, fetchSources, readSource } from './sources.js';

export const SPECTRA_JSON_PATH = join(ROOT, 'reference', 'spectra.subatomic.v1.json');
export const SPECTRA_INC_PATH = join(ROOT, 'wasm-kernel', 'src', 'tables', 'spectra.inc');
const HANDBOOK = 'https://physics.nist.gov/PhysRefData/Handbook/Tables/';

/** The kernel Element_Table elements, in proton-number order: `[Z, symbol, page name]`. */
export const SPECTRAL_ELEMENTS = Object.freeze([
  [1, 'H', 'hydrogen'],
  [2, 'He', 'helium'],
  [3, 'Li', 'lithium'],
  [4, 'Be', 'beryllium'],
  [5, 'B', 'boron'],
  [6, 'C', 'carbon'],
  [7, 'N', 'nitrogen'],
  [8, 'O', 'oxygen'],
  [9, 'F', 'fluorine'],
  [10, 'Ne', 'neon'],
  [11, 'Na', 'sodium'],
  [12, 'Mg', 'magnesium'],
  [15, 'P', 'phosphorus'],
  [16, 'S', 'sulfur'],
  [17, 'Cl', 'chlorine'],
  [18, 'Ar', 'argon'],
  [19, 'K', 'potassium'],
  [20, 'Ca', 'calcium'],
  [26, 'Fe', 'iron'],
  [35, 'Br', 'bromine'],
  [53, 'I', 'iodine'],
]);

/** The hydrogen value fixed by the design, in inverse metres. */
export const HYDROGEN_RYDBERG_M_INV = '1.0967758e7';
export const SPECTRA_SOURCES = Object.freeze({
  rydberg: {
    citation:
      'Rydberg formula for neutral hydrogen; hydrogen wavelengths are computed from 1/lambda = R_H (1/n_low^2 - 1/n_high^2)',
    url: `${HANDBOOK}hydrogentable3.htm`,
    constant_m_inv: HYDROGEN_RYDBERG_M_INV,
  },
  nist_asd: {
    citation:
      'J. E. Sansonetti and W. C. Martin, Handbook of Basic Atomic Spectroscopic Data, J. Phys. Chem. Ref. Data 34, 1559-2259 (2005), neutral-atom strong-line tables',
    doi: '10.1063/1.1800011',
    url: 'https://physics.nist.gov/PhysRefData/Handbook/periodictable.htm',
    wavelength_uncertainty:
      'The Handbook strong-line tables do not state wavelength uncertainties; each line retains its underlying reference id.',
  },
});

export const spectraFile = (symbol, name) => `nist-asd-strong-${name}-${symbol}-I.html`;
export const spectraUrl = (_symbol, name) => `${HANDBOOK}${name}table2_a.htm`;
export const spectralSourceFiles = () =>
  SPECTRAL_ELEMENTS.slice(1).map(([z, symbol, name]) => ({
    z,
    symbol,
    file: spectraFile(symbol, name),
    url: spectraUrl(symbol, name),
  }));
export const spectraCached = () => cached(spectralSourceFiles().map((f) => f.file));
export const fetchSpectra = (opts) => fetchSources(spectralSourceFiles(), opts);
export const readSpectraSource = (symbol) => {
  const row = spectralSourceFiles().find((f) => f.symbol === symbol);
  if (!row) throw new Error(`Spectral_Table: no NIST source for ${symbol}`);
  return readSource(row.file);
};
