/**
 * The Energy_Histogram (subatomic-expansion task 13.18; Req 45.1–45.7;
 * design Component 26 "Energy_Histogram") on synthetic Radiation_Deliveries
 * in the worker's layout:
 * - the bins: 1/100 decade from 1 meV to 100 MeV, `binOf` exact at every
 *   edge, under- and overflow;
 * - the window: 600 frames sliding with `now`, "since open", a pause, a
 *   new epoch, the ring's 65 536 births shortening it, and `histogramStale`;
 * - Freeze: no change while frozen, the live window after;
 * - the lines, endpoint ticks and Illustrative_Markers with their labels;
 * - the axes and the drawing: the fitted decades, the merged steps, the
 *   count axes, each kind's colour and pattern, the labels in rows.
 * Property 36 (task 13.19) is `radiationHistogram.test.js`.
 * **Validates: Requirements 45.1, 45.2, 45.3, 45.4, 45.5, 45.6, 45.7**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DECAY_COLUMNS, DECAY_STRIDE } from './simCoreDecayCmds.js';
import { CAPTURE_COLUMNS, CAPTURE_STRIDE } from './simCoreCaptureCmds.js';
import { BIRTH_CAP, createRadiationStore, ingestRadiation } from './radiationIngest.js';
import * as H from './radiationHistogram.js';
import { histogramLines, illustrativeKinds } from './radiationHistogramLines.js';
import {
  countScale,
  decadeRange,
  labelRows,
  mergeFactor,
  steps,
} from './radiationHistogramAxes.js';
import { drawHistogram } from './radiationHistogramDraw.js';
import { KIND_STYLES } from './radiationHistogramKinds.js';

const { N_BINS, binOf, binLow, binHigh, createHistogram, syncHistogram, histogramStale } = H;
const row = (/** @type {readonly string[]} */ cols, /** @type {number} */ n, v) => {
  const r = new Array(n).fill(0);
  for (const [k, x] of Object.entries(v)) r[cols.indexOf(k)] = x;
  return r;
};
/** A delivery at `frame` of `births` [id, kind, keV] with Decay and Capture_Event rows. */
const delivery = (frame, births, { epoch = 1, decays = [], captures = [] } = {}) => ({
  epoch, frame, n: 0, nBirths: births.length,
  births: Float64Array.from(births.flatMap(([id, kind, keV]) => [id, kind, keV, 0, 0, 0])),
  decayEvents: Float64Array.from(decays.flat()), nDecay: decays.length,
  captureEvents: Float64Array.from(captures.flat()), nCapture: captures.length,
  interactEvents: new Float64Array(0), nInteract: 0,
  trackVerts: new Float64Array(0), nTrackVerts: 0, photonRays: new Float64Array(0), nPhotonRays: 0,
}); // prettier-ignore
const W10 = (now, frozen = false) => ({ frames: 600, since: { epoch: 1, frame: 0 }, now, frozen });
let ids = 1;
const b = (kind, keV) => [ids++, kind, keV];

test('bins: 1/100 decade from 1 meV to 100 MeV, exact at every edge, with under- and overflow', () => {
  assert.deepEqual(
    [binOf(1e-6), binOf(1), binOf(18.59), binOf(99999.99), N_BINS],
    [0, 600, 726, 1099, 1100],
  );
  assert.deepEqual([0, -1, 9.99e-7, NaN, -5].map(binOf), [-1, -1, -1, -1, -1]);
  assert.deepEqual([binOf(1e5), binOf(3e5), binOf(Infinity)], [N_BINS, N_BINS, N_BINS]);
  for (let k = 0; k < N_BINS; k++) {
    assert.equal(binOf(binLow(k)), k);
    assert.equal(binOf(binHigh(k) * (1 - 2 ** -52)), k, `just under bin ${k}'s top`);
  }
  assert.ok(Math.abs(binHigh(0) / binLow(0) - 10 ** 0.01) < 1e-12, '2.3 % wide');
  assert.deepEqual(
    [10210, 10845, 11706].map(binOf),
    [1000, 1003, 1006],
    'the superheavy α lines apart',
  );
});

test('the window: 600 frames slide with now; a pause holds; each birth counted once by kind', () => {
  const s = createRadiationStore();
  const h = createHistogram();
  ingestRadiation(s, delivery(200, [b(3, 5485.56), b(1, 20)]));
  ingestRadiation(s, delivery(700, [b(1, 300), b(0, 661.657), b(0, 2e5), b(4, 1e-7)]));
  assert.equal(syncHistogram(h, s, W10(700)), true);
  assert.deepEqual([...h.totals], [2, 2, 0, 1, 1, 0], 'frame 200 is inside (700 − 600, 700]');
  assert.deepEqual([h.over[0], h.under[4], h.counts[3 * N_BINS + binOf(5485.56)]], [1, 1, 1]);
  assert.equal(syncHistogram(h, s, W10(700)), false, 'paused: no frame, no change');
  assert.equal(syncHistogram(h, s, W10(790)), false, 'nothing to add or drop');
  assert.equal(syncHistogram(h, s, W10(1299)), true);
  assert.deepEqual([...h.totals], [2, 1, 0, 0, 1, 0], 'frame 200 left; frame 700 stays');
  assert.equal(histogramStale(h, s, W10(1299)), false);
  assert.equal(histogramStale(h, s, W10(1300)), true, 'frame 700 is at the floor of now = 1300');
  ingestRadiation(s, delivery(1310, [b(5, 700)]));
  assert.equal(histogramStale(h, s, W10(1310)), true, 'a new birth');
  syncHistogram(h, s, W10(1310));
  assert.deepEqual([...h.totals], [0, 0, 0, 0, 0, 1]);
  assert.equal(H.windowTotal(h), 1);
});

test('since open, a new epoch, and a ring past 65 536 births shortening the window', () => {
  const s = createRadiationStore();
  const h = createHistogram();
  for (const f of [100, 200, 300]) ingestRadiation(s, delivery(f, [b(1, f)]));
  const open = (frame, epoch = 1) => ({ frames: Infinity, since: { epoch, frame }, now: 300 });
  syncHistogram(h, s, open(150));
  assert.deepEqual([h.totals[1], h.floor], [2, 150], 'births after the open frame');
  syncHistogram(h, s, open(150, 0));
  assert.equal(h.totals[1], 3, 'opened in an earlier epoch: the whole store');
  ingestRadiation(s, delivery(5, [b(0, 1)], { epoch: 2 }));
  syncHistogram(h, s, open(150));
  assert.deepEqual([...h.totals], [1, 0, 0, 0, 0, 0], 'a load empties it');
  const big = createRadiationStore();
  for (let f = 1; f <= 40; f++) ingestRadiation(big, delivery(f, Array.from({ length: 2000 }, () => b(0, 511)))); // prettier-ignore
  const hb = createHistogram();
  syncHistogram(hb, big, W10(40));
  assert.deepEqual([hb.totals[0], hb.shortened, big.total], [BIRTH_CAP, true, 80000]);
  assert.equal(syncHistogram(createHistogram(), null, W10(40)), false);
  assert.equal(syncHistogram(hb, null, W10(40)), true, 'no store: emptied');
  assert.equal(H.windowTotal(hb), 0);
});

test('Freeze keeps the counts while births arrive and the window moves; unfrozen, the live window', () => {
  const s = createRadiationStore();
  const h = createHistogram();
  ingestRadiation(s, delivery(10, [b(3, 5304), b(3, 5304)]));
  syncHistogram(h, s, W10(10));
  const before = [...h.counts];
  ingestRadiation(s, delivery(900, [b(1, 100)]));
  assert.equal(syncHistogram(h, s, W10(900, true)), false);
  assert.equal(histogramStale(h, s, W10(900, true)), false, 'frozen: nothing to redraw');
  assert.deepEqual([...h.counts], before);
  assert.equal(syncHistogram(h, s, W10(900)), true);
  assert.deepEqual([...h.totals], [0, 1, 0, 0, 0, 0]);
});

const D = (v) => row(DECAY_COLUMNS, DECAY_STRIDE, { parent_particle: -1, n_particles: 1, ...v });
const C = (v) => row(CAPTURE_COLUMNS, CAPTURE_STRIDE, { n_gamma: 1, ...v });

test('lines take their parent’s label; β continua get endpoint ticks; illustrative parents are marked', () => {
  const s = createRadiationStore();
  const at = (/** @type {number} */ n, /** @type {(i: number) => number[]} */ f) => Array.from({ length: n }, (_, i) => f(i)); // prettier-ignore
  const po = at(6, (i) => D({ parent: 3550, z0: 84, n0: 126, mode: 0, q_kev: 5407.5, first_particle: 100 + i })); // prettier-ignore
  const t3 = at(20, (i) => D({ parent: 3, z0: 1, n0: 2, mode: 1, q_kev: 18.592, first_particle: 200 + i })); // prettier-ignore
  const og = at(5, (i) => D({ parent: 4376, z0: 118, n0: 176, mode: 0, q_kev: 11867.9, flags: 1, first_particle: 300 + i })); // prettier-ignore
  const nh = at(5, (i) => C({ kind: 4, z0: 1, n0: 0, z1: 1, n1: 1, first_photon: 400 + i }));
  const births = [
    ...at(6, (i) => [100 + i, 3, 5304.2 + 0.05 * i]),
    ...at(20, (i) => [200 + i, 1, i < 6 ? 5.5 : 0.5 + 0.9 * i]),
    ...at(5, (i) => [300 + i, 3, 11706.25]),
    ...at(5, (i) => [400 + i, 0, 2223.2]),
    ...at(6, (i) => [500 + i, 0, 510.99895]),
    ...at(5, (i) => [600 + i, 0, 661.657]),
    ...at(300, (i) => [700 + i, 1, 50 * 1.01 ** (i % 100)]), // a parentless continuum, 3 a bin
  ];
  ingestRadiation(s, delivery(50, births, { decays: [...po, ...t3, ...og], captures: nh }));
  const h = createHistogram();
  syncHistogram(h, s, W10(50));
  const { lines, ticks } = histogramLines(h, s.parents);
  assert.deepEqual(
    lines.map((l) => [l.text, l.count, l.illustrative]),
    [
      ['e⁺e⁻ annihilation 511.0 keV', 6, false],
      ['γ 661.7 keV (source or beam)', 5, false],
      ['n + ¹H → ²H γ 2223.2 keV', 5, false],
      ['²¹⁰Po α 5.30 MeV', 6, false],
      ['²⁹⁴Og α 11.71 MeV', 5, true],
    ],
    'no line in the ³H continuum (6 in one bin) or the parentless one',
  );
  assert.deepEqual(lines.map((l) => l.bin), [binOf(510.99895), binOf(661.657), binOf(2223.2), binOf(5304.3), binOf(11706.25)]); // prettier-ignore
  assert.deepEqual(ticks.map((t) => [t.text, t.kind, t.bin, t.illustrative]), [['³H endpoint 18.59 keV', 1, binOf(18.592), false]]); // prettier-ignore
  assert.deepEqual(illustrativeKinds(h, s.parents), [false, false, false, true, false, false]);
});

test('axes: whole decades holding the shown counts (at least three), merged steps, linear and log counts', () => {
  const s = createRadiationStore();
  ingestRadiation(s, delivery(5, [b(3, 10210), b(3, 11706), b(1, 0.05), b(1, 16.3)]));
  const h = createHistogram();
  syncHistogram(h, s, W10(5));
  const all = Array(6).fill(true);
  const alphas = all.map((_, k) => k === 3);
  assert.deepEqual(decadeRange(h, all), [-2, 5]);
  assert.deepEqual(decadeRange(h, alphas), [2, 5], 'α at 10 MeV: widened down to 100 keV');
  assert.deepEqual(
    decadeRange(
      h,
      all.map(() => false),
    ),
    [0, 4],
    'nothing shown',
  );
  assert.deepEqual(
    decadeRange(h, alphas, [{ kind: 3, bin: binOf(5) }]),
    [0, 5],
    'a tick widens it',
  );
  assert.deepEqual(
    [mergeFactor(300, 300), mergeFactor(300, 600), mergeFactor(700, 330)],
    [2, 1, 5],
  );
  const st = steps(h, 3, 800, 300, 3);
  assert.deepEqual(
    [st.length, st[Math.floor((1000 - 800) / 3)], st.reduce((a, n) => a + n, 0)],
    [100, 1, 2],
  );
  const lin = countScale(37, false);
  const log = countScale(37, true);
  assert.deepEqual([lin.top, lin.ticks, lin.y(25)], [50, [0, 25, 50], 0.5]);
  assert.deepEqual([log.top, log.ticks, log.y(0), log.y(100)], [100, [1, 10, 100], 0, 1]);
  assert.ok(log.y(1) > 0.1, 'one count shows above the floor');
});

test('drawing: each shown kind in its colour and pattern, photons doubled, ticks dashed, labels in rows', () => {
  const s = createRadiationStore();
  const decays = Array.from({ length: 5 }, (_, i) => D({ parent: 3, z0: 1, n0: 2, mode: 1, q_kev: 18.592, first_particle: 900 + i })); // prettier-ignore
  ingestRadiation(s, delivery(5, [...Array.from({ length: 5 }, (_, i) => [900 + i, 1, 3 + i]), ...Array.from({ length: 6 }, () => b(0, 661.657)), b(3, 5485.56), b(2, 1e-4)], { decays })); // prettier-ignore
  const h = createHistogram();
  syncHistogram(h, s, W10(5));
  const ops = [];
  const ctx = new Proxy(/** @type {Record<string | symbol, any>} */ ({}), {
    get: (t, k) => (k === 'measureText' ? (x) => ({ width: 5 * String(x).length }) : k in t ? t[k] : (...a) => ops.push([k, ...a])), // prettier-ignore
    set: (t, k, v) => ((t[k] = v), ops.push(['set', k, v]), true),
  });
  const view = {
    shown: [true, true, false, true, true, true],
    log: true,
    ...histogramLines(h, s.parents),
  };
  const drawn = drawHistogram(/** @type {any} */ (ctx), { w: 340, h: 180 }, h, view);
  const strokes = [];
  ops.forEach((o, i) => o[0] === 'stroke' && strokes.push(ops.slice(0, i).filter((p) => p[1] === 'strokeStyle').at(-1)?.[2])); // prettier-ignore
  const [gold, sky] = [KIND_STYLES[0].color, KIND_STYLES[1].color];
  assert.deepEqual(strokes.slice(0, 5), [gold, '#0b1220', KIND_STYLES[3].color, sky, sky], 'photons first, doubled; then α, e⁻ and the e⁻ endpoint tick'); // prettier-ignore
  assert.ok(
    ops.some((o) => o[0] === 'setLineDash' && o[1] === KIND_STYLES[1].dash),
    'electrons dashed',
  );
  assert.ok(!strokes.includes(KIND_STYLES[2].color), 'a hidden kind is not drawn');
  assert.deepEqual(drawn.labels, ['³H endpoint 18.59 keV', 'γ 661.7 keV (source or beam)']);
  assert.deepEqual([drawn.decades, drawn.ticks, drawn.top], [[0, 4], 1, 10], 'the hidden positron at 0.1 eV does not widen it'); // prettier-ignore
  assert.deepEqual(labelRows([{ x: 50, w: 40 }, { x: 60, w: 40 }, { x: 70, w: 40 }, { x: 80, w: 40 }, { x: 300, w: 60 }], 340).map((p) => p.row), [0, 1, 2, -1, 0]); // prettier-ignore
});
