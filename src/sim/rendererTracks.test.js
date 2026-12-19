/**
 * The Track_Renderer pass on a recording context (subatomic-expansion task
 * 3.28; Req 34.3–34.6, 34.9–34.11): nothing drawn and no loop while the layer
 * is off or no segment is younger than t_max; one stroke pair (glow, core)
 * per bucket at the kind's width, a track's joints shared; the fade clock
 * holds while paused; the annihilation flash, and its 511 keV rays outside
 * the Cloud_Chamber_View only (the ray pass itself: rendererTracksRays.test.js);
 * the chamber legend, with its neutron line (task 15.12).
 * The real-canvas checks per kind are the browser test `track-layer.test.js`.
 * **Validates: Requirements 34.3, 34.4, 34.5, 34.6, 34.10, 34.11, 55.2**
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { RAY_FLAG, TRACK_FLAG, TRACK_KIND_SHIFT } from './simProtocolTracks.js';
import { HALO_PX, KIND } from './trackStyle.js';
import { chamberView, drawTracks, ingestTracks, pageTracks, trackClock } from './rendererTracks.js';
import { trackPassStats } from './rendererTracks.js';
import { drawTrackLegend, legendText, sciText, setLegendRangeScale } from './rendererTracksLegend.js'; // prettier-ignore
import { GLOW_MAX } from './rendererTracksPass.js';

const { START, END, ANNIHILATION } = TRACK_FLAG;
/** A 2D view of a 2000 × 1200 box at 0.5 px/pm on a 1000 × 600 canvas. */
const VIEW = {
  box: [2000, 1200, 0],
  focus: [1000, 600, 0],
  xf: { cx: 500, cy: 300, ppm: 0.5, zoom: 1, persp: false, camDist: 1, focus: [1000, 600, 0], panX: 0, panY: 0 }, // prettier-ignore
};
const G = { view: VIEW, w: 1000, h: 600 };
/** @type {string[]} the ops of the newest recorder, its Path2D calls included */
let opsNow = [];
/** Node has no Path2D: a stand-in that records its `moveTo` and `lineTo` with the context's. */
globalThis.Path2D ??= /** @type {any} */ (
  class {
    moveTo = (...a) => opsNow.push(`moveTo(${a.length})`);
    lineTo = (...a) => opsNow.push(`lineTo(${a.length})`);
  }
);
/** A recording 2D context: method calls and property sets, in order. */
function recorder() {
  /** @type {string[]} */
  const ops = (opsNow = []);
  const gradient = () => ({ addColorStop: () => {} });
  const ctx = new Proxy(
    { createRadialGradient: gradient, createLinearGradient: gradient },
    {
      get: (t, k) =>
        k in t ? t[k] : k in Object.prototype ? undefined : (...a) => ops.push(`${String(k)}(${a.length})`), // prettier-ignore
      set: (_t, k, v) => (ops.push(`${String(k)}=${typeof v === 'object' ? 'obj' : v}`), true),
    },
  );
  return { ctx: /** @type {any} */ (ctx), ops };
}
/** A straight track of `n` segments of kind `kind`, id `id`, along +x at height `y`. */
function track(id, kind, y, n, ke0 = 1000, last = END, dx = 40) {
  return Array.from({ length: n + 1 }, (_, i) => [
    ...[id, 200 + dx * i, y, 0, ke0 * (1 - i / (n + 1))],
    (i === 0 ? START : i === n ? last : 0) | (kind << TRACK_KIND_SHIFT),
  ]);
}
let epoch = 10;
/** Deliver `rows` (and `rays`) as one Track_Delivery of a fresh epoch at wall-clock `ms`. */
function deliver(rows, rays = [], ms = 0, fresh = true) {
  if (fresh) epoch++;
  const d = { epoch, trackVerts: Float64Array.from(rows.flat()), nTrackVerts: rows.length };
  ingestTracks({ ...d, photonRays: Float64Array.from(rays.flat()), nPhotonRays: rays.length }, ms);
}

beforeEach(() => {
  [SimState.subatomic, SimState.paused, SimState.view] = [true, false, { mode: 'ortho', locality: 1 }]; // prettier-ignore
});

test('nothing is drawn while the layer is off or no segment is younger than t_max', () => {
  const { ctx, ops } = recorder();
  drawTracks(ctx, G, false, 0);
  assert.deepEqual(ops, [], 'an empty buffer: no save, no loop');
  deliver(track(1, KIND.ALPHA, 300, 4), [], 1000);
  SimState.subatomic = false;
  drawTracks(ctx, G, false, 1100);
  assert.deepEqual(ops, [], 'layer off (Req 34.10)');
  SimState.subatomic = true;
  drawTracks(ctx, G, false, 3100);
  assert.deepEqual(ops, [], '2.1 s after the newest segment');
});

test('per bucket a glow and the kind’s 1 px core copies (α 5, p 3, e± 1), the joints shared', () => {
  const rows = [
    ...track(1, KIND.ALPHA, 200, 3, 4000),
    ...track(2, KIND.PROTON, 400, 3, 3000),
    ...track(3, KIND.ELECTRON, 600, 3, 300),
    ...track(4, KIND.POSITRON, 800, 3, 300),
  ];
  deliver(rows, [], 5000);
  const { ctx, ops } = recorder();
  drawTracks(ctx, G, false, 5000);
  const s = trackPassStats();
  assert.equal(s.segments, 12);
  assert.ok(s.buckets >= 4 && s.buckets <= 12, JSON.stringify(s));
  const widths = new Set(ops.filter((o) => o.startsWith('lineWidth=')).map((o) => Number(o.slice(10)))); // prettier-ignore
  assert.deepEqual([...widths].sort(), [1, 1 + HALO_PX, 2 + HALO_PX, 3 + HALO_PX].sort());
  // Each bucket: one glow stroke, then its kind's core copies, each one translate away and back.
  const strokes = ops.filter((o) => o === 'stroke(1)').length;
  const copies = ops.filter((o) => o === 'translate(2)').length / 2;
  assert.deepEqual([s.strokes, strokes, copies], [strokes, strokes, strokes - s.buckets]);
  const per = { alpha: 5, proton: 3 };
  assert.ok(copies >= per.alpha + per.proton + 2 && copies <= 3 * (per.alpha + per.proton + 2));
  assert.equal(ops.filter((o) => o.startsWith('lineTo')).length, 12, 'one lineTo per segment');
  const moves = ops.filter((o) => o.startsWith('moveTo')).length;
  assert.equal(moves, s.buckets, 'each bucket holds one run of a track: its joints are shared');
  assert.ok(!ops.includes('globalCompositeOperation=lighter'), 'drawn over, not added');
  assert.deepEqual([ops[0], ops.at(-1)], ['save(0)', 'restore(0)']);
});

test('above GLOW_MAX visible segments the cores alone draw', () => {
  const rows = [];
  for (let t = 0; t < 64; t++) rows.push(...track(100 + t, KIND.ELECTRON, 20 + 9 * t, 50, 300, END, 30)); // prettier-ignore
  deliver(rows, [], 20_000);
  const { ctx, ops } = recorder();
  drawTracks(ctx, G, false, 20_000);
  assert.ok(trackPassStats().segments > GLOW_MAX, `${trackPassStats().segments}`);
  assert.ok(!ops.some((o) => o === `lineWidth=${1 + HALO_PX}`), 'no glow');
  assert.equal(ops.filter((o) => o === 'stroke(1)').length, trackPassStats().buckets);
});

test('the fade clock holds while paused: a paused frame keeps its tracks', () => {
  deliver(track(5, KIND.ELECTRON, 300, 2, 50), [], 10_000);
  drawTracks(recorder().ctx, G, false, 10_500);
  assert.equal(trackPassStats().segments, 2, 'at 0.5 s');
  SimState.paused = true;
  trackClock(10_600);
  drawTracks(recorder().ctx, G, false, 60_000); // 49 s later, still paused
  assert.equal(trackPassStats().segments, 2, 'held');
  SimState.paused = false;
  trackClock(60_000);
  drawTracks(recorder().ctx, G, false, 61_300);
  assert.equal(trackPassStats().segments, 2, '0.6 + 1.3 = 1.9 s of running time: the last step');
  const { ctx, ops } = recorder();
  drawTracks(ctx, G, false, 61_500);
  assert.deepEqual(ops, [], '2.1 s of running time: past t_max');
});

test('an annihilation flashes; its 511 keV rays draw outside the Cloud_Chamber_View only', () => {
  const ray = (sx) => [600, 300, 0, 600 + 800 * sx, 300, 0, 510998.95, RAY_FLAG.ANNIHILATION | 1];
  deliver(track(6, KIND.POSITRON, 300, 2, 20, END | ANNIHILATION), [ray(1), ray(-1)], 100_000);
  drawTracks(recorder().ctx, G, false, 100_100);
  assert.deepEqual([trackPassStats().flashes, trackPassStats().rays], [1, 2]);
  drawTracks(recorder().ctx, G, true, 100_150);
  const inChamber = trackPassStats();
  assert.deepEqual([inChamber.flashes, inChamber.rays, inChamber.legend], [1, 0, false], 'chamber: no rays'); // prettier-ignore
  drawTracks(recorder().ctx, G, false, 100_350);
  const late = trackPassStats();
  assert.deepEqual([late.flashes, late.rays], [0, 2], 'the flash lasts 0.3 s, the rays 0.4 s');
  assert.equal(pageTracks().nFlash, 1);
});

test('the chamber legend states the energy scale and marks the Range_Scale illustrative', () => {
  assert.deepEqual(
    [sciText(7.25e7), sciText(1e7), sciText(2.5e-3)],
    ['7.25×10⁷', '10⁷', '2.5×10⁻³'],
  );
  setLegendRangeScale(NaN);
  const neutral = 'neutrons: neutral, no track'; // task 15.12 (Req 55.2)
  assert.deepEqual(legendText(), { title: 'track colour: kinetic energy (log)', lo: '1 keV', hi: '10 MeV', note: '', neutral }); // prettier-ignore
  setLegendRangeScale(7.25e7);
  assert.equal(legendText().note, 'ranges ÷ 7.25×10⁷ · illustrative');
  // Drawn: the title, the scale's ends, the note, and last the neutron line after its ring.
  const [texts, arcs] = [/** @type {string[]} */ ([]), /** @type {number[][]} */ ([])];
  const ctx = new Proxy(
    { createLinearGradient: () => ({ addColorStop() {} }), measureText: (/** @type {string} */ s) => ({ width: 5 * s.length }), fillText: (s, x, y) => texts.push(`${s}@${x},${y}`), arc: (...a) => arcs.push(a) }, // prettier-ignore
    { get: (t, k) => (k in t ? t[k] : () => {}), set: () => true },
  );
  drawTrackLegend(/** @type {any} */ (ctx), 1000, 600);
  assert.deepEqual(texts, ['track colour: kinetic energy (log)@984,500', '10 MeV@984,512', 'ranges ÷ 7.25×10⁷ · illustrative@984,525', `${neutral}@984,538`, '1 keV@852,512']); // prettier-ignore
  assert.deepEqual(arcs, [[984 - 5 * neutral.length - 7, 543, 2.5, 0, 2 * Math.PI]], 'the ring');
  setLegendRangeScale(1);
  assert.equal(legendText().note, '', 'the true ranges need no marker');
});

test('the Cloud_Chamber_View needs both the toggle and the layer', () => {
  assert.equal(chamberView(), false);
  SimState.view.cloudChamber = true;
  assert.equal(chamberView(), true);
  SimState.subatomic = false;
  assert.equal(chamberView(), false, 'a stored "on" never blanks a scene without the layer');
});
