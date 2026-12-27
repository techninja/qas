/**
 * The lamp rays on a recording context (subatomic-expansion task 15.13; Req
 * 56.3, 56.4; design Component 29), through the Track_Renderer's own entry
 * points (`ingestTracks`, `drawTracks`): a delivery's photolysis hits draw
 * with the Subatomic_Layer off, one ray from the lamp's window to each
 * pair's midpoint and a bar from atom i to atom j, in the Particle_Palette
 * colour of the photon (UV dashed, visible solid) over a dark casing, with
 * the ray key; the fade never rises and is gone at 1.2 s, the key held to
 * 3 s, then nothing at all; the ray toggle off keeps none; the
 * Cloud_Chamber_View draws none; a load mirrored since drops them. The
 * real-canvas check is the browser test `lamp-ray-layer.test.js`.
 * **Validates: Requirements 56.3, 56.4**
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { bridge } from './wasmBridgeState.js';
import { drawTracks, ingestTracks, trackPassStats } from './rendererTracks.js';
import { LAMP_LINE, lampLive, lampPassStats, pageLampRays } from './rendererTracksLamp.js';
import { LAMP_MAX_S } from './photolysisRays.js';
import { LEVEL_ONE, LOOKS, rayColour } from './rayStyle.js';
import { photonBin } from './particlePalette.js';
import { rayLegendText } from './rendererTracksRayLegend.js';

/** A 2D view of a 2000 × 1200 box at 0.5 px/pm on a 1000 × 600 canvas. */
const xf = { cx: 500, cy: 300, ppm: 0.5, zoom: 1, persp: false, camDist: 1, focus: [1000, 600, 0], panX: 0, panY: 0 }; // prettier-ignore
const project = (/** @type {number} */ x, /** @type {number} */ y) => [500 + (x - 1000) / 2, 300 + (y - 600) / 2, 1]; // prettier-ignore
const G = { view: { box: [2000, 1200, 0], focus: [1000, 600, 0], center: [1000, 600, 0], xf, project }, w: 1000, h: 600 }; // prettier-ignore
/** @type {string[]} */
let ops = [];
/** Node has no Path2D: a stand-in that records its points with the context's ops. */
globalThis.Path2D ??= /** @type {any} */ (
  class {
    moveTo = (x, y) => ops.push(`moveTo ${x},${y}`);
    lineTo = (x, y) => ops.push(`lineTo ${x},${y}`);
  }
);
/** A recording 2D context: method calls (and fillText's text) and property sets, in order. */
function recorder() {
  ops = [];
  const ctx = new Proxy(
    { createLinearGradient: () => ({ addColorStop() {} }), fillText: (s) => ops.push(`fillText ${s}`) }, // prettier-ignore
    {
      get: (t, k) => (k in t ? t[k] : (...a) => ops.push(`${String(k)}(${a.join()})`)),
      set: (_t, k, v) => (ops.push(`${String(k)}=${Array.isArray(v) ? v.join() : v}`), true),
    },
  );
  return /** @type {any} */ (ctx);
}
/** Each stroke's opacity, width, colour and dash, in order. */
function strokes() {
  const [out, now] = [[], { alpha: 1, width: 1, style: '', dash: '' }];
  for (const o of ops) {
    const [k, v] = o.split('=');
    if (k === 'globalAlpha') now.alpha = Number(v);
    if (k === 'lineWidth') now.width = Number(v);
    if (k === 'strokeStyle') now.style = v;
    if (o.startsWith('setLineDash(')) now.dash = o.slice(12, -1);
    if (o.startsWith('stroke([object')) out.push({ ...now }); // a Path2D's (the key strokes its own)
  }
  return out;
}
const CASING = 'rgb(2 6 23)';
let epoch = 300;
/** Deliver `hits` ([i, j, e_kj, source, frame]) alone, as a layer-off firing frame posts them. */
function deliver(hits, ms, fresh = true) {
  if (fresh) epoch++;
  const none = { trackVerts: null, nTrackVerts: 0, photonRays: null, nPhotonRays: 0 };
  ingestTracks({ epoch, ...none, photolysis: Float64Array.from(hits.flat()), nPhotolysis: hits.length }, ms); // prettier-ignore
}

beforeEach(() => {
  [SimState.subatomic, SimState.paused, SimState.view] = [false, false, { mode: 'ortho', locality: 1 }]; // prettier-ignore
  [SimState.domainW, SimState.domainH, SimState.domainDepth] = [2000, 1200, 0];
  SimState.atoms = [
    { id: 11, x: 400, y: 300, z: 0 },
    { id: 12, x: 520, y: 300, z: 0 },
    { id: 13, x: 1400, y: 1000, z: 0 },
    { id: 14, x: 1400, y: 1100, z: 0 },
  ];
});

test('layer off: a ray from the lamp to each split molecule and a bar across it, UV dashed, with the key', () => {
  deliver(
    [
      [11, 12, 984, 1, 10],
      [13, 14, 984, 1, 10],
    ],
    0,
  );
  const ctx = recorder();
  drawTracks(ctx, G, false, 0);
  const lamp = project(0, 600).slice(0, 2).join();
  const round = (/** @type {string} */ o) => o.replace(/-?\d+\.\d+/g, (n) => String(Math.round(Number(n) * 1e6) / 1e6)); // prettier-ignore
  assert.deepEqual(ops.filter((o) => /^(moveTo|lineTo) /.test(o)).map(round), [
    `moveTo ${lamp}`, 'lineTo 230,150', 'moveTo 200,150', 'lineTo 260,150', // the lamp to (460, 300) pm; the bar 11 → 12
    `moveTo ${lamp}`, 'lineTo 700,525', 'moveTo 700,500', 'lineTo 700,550',
  ]); // prettier-ignore
  const colour = rayColour(photonBin(984 / 96.48533212), LEVEL_ONE);
  const alpha = LOOKS[LEVEL_ONE].alpha;
  assert.deepEqual(strokes(), [
    { alpha: alpha * LAMP_LINE.casingAlpha, width: LAMP_LINE.casing, style: CASING, dash: '6,4' },
    { alpha, width: LAMP_LINE.width, style: colour, dash: '6,4' },
  ], 'one bucket: a dark casing, then the UV line, dashed'); // prettier-ignore
  assert.deepEqual(lampPassStats(), { rays: 2, strokes: 2, unplaced: 0, at: 0 });
  assert.ok(ops.includes(`fillText ${rayLegendText(false).title}`), 'the ray key');
  const calls = ops.filter((o) => !/^(moveTo|lineTo) /.test(o));
  assert.deepEqual([calls[0], calls.at(-1)], ['save()', 'restore()']);
});

test('a visible photon draws solid in its spectral colour', () => {
  deliver([[11, 12, 250, 2, 4]], 10_000); // h2_f2's flash: 478.5 nm
  drawTracks(recorder(), G, false, 10_000);
  const line = strokes()[1];
  assert.deepEqual([line.style, line.dash], [rayColour(photonBin(250 / 96.48533212), LEVEL_ONE), '']); // prettier-ignore
});

test('the fade never rises and is gone at 1.2 s; the key holds to 3 s, then nothing at all', () => {
  deliver([[11, 12, 600, 2, 21]], 20_000);
  let last = Infinity;
  for (const ms of [20_000, 20_150, 20_300, 20_600, 20_900, 21_190]) {
    drawTracks(recorder(), G, false, ms);
    const a = strokes()[1].alpha;
    assert.ok(a > 0 && a <= last, `${ms - 20_000} ms: ${a}`);
    last = a;
  }
  drawTracks(recorder(), G, false, 20_010 + 1000 * LAMP_MAX_S);
  assert.deepEqual([lampPassStats().rays, strokes().length], [0, 0], 'gone');
  assert.ok(ops.includes(`fillText ${rayLegendText(false).title}`), 'its key held');
  drawTracks(recorder(), G, false, 23_100);
  assert.deepEqual([ops, lampLive()], [[], false], '3.1 s after it: nothing, and the pass let go');
  drawTracks(recorder(), G, false, 23_200);
  assert.deepEqual(ops, [], 'the first test returns');
});

test('the ray toggle off keeps none; the chamber draws none; a load mirrored since drops them', () => {
  SimState.view.photonRays = false;
  const kept = pageLampRays().n;
  deliver([[11, 12, 984, 1, 10]], 30_000);
  drawTracks(recorder(), G, false, 30_000);
  assert.deepEqual([ops, pageLampRays().n], [[], kept], 'none kept, none drawn');
  SimState.view.photonRays = true;
  SimState.subatomic = true; // the chamber is in effect only with the layer on
  deliver([[11, 12, 984, 1, 10]], 30_100);
  drawTracks(recorder(), G, true, 30_100);
  assert.deepEqual([strokes().length, trackPassStats().legend], [0, false], 'no ray, no key in the chamber'); // prettier-ignore
  drawTracks(recorder(), G, false, 30_150);
  assert.deepEqual([lampPassStats().rays, trackPassStats().legend], [1, true], 'the normal view, layer on'); // prettier-ignore
  bridge.lastEpoch = epoch + 1; // a Reset mirrored before its first delivery
  drawTracks(recorder(), G, false, 30_200);
  assert.deepEqual([lampPassStats().rays, lampLive(), pageLampRays().n], [0, false, 0]);
  bridge.lastEpoch = -1;
});
