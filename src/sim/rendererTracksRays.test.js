/**
 * The Photon_Ray pass on a recording context (subatomic-expansion task 3.29;
 * Req 35.2–35.5, 18.1, 18.2): each ray drawn at once in its palette colour
 * and line style (visible solid, UV dashed, γ double); coincident rays share
 * one path that draws brighter and whiter; one ray's opacity never rises with
 * age and it is gone at t_max = 0.4 s; the ray toggle off keeps and draws
 * none; the squiggle follows the wavelength on a log scale and the legend
 * then says "not to scale"; the legend holds 3 s after the newest ray. The
 * real-canvas check is the browser test `ray-layer.test.js`.
 * **Validates: Requirements 35.2, 35.3, 35.4, 35.5, 18.1, 18.2**
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { drawTracks, ingestTracks, trackPassStats } from './rendererTracks.js';
import { LEVEL_ONE, LOOKS, RAY_MAX_S, rayColour, rayLevel, squigglePeriod } from './rayStyle.js';
import { photonBin, photonCss, spectralRgb, rgbCss, binEnergy } from './particlePalette.js';
import { rayLegendText } from './rendererTracksRayLegend.js';

/** A 2D view of a 2000 × 1200 box at 0.5 px/pm on a 1000 × 600 canvas. */
const VIEW = {
  box: [2000, 1200, 0],
  focus: [1000, 600, 0],
  xf: { cx: 500, cy: 300, ppm: 0.5, zoom: 1, persp: false, camDist: 1, focus: [1000, 600, 0], panX: 0, panY: 0 }, // prettier-ignore
};
const G = { view: VIEW, w: 1000, h: 600 };
/** @type {string[]} */
let ops = [];
globalThis.Path2D ??= /** @type {any} */ (
  class {
    moveTo = (...a) => ops.push(`moveTo(${a.length})`);
    lineTo = (...a) => ops.push(`lineTo(${a.length})`);
  }
);
/** A recording 2D context; `pass()` is what the track pass drew (its save … restore). */
function recorder() {
  ops = [];
  const gradient = () => ({ addColorStop: () => {} });
  const ctx = new Proxy(
    { createRadialGradient: gradient, createLinearGradient: gradient },
    {
      get: (t, k) => (k in t ? t[k] : (...a) => ops.push(`${String(k)}(${a.length})`)),
      set: (_t, k, v) => (ops.push(`${String(k)}=${Array.isArray(v) ? v.join() : v}`), true),
    },
  );
  const pass = () => ops.slice(ops.indexOf('save(0)'), ops.indexOf('restore(0)') + 1);
  return { ctx: /** @type {any} */ (ctx), pass };
}
let epoch = 100;
/** Deliver `rays` ([x0, y0, x1, y1, eV] in box pm, z 0) as a fresh epoch at `ms`. */
function deliver(rays, ms, fresh = true) {
  if (fresh) epoch++;
  const R = Float64Array.from(rays.flatMap(([x0, y0, x1, y1, e]) => [x0, y0, 0, x1, y1, 0, e, 1]));
  ingestTracks({ epoch, trackVerts: null, nTrackVerts: 0, photonRays: R, nPhotonRays: rays.length }, ms); // prettier-ignore
}
const count = (/** @type {string[]} */ list, /** @type {string} */ op) => list.filter((o) => o === op).length; // prettier-ignore
/** Each stroke's opacity, width and colour, in order; `casing` false leaves out the dark casings. */
function strokes(/** @type {string[]} */ list, casing = false) {
  const [out, now] = [[], { alpha: 1, width: 1, style: '' }];
  for (const o of list) {
    const [k, v] = o.split('=');
    if (k === 'globalAlpha') now.alpha = Number(v);
    if (k === 'lineWidth') now.width = Number(v);
    if (k === 'strokeStyle') now.style = v;
    if (o === 'stroke(1)' && (casing || now.style !== CASING)) out.push({ ...now });
  }
  return out;
}
const CASING = 'rgb(2 6 23)';

beforeEach(() => {
  [SimState.subatomic, SimState.paused, SimState.view] = [true, false, { mode: 'ortho', locality: 1 }]; // prettier-ignore
});

test('each ray at once in its palette colour and band style: visible solid, UV dashed, γ double', () => {
  deliver([[200, 300, 1800, 300, 2.1], [200, 600, 1800, 600, 20], [200, 900, 1800, 900, 661657]], 0); // prettier-ignore
  const { ctx, pass } = recorder();
  drawTracks(ctx, G, false, 0);
  const p = pass();
  assert.deepEqual([trackPassStats().rays, trackPassStats().rayPaths, trackPassStats().rayStrokes], [3, 3, 6]); // prettier-ignore
  assert.deepEqual([count(p, 'stroke(1)'), count(p, 'moveTo(2)'), count(p, 'lineTo(2)')], [6, 4, 4], 'γ: two lines'); // prettier-ignore
  const vis = rgbCss(spectralRgb(750 - 10 * (photonBin(2.1) - 3 + 0.5)));
  const lit = strokes(p);
  assert.deepEqual(lit.map((s) => s.style), [vis, rayColour(photonBin(20), LEVEL_ONE), rayColour(photonBin(661657), LEVEL_ONE)]); // prettier-ignore
  assert.ok(lit.every((s) => s.width === 1 && Math.abs(s.alpha - LOOKS[LEVEL_ONE].alpha) < 1e-12));
  const cased = strokes(p, true).filter((s) => s.style === CASING);
  assert.deepEqual(
    cased.map((s) => s.width),
    [3, 3, 3],
    'each over a 3 px dark casing',
  );
  assert.equal(rayColour(photonBin(661657), LEVEL_ONE), photonCss(binEnergy(photonBin(661657))));
  assert.equal(count(p, 'setLineDash(1)'), 4, 'solid, dashed (UV), solid, then reset');
  assert.ok(!p.includes('globalCompositeOperation=lighter'), 'no additive blend');
});

test('coincident rays share one path that draws brighter and whiter than one ray', () => {
  const ray = [200, 300, 1800, 300, 661657];
  deliver([ray, ray, ray, ray], 1000);
  const { ctx, pass } = recorder();
  drawTracks(ctx, G, false, 1000);
  const s = trackPassStats();
  assert.deepEqual([s.rays, s.rayPaths, s.rayStrokes], [4, 1, 2]);
  const k = rayLevel(4);
  assert.equal(k, LEVEL_ONE + 4, 'four photons: two octaves up');
  assert.ok(LOOKS[k].alpha > LOOKS[LEVEL_ONE].alpha && LOOKS[k].white > 0);
  assert.deepEqual(strokes(pass()), [{ alpha: LOOKS[k].alpha, width: 1, style: rayColour(photonBin(661657), k) }]); // prettier-ignore
});

test('one ray’s opacity never rises with its age, and it is gone at t_max = 0.4 s', () => {
  deliver([[200, 300, 1800, 300, 510998.95]], 2000);
  let last = Infinity;
  for (const ms of [2000, 2050, 2100, 2200, 2300, 2399]) {
    const { ctx, pass } = recorder();
    drawTracks(ctx, G, false, ms);
    const a = strokes(pass())[0].alpha;
    assert.ok(a > 0 && a <= last, `${ms - 2000} ms: ${a}`);
    last = a;
  }
  drawTracks(recorder().ctx, G, false, 2001 + 1000 * RAY_MAX_S);
  assert.deepEqual(
    [trackPassStats().rays, trackPassStats().legend],
    [0, true],
    'gone; its key held',
  );
  const { ctx, pass } = recorder();
  drawTracks(ctx, G, false, 5100);
  assert.deepEqual([pass().length, ops.length], [0, 0], '3.1 s after it: nothing at all');
});

test('the ray toggle off keeps and draws no ray, and no key', () => {
  SimState.view.photonRays = false;
  deliver([[200, 300, 1800, 300, 661657]], 6000);
  const { ctx } = recorder();
  drawTracks(ctx, G, false, 6000);
  assert.deepEqual(ops, [], 'nothing kept, nothing drawn');
  SimState.view.photonRays = true;
  deliver([[200, 300, 1800, 300, 661657]], 6100, false);
  drawTracks(recorder().ctx, G, false, 6100);
  assert.equal(trackPassStats().rays, 1);
  SimState.view.photonRays = false;
  drawTracks(recorder().ctx, G, false, 6150);
  assert.deepEqual([trackPassStats().rays, trackPassStats().legend], [0, false], 'kept, not drawn');
});

test('the squiggle follows λ on a log scale and the key says it is not to scale', () => {
  assert.deepEqual([squigglePeriod(1e7), squigglePeriod(1), squigglePeriod(1e9), squigglePeriod(0.1)], [4, 24, 4, 24]); // prettier-ignore
  assert.ok(Math.abs(squigglePeriod(510998.95) - 7.7) < 0.05, `${squigglePeriod(510998.95)}`);
  assert.ok(squigglePeriod(2.1) > squigglePeriod(20) && squigglePeriod(20) > squigglePeriod(1e4));
  SimState.view.raySquiggle = true;
  deliver([[200, 300, 1800, 300, 510998.95]], 7000);
  const { ctx, pass } = recorder();
  drawTracks(ctx, G, false, 7000);
  const lines = count(pass(), 'lineTo(2)');
  assert.equal(lines, Math.ceil((6 * 800) / squigglePeriod(510998.95)), '6 points a period over 800 px'); // prettier-ignore
  assert.equal(count(pass(), 'moveTo(2)'), 1, 'one wave instead of the double line');
  assert.ok(ops.includes('fillText(3)') && trackPassStats().legend, 'the key is drawn');
  assert.deepEqual([rayLegendText(true).wave, rayLegendText(false).wave], ['wave: not to scale', '']); // prettier-ignore
  assert.equal(rayLegendText(false).note, 'IR, UV, X, γ: stand-in colours');
});

test('the Cloud_Chamber_View draws no ray and no key', () => {
  deliver([[200, 300, 1800, 300, 661657]], 8000);
  drawTracks(recorder().ctx, G, true, 8000);
  assert.deepEqual([trackPassStats().rays, trackPassStats().legend], [0, false]);
});
