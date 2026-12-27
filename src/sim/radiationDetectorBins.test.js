/**
 * The Detector_Plot's data (subatomic-expansion task 13.20; Req 46.1–46.5;
 * design Component 26 "Detector_Plot"), radiationDetector.js and
 * radiationDetectorNuclide.js:
 * - bins: each hit in the 1 s bin of its frame on the absolute grid, a
 *   ring of the last 120 whole bins, older hits dropped;
 * - anchor: t₀ at the next bin edge after the event; R₀'s window is the
 *   5 whole bins after it; a scene load empties the plot;
 * - R₀: the rate at t₀ of a decay whose 5 s mean is the measured mean, so
 *   the curve's 5 s mean equals it for any shown half-life;
 * - Expected_Curve: R₀ at t₀ and half of it one T_shown later, with
 *   T_shown = t½ / (s · 90 fs): ¹²⁸I at neutron_activation's clock shows
 *   as 5.0 s;
 * - clock changes: a factor change within an epoch is marked and anchors;
 *   a load's factor, or the first one known, is not a change;
 * - the nuclide: most Decay_Events since t₀, then most atoms of a nuclide
 *   that decays here (not ¹²⁸Te or ²⁸²Cn).
 * Property 37 is task 13.21's (radiationDetector.test.js).
 * **Validates: Requirements 46.1, 46.2, 46.3, 46.4, 46.5**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as D from './radiationDetector.js';
import * as N from './radiationDetectorNuclide.js';
import { shownSeconds } from './decayClock.js';
import { setFullTier } from './nuclideFull.js';
import { DECAY_COLUMNS } from './simCoreDecayCmds.js';

const near = (/** @type {number} */ a, /** @type {number} */ b, eps = 1e-9) =>
  assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);

test('each hit lies in the 1 s bin of its frame; the ring keeps the last 120 whole bins', () => {
  const d = D.createDetector(0, 1);
  for (const f of [0, 59, 60, 61, 119, 3000]) D.addHit(d, f);
  D.advance(d, 3010);
  assert.deepEqual(
    [0, 1, 50].map((b) => D.countAt(d, b)),
    [2, 3, 1],
  );
  const s = D.shownBins(d);
  assert.deepEqual(
    [s.first, s.last, s.counts.length],
    [-70, 49, 120],
    'the 120 whole bins before bin 50',
  );
  assert.equal(
    s.counts.reduce((a, n) => a + n, 0),
    5,
    'the bins sum to the hits in their span',
  );
  D.advance(d, 121 * 60 + 30);
  assert.deepEqual(
    [D.countAt(d, 0), D.countAt(d, 1)],
    [0, 3],
    'bin 0 has left the ring, bin 1 is the oldest',
  );
  assert.equal(D.addHit(d, 30), false);
  assert.deepEqual([d.total, d.dropped], [6, 1]);
  D.advance(d, 400 * 60);
  assert.equal(
    D.shownBins(d).counts.reduce((a, n) => a + n, 0),
    0,
    'a stale slot reads 0',
  );
});

test('t₀ is the next bin edge after the event; R₀ is measured over the 5 whole bins after it', () => {
  const d = D.createDetector(130, 1);
  assert.deepEqual([d.at, d.t0, d.why], [130, 180, 'open']);
  const hits = (/** @type {number[][]} */ fn) => fn.forEach(([f, n]) => { for (let i = 0; i < n; i++) D.addHit(d, f); }); // prettier-ignore
  hits([
    [170, 9],
    [180, 4],
    [250, 2],
    [479, 4],
  ]);
  D.advance(d, 479);
  assert.equal(D.anchorMean(d), null, 'the window ends at frame 480');
  hits([[480, 7]]);
  D.advance(d, 480);
  assert.equal(
    D.anchorMean(d),
    2,
    '10 hits in frames 180–479, none of the 9 before t₀ or the 7 after',
  );
  D.anchorAt(d, 480, 'press');
  assert.deepEqual([d.t0, D.anchorMean(d)], [480, null]);
  D.resetDetector(d, 3, 2);
  assert.deepEqual(
    [d.epoch, d.t0, d.why, d.total, D.countAt(d, 8), d.marks],
    [2, 60, 'load', 0, 0, []],
  );
});

test('R₀ is the rate at t₀ of a decay with the measured 5 s mean; the curve halves every T_shown', () => {
  for (const T of [0.5, 2.035, 5.003, 10, 1e9]) {
    const r0 = D.unbiasedR0(3, T);
    const mean = (r0 * T * -Math.expm1((-5 / T) * Math.LN2)) / (5 * Math.LN2); // the curve's 5 s mean
    near(mean, 3, 1e-9);
    const c = { r0, mean: 3, t0: 600, tShownS: T, from: 900 };
    near(D.curveRate(c, 600), r0);
    near(D.curveRate(c, 600 + T * 60), r0 / 2);
  }
  near(D.unbiasedR0(3, 5), 3 * 2 * Math.LN2, 1e-12);
  assert.equal(D.unbiasedR0(3, Infinity), 3, 'no decay: the mean itself');
  const d = D.createDetector(0, 1);
  for (let f = 0; f < 300; f += 30) D.addHit(d, f);
  D.advance(d, 300);
  assert.deepEqual([D.expectedCurve(d, NaN), D.expectedCurve(d, Infinity)], [null, null], 'no finite half-life, no curve'); // prettier-ignore
  const c = /** @type {D.ExpectedCurve} */ (D.expectedCurve(d, 5));
  assert.deepEqual([c.mean, c.t0, c.from], [2, 0, 300]);
  near(c.r0, 4 * Math.LN2);
  // ¹²⁸I's 24.99 min at neutron_activation's Decay_Clock 3.33·10¹⁵ shows as 5.0 s.
  near(shownSeconds(24.99 * 60, 3.33e15), 5.003, 1e-3);
  assert.equal(N.shownText(shownSeconds(24.99 * 60, 3.33e15)), '5.0 s');
});

test('a Decay_Clock change within an epoch is marked and anchors; a load’s factor is not a change', () => {
  const d = D.createDetector(0, 1);
  assert.equal(D.trackClock(d, null, 1, 10), false, 'not read yet');
  assert.equal(D.trackClock(d, 3.33e15, 1, 20), false, 'the first factor known');
  assert.equal(D.trackClock(d, 3.33e15, 1, 30), false, 'unchanged');
  assert.equal(D.trackClock(d, 1e12, 1, 610), true);
  assert.deepEqual([d.marks, d.t0, d.why], [[{ frame: 610, factor: 1e12 }], 660, 'clock']);
  assert.equal(D.trackClock(d, null, 1, 700), false, 'an unknown factor keeps the last');
  assert.equal(D.trackClock(d, 4.3e20, 2, 5), false, 'a new epoch: the scene’s own clock');
  assert.equal(d.marks.length, 1);
  D.advance(d, 610 + 121 * 60);
  D.trackClock(d, 1, 2, 610 + 121 * 60);
  assert.deepEqual(
    d.marks.map((m) => m.factor),
    [1],
    'a mark older than the window goes',
  );
});

test('the curve’s nuclide: most Decay_Events since t₀, then most atoms; the label', () => {
  setFullTier(JSON.parse(readFileSync(new URL('../data/nuclidesFull.json', import.meta.url), 'utf8'))); // prettier-ignore
  const row = (/** @type {number} */ z, /** @type {number} */ n) => {
    const r = new Float64Array(DECAY_COLUMNS.length);
    [r[DECAY_COLUMNS.indexOf('z0')], r[DECAY_COLUMNS.indexOf('n0')]] = [z, n];
    return r;
  };
  const store = { epoch: 3, parents: [{ type: 'decay', row: row(53, 75), count: 4 }, { type: 'decay', row: row(53, 75), count: 2 }, { type: 'decay', row: row(0, 1), count: 9 }, { type: 'capture', row: row(53, 74), count: 7 }] }; // prettier-ignore
  const base = N.decayBase({ ...store, parents: [{ type: 'decay', row: row(0, 1), count: 8 }] });
  const since = N.decaysSince(store, base);
  assert.deepEqual(
    [...since],
    [
      ['53:75', 6],
      ['0:1', 1],
    ],
  );
  assert.deepEqual([...N.decaysSince(store, { ...base, epoch: 2 })], [['53:75', 6], ['0:1', 9]], 'another epoch’s base counts as none'); // prettier-ignore
  // ¹²⁸Te (2β⁻ only) and ²⁸²Cn (fission only) are radioactive but never decay here: not choices.
  assert.deepEqual([[53, 75], [0, 1], [52, 76], [112, 170]].map(([z, n]) => N.willDecay(z, n)), [true, true, false, false]); // prettier-ignore
  const te = { comp: { z: 52, n: 76, flags: 4 } };
  const atoms = [{ comp: { z: 53, n: 75, flags: 4 } }, { comp: { z: 53, n: 74, flags: 0 } }, { comp: { z: 1, n: 2, flags: 4 } }, te, te, { comp: null }]; // prettier-ignore
  const list = N.nuclideChoices(since, N.presentNuclides(atoms), '84:126');
  assert.deepEqual(list.map((c) => [c.key, c.decays, c.atoms]), [['53:75', 6, 1], ['0:1', 1, 0], ['1:2', 0, 1], ['84:126', 0, 0]]); // prettier-ignore
  const curve = { r0: 2.7726, mean: 2, t0: 0, tShownS: 5, from: 300 };
  assert.equal(N.curveLabel(list[0], 3.33e15, curve), 'Expected curve: ¹²⁸I · t½ 24.99 min (NUBASE2020) · decay clock ×3.3×10¹⁵ · shown half-life 5.0 s · R₀ 2.77 /s at t₀ (5 s mean 2.00 /s).'); // prettier-ignore
  assert.equal(N.curveLabel(list[1], 3.33e15, null), 'Expected curve: ¹n · t½ 609.8 s (NUBASE2020) · decay clock ×3.3×10¹⁵ · shown half-life 2.0 s · R₀: measuring the 5 s after t₀.'); // prettier-ignore
  assert.equal(N.tableHalfLife(0, 1).full, true);
  assert.match(N.detectorWhy(1, false), /^An ideal counter/);
  assert.match(N.detectorWhy(3.33e15, true), /times faster.*full tables/);
});
