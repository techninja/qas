/**
 * Property 36: Energy and Spectrum views share the histogram accumulator.
 * Every in-window birth is counted once in its energy kind/bin, and every
 * photon is counted once again by the wavelength projection λ = hc/E.
 * **Validates: Requirements 45.1, 45.2, 45.9, 48.4**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { createRadiationStore, ingestRadiation } from './radiationIngest.js';
import {
  N_BINS,
  binOf,
  createHistogram,
  syncHistogram,
} from './radiationHistogram.js';
import { seriesTotal, wavelengthSeries } from './radiationSpectrum.js';

const birth = fc.record({
  frame: fc.integer({ min: 0, max: 1200 }),
  kind: fc.integer({ min: 0, max: 5 }),
  keV: fc
    .double({ min: 1e-10, max: 1e8, noNa: true, noDefaultInfinity: true })
    .filter(Number.isFinite),
  x: fc.integer({ min: 0, max: 2000 }),
  y: fc.integer({ min: 0, max: 1200 }),
});

/** One-birth delivery in the worker layout. */
function delivery(id, b) {
  return {
    epoch: 1,
    frame: b.frame,
    n: id,
    births: Float64Array.of(id, b.kind, b.keV, b.x, b.y, 0),
    nBirths: 1,
    decayEvents: new Float64Array(0),
    nDecay: 0,
    captureEvents: new Float64Array(0),
    nCapture: 0,
    interactEvents: new Float64Array(0),
    nInteract: 0,
    trackVerts: new Float64Array(0),
    nTrackVerts: 0,
    photonRays: new Float64Array(0),
    nPhotonRays: 0,
  };
}

const sumBins = (h, kind) => {
  let n = h.under[kind] + h.over[kind];
  for (let b = 0; b < N_BINS; b++) n += h.counts[kind * N_BINS + b];
  return n;
};

test('Property 36: each birth counts once in energy and each photon once in wavelength', () => {
  fc.assert(
    fc.property(
      fc.array(birth, { maxLength: 80 }).map((rows) => rows.sort((a, b) => a.frame - b.frame)),
      fc.integer({ min: 0, max: 1200 }),
      fc.integer({ min: 1, max: 1200 }),
      (births, now, frames) => {
        const s = createRadiationStore();
        births.forEach((b, i) => ingestRadiation(s, delivery(i + 1, b)));
        const h = createHistogram();
        syncHistogram(h, s, { frames, since: { epoch: 1, frame: 0 }, now });
        const expected = Array(6).fill(0);
        for (const b of births) if (b.frame > now - frames) expected[b.kind]++;
        assert.deepEqual([...h.totals], expected);
        for (let kind = 0; kind < 6; kind++)
          assert.equal(sumBins(h, kind), expected[kind]);
        const wavelengthCount =
          seriesTotal(wavelengthSeries(h)) + h.under[0] + h.over[0];
        assert.equal(
          wavelengthCount,
          h.totals[0],
          'the same photons appear once in wavelength view',
        );
        const ordered = births
          .map((b) => b.keV)
          .sort((a, b) => a - b)
          .map(binOf);
        assert.ok(ordered.every((b, i) => i === 0 || b >= ordered[i - 1]));
      },
    ),
    { numRuns: 200 },
  );
});

test('Property 36: adding and then expiring a photon restores both views', () => {
  fc.assert(
    fc.property(
      birth.filter((b) => b.kind === 0),
      (b) => {
        const s = createRadiationStore();
        const h = createHistogram();
        ingestRadiation(s, delivery(1, { ...b, frame: 10 }));
        syncHistogram(h, s, {
          frames: 10,
          since: { epoch: 1, frame: 0 },
          now: 10,
        });
        assert.equal(h.totals[0], 1);
        syncHistogram(h, s, {
          frames: 10,
          since: { epoch: 1, frame: 0 },
          now: 20,
        });
        assert.equal(h.totals[0], 0);
        assert.equal(seriesTotal(wavelengthSeries(h)), 0);
      },
    ),
    { numRuns: 200 },
  );
});
