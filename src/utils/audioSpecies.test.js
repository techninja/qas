/**
 * The species census and the noise grain (tasks 17.2, 26.2): the census (an
 * element at one isotope mass, most populous first) that the Element_Chord
 * pad reads (the per-species voices are folded into the pad,
 * `audioChord.test.js`), and the seeded noise grain's node chain.
 *
 * **Validates: Requirements 23.2, 23.9, 33.3, 33.30**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { speciesCensus } from './audioSpecies.js';
import { fillNoise, noiseBuffer, startGrain } from './audioGrain.js';
import { fakeAudioContext, nodesOf } from './audioTestKit.js';
import { fakeSnapshot } from './audioSnapKit.js';

test('the census groups atoms by element and isotope mass, most populous first', () => {
  const atoms = [
    { id: 1, el: 3, mass: 15.999 },
    { id: 2, el: 0, mass: 1.008 },
    { id: 3, el: 0, mass: 2.014 },
    { id: 4, el: 0, mass: 1.008 },
  ];
  const census = speciesCensus(fakeSnapshot({ atoms }));
  assert.deepEqual(
    census.map((c) => [c.el, c.mass, c.count]),
    [
      [0, 1.008, 2],
      [0, 2.014, 1],
      [3, 15.999, 1],
    ],
  );
  assert.deepEqual(speciesCensus(fakeSnapshot()), [], 'no atoms, no species');
});

test('the noise is seeded, in [−1, 1), and made once per context; a grain is band-passed noise', () => {
  const a = fillNoise(new Float32Array(4096));
  assert.deepEqual(a, fillNoise(new Float32Array(4096)), 'repeatable');
  assert.ok(a.every((v) => v >= -1 && v < 1) && a.some((v) => v < -0.5) && a.some((v) => v > 0.5));
  const ctx = /** @type {any} */ (fakeAudioContext());
  assert.equal(noiseBuffer(ctx), noiseBuffer(ctx));
  const dest = ctx.createGain();
  const g = startGrain(ctx, dest, { freq: 800, q: 3, peak: 0.4, env: {} }, 0);
  const [src] = nodesOf(ctx, 'buffersource');
  const [band] = nodesOf(ctx, 'biquad');
  assert.deepEqual(
    [src.loop, src.buffer, src.outputs[0], band.type],
    [true, noiseBuffer(ctx), band, 'bandpass'],
  );
  assert.deepEqual(
    [band.frequency.calls[0][1], band.Q.calls[0][1], band.outputs[0], g.amp.outputs[0]],
    [800, 3, g.amp, dest],
  );
  g.fade(0.05);
  assert.equal(src.stops.length, 2, 'a stolen grain fades and stops early');
});
