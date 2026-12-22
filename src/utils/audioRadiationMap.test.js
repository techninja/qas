/**
 * Property 30, including the optical extension of subatomic-expansion task
 * 5.11: every kind's quantised Radiation_Voice pitch is non-decreasing in
 * energy, stays in its pitch band and on the chosen Consonance_Scale, with
 * edge clamping. Visible and ultraviolet photon wavelengths use the
 * piecewise wavelength map instead of the former C4 hold.
 *
 * **Validates: Requirements 19.3, 36.5, 36.9**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { KEYS, SCALES, isInScale } from './audioScale.js';
import {
  HC_KEV_NM,
  PHOTON_LINE_POINTS,
  RADIATION_BANDS,
  bandNote,
  pitchBand,
  radiationNote,
  radiationPitch,
} from './audioRadiationMap.js';

const kind = fc.constantFrom(...Object.keys(RADIATION_BANDS));
const scale = fc.constantFrom(...Object.keys(SCALES));
const key = fc.constantFrom(...KEYS);
const exponent = fc.double({ min: -6, max: 6, noNaN: true });
const wavelength = fc.double({ min: 10, max: 750, noNaN: true });

test('visible and ultraviolet line wavelengths have quantised photon tones', () => {
  assert.deepEqual(
    PHOTON_LINE_POINTS.map((p) => p.note),
    [36, 48, 60, 60, 96],
  );
  assert.deepEqual(
    [750, 380, 10].map((nm) => bandNote('photon', HC_KEV_NM / nm)),
    [36, 48, 60],
    'red C2, violet C3, far-ultraviolet C4',
  );
  assert.deepEqual(
    [656.281, 588.995, 121.568449].map((nm) => radiationNote('photon', HC_KEV_NM / nm)),
    [38, 40, 52],
    'H-alpha, sodium D and Lyman-alpha follow their wavelengths',
  );
  assert.equal(bandNote('photon', 0.5), 60, 'soft X-rays hold at C4 up to 1 keV');
});

test('Property 30: radiation pitch rises with energy within a kind, including the optical band', () => {
  fc.assert(
    fc.property(kind, scale, key, exponent, exponent, (k, s, tonic, a, b) => {
      const [lo, hi] = [10 ** Math.min(a, b), 10 ** Math.max(a, b)];
      const [n0, n1] = [radiationNote(k, lo, s, tonic), radiationNote(k, hi, s, tonic)];
      assert.ok(n0 <= n1, `${k}: ${lo} keV -> ${n0}, ${hi} keV -> ${n1}`);
      const [f0, f1] = [radiationPitch(k, lo, s, tonic), radiationPitch(k, hi, s, tonic)];
      const [floor, ceiling] = pitchBand(k);
      assert.ok(f0 >= floor - 1e-9 && f1 <= ceiling + 1e-9, `${k} stays in band`);
      assert.ok(isInScale(f0, s, tonic) && isInScale(f1, s, tonic), `${k} stays in ${tonic} ${s}`);
      const band = RADIATION_BANDS[k];
      assert.equal(radiationNote(k, band.e0 / 10, s, tonic), radiationNote(k, band.e0, s, tonic));
      assert.equal(radiationNote(k, band.e1 * 10, s, tonic), radiationNote(k, band.e1, s, tonic));
    }),
    { numRuns: 200 },
  );

  fc.assert(
    fc.property(wavelength, wavelength, scale, key, (a, b, s, tonic) => {
      const [lowEnergyNm, highEnergyNm] = [Math.max(a, b), Math.min(a, b)];
      const low = radiationNote('photon', HC_KEV_NM / lowEnergyNm, s, tonic);
      const high = radiationNote('photon', HC_KEV_NM / highEnergyNm, s, tonic);
      assert.ok(low <= high, `${lowEnergyNm} nm -> ${low}, ${highEnergyNm} nm -> ${high}`);
    }),
    { numRuns: 200 },
  );
});
