/**
 * The Ionisation_Track styles (subatomic-expansion task 3.28; Req 34.3–34.7):
 * the widths per kind, the wall-clock fade and its drawn steps, the viridis
 * energy colour on its logarithmic scale, and the Bragg brightness from the
 * dry-air stopping table.
 * **Validates: Requirements 34.3, 34.4, 34.5, 34.7**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STOPPING } from '#data/stopping.js';
import * as S from './trackStyle.js';

test('widths: α thick, proton medium, e⁻ and e⁺ thin; photons and neutrons have no slot', () => {
  const width = (/** @type {number} */ code) => S.TRACK_WIDTH[S.kindSlot(code)];
  assert.deepEqual(
    [S.KIND.ALPHA, S.KIND.PROTON, S.KIND.ELECTRON, S.KIND.POSITRON].map(width),
    [3, 2, 1, 1],
  );
  assert.deepEqual([S.kindSlot(0), S.kindSlot(4), S.kindSlot(6)], [-1, -1, -1]);
});

test('the fade: exp(−t/0.5 s), 0 from t_max = 2 s; the drawn steps never rise with age', () => {
  assert.equal(S.fade(0), 1);
  assert.ok(Math.abs(S.fade(0.5) - Math.exp(-1)) < 1e-15);
  assert.ok(S.fade(1.99) > 0.018 && S.fade(1.99) < 0.02);
  assert.deepEqual([S.fade(2), S.fade(5)], [0, 0]);
  let prev = Infinity;
  for (let t = 0; t <= 2.5; t += 0.01) {
    const a = S.drawnOpacity(t);
    assert.ok(a <= prev, `t ${t}`);
    assert.ok(a >= S.fade(t) - 1e-12, 'a step rounds the fade up within its half e-fold');
    prev = a;
  }
  assert.deepEqual([S.drawnOpacity(2), S.drawnOpacity(3, 0), S.drawnOpacity(1.5, 3)], [0, 0, 0]);
  assert.equal(S.drawnOpacity(0), 1);
});

test('colour: log₁₀ E from 1 keV to 10 MeV on viridis, 16 bins, dark purple to yellow', () => {
  assert.deepEqual([S.energyPosition(1), S.energyPosition(100), S.energyPosition(1e4)], [0, 0.5, 1]); // prettier-ignore
  assert.deepEqual([S.energyPosition(1e-3), S.energyPosition(1e6)], [0, 1]);
  assert.deepEqual([S.colourBin(1), S.colourBin(5485.56), S.colourBin(1e5)], [0, 14, 15]);
  assert.deepEqual(S.viridis(0), [0x44, 0x01, 0x54]);
  assert.deepEqual(S.viridis(0.5), [0x21, 0x90, 0x8c]);
  assert.deepEqual(S.viridis(1), [0xfd, 0xe7, 0x25]);
  assert.equal(S.BIN_COLOURS.length, 16);
  const lum = (/** @type {string} */ c) =>
    c
      .match(/\d+/g)
      .map(Number)
      .reduce((a, b) => a + b);
  for (let b = 1; b < 16; b++) {
    const [h0, h1] = [S.BIN_COLOURS[b - 1], S.BIN_COLOURS[b]];
    assert.ok(lum(h1.halo) >= lum(h0.halo) - 12, `bin ${b}: viridis brightens with energy`);
    assert.ok(lum(h1.core) > lum(h1.halo), 'the core is the lighter line');
  }
});

test('Bragg: an α track brightens toward its end, peaks near 0.7 MeV, and dims past it', () => {
  const a = STOPPING.alpha;
  for (const i of [0, 49, a.tMev.length - 1])
    assert.ok(Math.abs(S.stoppingPower('alpha', a.tMev[i] * 1e3) / a.sIon[i] - 1) < 1e-12);
  const e0 = 5485.56;
  const bright = (/** @type {number} */ keV) => Math.exp(-S.braggDim(S.KIND.ALPHA, keV, e0) / 2);
  assert.ok(Math.abs(bright(e0) - S.BRAGG_BASE) < 1e-12, 'the start of the track');
  const path = [5000, 4000, 3000, 2000, 1500, 1000];
  for (let i = 1; i < path.length; i++) assert.ok(bright(path[i]) > bright(path[i - 1]));
  assert.ok(bright(700) > 0.9, `the Bragg peak ${bright(700)}`);
  assert.ok(bright(20) < bright(700), 'past the peak the track dims');
  assert.ok(S.braggDim(S.KIND.PROTON, 500, 3000) < S.braggDim(S.KIND.PROTON, 3000, 3000));
  assert.deepEqual(
    [S.braggDim(S.KIND.ELECTRON, 5, 18), S.braggDim(S.KIND.POSITRON, 100, 500)],
    [0, 0],
  );
});
