/**
 * Spectrum accumulator examples: emitted photon births and absorbed
 * PR_ABSORBED rays stay separate, λ uses particlePalette hc, and a dragged
 * region filters each by its recorded point.
 * **Validates: Requirements 14.5, 48.1, 48.3, 48.4**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRadiationStore, ingestRadiation } from './radiationIngest.js';
import { createHistogram, syncHistogram } from './radiationHistogram.js';
import { HC_EV_NM } from './particlePalette.js';
import {
  photonCount,
  wavelengthRange,
  wavelengthSeries,
} from './radiationSpectrum.js';
import { recordInRegion, spectrumScopeKey } from './spectrometerRegion.js';
import { RAY_FLAG } from './simProtocolTracks.js';

const ray = (x, y, eV, flags = RAY_FLAG.ABSORBED) => [
  0,
  0,
  0,
  x,
  y,
  0,
  eV,
  flags,
];
const d = {
  epoch: 1,
  frame: 10,
  n: 0,
  births: Float64Array.from([
    1,
    0,
    (HC_EV_NM / 589) * 1e-3,
    100,
    100,
    0,
    2,
    0,
    (HC_EV_NM / 656) * 1e-3,
    900,
    900,
    0,
    3,
    1,
    5,
    100,
    100,
    0,
  ]),
  nBirths: 3,
  decayEvents: new Float64Array(0),
  nDecay: 0,
  captureEvents: new Float64Array(0),
  nCapture: 0,
  interactEvents: new Float64Array(0),
  nInteract: 0,
  trackVerts: new Float64Array(0),
  nTrackVerts: 0,
  photonRays: Float64Array.from([
    ...ray(120, 120, HC_EV_NM / 589),
    ...ray(950, 950, HC_EV_NM / 656),
    ...ray(120, 120, 400, RAY_FLAG.ESCAPED),
  ]),
  nPhotonRays: 3,
};

const window = (region) => ({
  frames: 600,
  since: { epoch: 1, frame: 0 },
  now: 10,
  scope: spectrumScopeKey(region),
  accept: (ring, o) => recordInRegion(region, ring, o),
});

test('emitted and absorbed photons use separate shared accumulators and region points', () => {
  const s = createRadiationStore();
  ingestRadiation(s, d);
  assert.equal(s.absorbed.total, 2, 'escaped rays are not absorption records');
  const [em, abs] = [createHistogram(), createHistogram()];
  const region = { x0: 0, x1: 500, y0: 0, y1: 500 };
  syncHistogram(em, s, window(region));
  syncHistogram(abs, s.absorbed, window(region));
  assert.deepEqual(
    [photonCount(em), em.totals[1], photonCount(abs)],
    [1, 1, 1],
  );
  const [e, a] = [wavelengthSeries(em), wavelengthSeries(abs)];
  assert.equal(e.length, 1);
  assert.equal(a.length, 1);
  assert.ok(
    Math.abs(e[0].nm / 589 - 1) < 0.012,
    'one 1/100-decade wavelength bin',
  );
  assert.ok(Math.abs(a[0].nm / 589 - 1) < 0.012);
  const range = wavelengthRange(e, a);
  assert.ok(
    range[0] <= Math.log10(380) && range[1] >= Math.log10(750),
    'visible strip fits',
  );
});

test('whole-scene scope counts both emitted photons and both absorptions', () => {
  const s = createRadiationStore();
  ingestRadiation(s, d);
  const [em, abs] = [createHistogram(), createHistogram()];
  syncHistogram(em, s, window(null));
  syncHistogram(abs, s.absorbed, window(null));
  assert.deepEqual([photonCount(em), photonCount(abs)], [2, 2]);
});
