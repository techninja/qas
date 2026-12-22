/*
 * Spectral_Table unit tests (subatomic-expansion task 5.1, Req 7.2, 7.4,
 * 7.5): NIST page parsing and selection, citations, the sodium D doublet,
 * and the generated kernel projection.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { emitSpectraInc } from './emitSpectra.js';
import { angstromToNm, parseStrongLines } from './parseSpectra.js';
import { selectStrongLines } from './spectraAssemble.js';
import { spectraJsonFromSources } from './spectra.js';
import { SPECTRA_INC_PATH, SPECTRA_JSON_PATH, spectraCached } from './sourcesSpectra.js';
import { validateSpectra } from './spectraValidate.js';

const text = readFileSync(SPECTRA_JSON_PATH, 'utf8');
const fresh = () => JSON.parse(text);

test('the NIST strong-line reader keeps neutral numeric lines and their medium', () => {
  const page = `
    Intensity Wavelength (&Aring;) Spectrum Ref.
                 Vacuum
    90 P 300.15 Na II W71
    5 P 2852.81 Na I R56
                 Air
    2 4664.811 Na I R56
    15* P,c 3302.37 Na I R56
       3426.86 Na I R56
  `;
  assert.deepEqual(parseStrongLines(page, 'Na'), [
    { wavelength_angstrom: '2852.81', wavelength_nm: '285.281', intensity: '5', medium: 'vacuum', line_ref: 'R56' }, // prettier-ignore
    { wavelength_angstrom: '4664.811', wavelength_nm: '466.4811', intensity: '2', medium: 'air', line_ref: 'R56' }, // prettier-ignore
    { wavelength_angstrom: '3302.37', wavelength_nm: '330.237', intensity: '15', medium: 'air', line_ref: 'R56' }, // prettier-ignore
  ]);
  assert.equal(angstromToNm('5889.950'), '588.9950');
  assert.throws(() => parseStrongLines('Vacuum\n10 100.0 Na II R1', 'Na'), /no numeric neutral/);
});

test('selection keeps two strongest visible and two strongest overall lines', () => {
  const row = (wavelength_angstrom, intensity) => ({
    wavelength_angstrom,
    wavelength_nm: angstromToNm(wavelength_angstrom),
    intensity,
    medium: Number(wavelength_angstrom) < 2000 ? 'vacuum' : 'air',
    line_ref: 'R1',
  });
  const selected = selectStrongLines([
    row('1000.0', '1000'),
    row('2000.0', '900'),
    row('4000.0', '30'),
    row('5000.0', '50'),
    row('6000.0', '40'),
  ]);
  assert.deepEqual(selected.map((l) => l.wavelength_angstrom), ['1000.0', '2000.0', '5000.0', '6000.0']); // prettier-ignore
  assert.deepEqual(selected.map((l) => l.rel_intensity), ['1', '0.9', '0.05', '0.04']); // prettier-ignore
  assert.ok(selected.every((l) => l.source === 'nist_asd' && l.wavelength_uncertainty_nm === null)); // prettier-ignore
});

test('the committed table is cited, small, and includes hydrogen and the sodium D doublet', () => {
  const doc = fresh();
  assert.deepEqual(validateSpectra(doc), []);
  assert.deepEqual(doc.counts, { elements: 21, tabulated_elements: 20, lines: doc.counts.lines });
  assert.ok(doc.counts.lines >= 40 && doc.counts.lines <= 80, `${doc.counts.lines} lines`);
  assert.deepEqual(doc.elements[0].lines, []);
  assert.equal(doc.elements[0].rydberg, true);
  const sodium = doc.elements.find((e) => e.symbol === 'Na');
  assert.deepEqual(
    sodium.lines.map((l) => l.wavelength_nm),
    ['588.9950', '589.5924'],
  );
  assert.equal(doc.sources.nist_asd.files.length, 20);
});

test('the Rust include is exactly the JSON projection', () => {
  const doc = fresh();
  const inc = readFileSync(SPECTRA_INC_PATH, 'utf8');
  assert.equal(inc, emitSpectraInc(doc));
  assert.match(inc, /pub const SPECTRAL_ELEMENT_ROWS: usize = 21;/);
  assert.match(inc, /\(588\.9950, 1\.0\).*Na I/);
  assert.match(inc, /\(589\.5924, 0\.5\).*Na I/);
});

test(
  'the cached NIST source pages regenerate the committed JSON',
  { skip: !spectraCached() },
  () => {
    assert.equal(spectraJsonFromSources(), text);
  },
);
