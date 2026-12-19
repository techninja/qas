/**
 * Radiation_Particle sprites (subatomic-expansion task 3.13; Req 18.3–18.5):
 * the mirror copies a Snapshot's particle block (none with the layer off or
 * from a version-1 Snapshot) and its frame, and a clear starts a generation;
 * `spritePoints` projects each kind's particles through the drawn view,
 * wrapped about its centre, skips photons and the off-canvas ones; each
 * drawn kind has its own shape as well as colour, the neutron bright since
 * task 15.12 (Req 55.1), with a fading trail of its recent path drawn under
 * the sprites (`neutronTrail.test.js` has its rules); and nothing is drawn
 * while the layer is off.
 * **Validates: Requirements 18.3, 18.4, 18.5, 55.1**
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { PARTICLE_KINDS, PARTICLE_STRIDE } from './simProtocolLayout.js';
import { clearParticles, mirrorParticles, mirroredParticles } from './particleMirror.js';
import { SPRITES, TRAIL_LOOK, drawParticles, neutronTrailStats } from './rendererParticles.js';
import { spritePoints } from './rendererParticles.js';
import { NEUTRON_INK, TRAIL_AGE, TRAIL_BANDS } from './neutronTrail.js';

const kind = (/** @type {string} */ k) => PARTICLE_KINDS.indexOf(k);
/** A Snapshot at `frame` with particle records `[id, kind name, x, y, z]`. */
function snap(rows, subatomic = true, frame = undefined) {
  const P = new Float64Array(rows.length * PARTICLE_STRIDE);
  rows.forEach(([id, k, x, y, z], i) => P.set([id, kind(k), x, y, z, 1], i * PARTICLE_STRIDE));
  return /** @type {any} */ ({ subatomic, particles: P, nParticles: rows.length, frame });
}
/** A 2D view of a 2000 × 1200 box at 0.5 px/pm, centred, with the transform the trail projects by. */
const VIEW = {
  box: [2000, 1200, 0],
  focus: [1000, 600, 0],
  project: (/** @type {number} */ x, /** @type {number} */ y) => [x / 2, y / 2, 1],
  xf: { cx: 500, cy: 300, ppm: 0.5, zoom: 1, persp: false, camDist: 1, focus: [1000, 600, 0], panX: 0, panY: 0 }, // prettier-ignore
};
/** Node has no Path2D: a stand-in that records its segments. */
const paths = /** @type {any[]} */ ([]);
globalThis.Path2D ??= /** @type {any} */ (
  class {
    ops = /** @type {number[][]} */ ([]);
    constructor() {
      paths.push(this);
    }
    moveTo = (x, y) => this.ops.push([x, y]);
    lineTo = (x, y) => this.ops[this.ops.length - 1].push(x, y);
  }
);

beforeEach(() => {
  clearParticles();
  SimState.subatomic = true;
});

test('the mirror copies the block, and holds none with the layer off or from a v1 Snapshot', () => {
  mirrorParticles(snap([[4, 'alpha', 10, 20, 0]], true, 12));
  const { buf, n, frame, gen } = mirroredParticles();
  assert.deepEqual([n, ...buf.subarray(0, PARTICLE_STRIDE)], [1, 4, kind('alpha'), 10, 20, 0, 1]);
  assert.equal(frame, 12, "the Snapshot's frame (task 15.12)");
  clearParticles();
  assert.deepEqual([mirroredParticles().frame, mirroredParticles().gen], [NaN, gen + 1], 'a clear: a new generation'); // prettier-ignore
  mirrorParticles(snap([[4, 'alpha', 10, 20, 0]], false));
  assert.equal(mirroredParticles().n, 0, 'layer off');
  mirrorParticles(/** @type {any} */ ({ subatomic: true, particles: null, nParticles: 0 }));
  assert.equal(mirroredParticles().n, 0, 'version 1');
});

test('spritePoints projects each kind, wraps about the view centre, skips photons and off-canvas', () => {
  const rows = [
    [1, 'electron', 400, 200, 0],
    [2, 'positron', 800, 200, 0],
    [3, 'alpha', 1200, 600, 0],
    [4, 'proton', 1600, 1000, 0],
    [5, 'neutron', 100, 100, 0],
    [6, 'photon', 900, 600, 0],
    [7, 'electron', 1990, 600, 0],
  ];
  mirrorParticles(snap(rows));
  const pts = spritePoints(VIEW, 1000, 600);
  assert.deepEqual(
    Object.fromEntries(pts),
    {
      electron: [200, 100, 1, 995, 300, 1],
      positron: [400, 100, 1],
      alpha: [600, 300, 1],
      proton: [800, 500, 1],
      neutron: [50, 50, 1],
    },
    'no photon sprite (task 3.29)',
  );
  const small = spritePoints(VIEW, 500, 300);
  assert.deepEqual(
    small.get('electron'),
    [200, 100, 1],
    'the edge electron is off a smaller canvas',
  );
  // A locality view centred near x = 100 wraps an x = 1995 particle to x = −5.
  const local = { ...VIEW, center: [100, 600, 0], project: (x, y) => [x, y, 1] };
  mirrorParticles(snap([[7, 'electron', 1995, 600, 0]]));
  assert.deepEqual(spritePoints(local, 2000, 2000).get('electron'), [-5, 600, 1]);
});

test('each kind differs in shape as well as colour; the neutron is bright, not faint (task 15.12)', () => {
  const shapes = Object.values(SPRITES).map((s) => s.shape);
  assert.equal(new Set(shapes).size, shapes.length);
  assert.equal(new Set(Object.values(SPRITES).map((s) => s.color)).size, shapes.length);
  assert.ok(SPRITES.alpha.r > SPRITES.electron.r);
  assert.deepEqual([SPRITES.neutron.alpha, SPRITES.neutron.r, SPRITES.neutron.color], [1, 3, NEUTRON_INK]); // prettier-ignore
  assert.deepEqual(Object.keys(SPRITES).sort(), [
    'alpha',
    'electron',
    'neutron',
    'positron',
    'proton',
  ]);
});

test('drawParticles draws one path per kind, and nothing while the layer is off', () => {
  /** @type {string[]} */
  const ops = [];
  const ctx = new Proxy(
    {},
    {
      get: (_t, k) => (k in Object.prototype ? undefined : (...a) => ops.push(String(k))),
      set: () => true,
    },
  );
  mirrorParticles(
    snap([
      [1, 'electron', 400, 200, 0],
      [2, 'electron', 500, 200, 0],
      [3, 'alpha', 1, 1, 0],
    ]),
  );
  drawParticles(/** @type {any} */ (ctx), { view: VIEW, w: 1000, h: 600 });
  assert.equal(ops.filter((o) => o === 'beginPath').length, 3, 'electrons, the α, its rim');
  assert.equal(ops.filter((o) => o === 'arc').length, 4);
  ops.length = 0;
  SimState.subatomic = false;
  drawParticles(/** @type {any} */ (ctx), { view: VIEW, w: 1000, h: 600 });
  assert.deepEqual(ops, [], 'layer off (Req 18.5)');
});

test('a neutron draws a fading trail under its ring, one Path2D a band; held when paused, gone after it vanishes', () => {
  /** @type {string[]} */
  const ops = [];
  const ctx = /** @type {any} */ (
    new Proxy(
      {},
      {
        get: (_t, k) => (k in Object.prototype ? undefined : (...a) => ops.push(`${String(k)}(${a.length})`)), // prettier-ignore
        set: () => true,
      },
    )
  );
  const G = { view: VIEW, w: 1000, h: 600 };
  const draw = () => ((paths.length = 0), (ops.length = 0), drawParticles(ctx, G));
  // A thermal neutron, 3.3 pm a frame along +x at y = 600, on 10 mirrored frames.
  for (let f = 1; f <= 10; f++) {
    mirrorParticles(snap([[8, 'neutron', 1000 + 3.3 * f, 600, 0]], true, f));
    draw();
  }
  const round = (/** @type {number[]} */ s) => s.map((v) => Math.round(v * 100) / 100);
  assert.deepEqual([neutronTrailStats().ids, neutronTrailStats().segments, paths.length], [1, 9, TRAIL_BANDS]); // prettier-ignore
  assert.deepEqual(round(paths[0].ops[0]), [516.5, 300, 514.85, 300], 'from the neutron back along its path'); // prettier-ignore
  assert.equal(paths.flatMap((p) => p.ops).length, 9);
  const strokes = ops.flatMap((o, i) => (o === 'stroke(1)' ? [i] : []));
  assert.equal(strokes.length, TRAIL_BANDS, 'each band one stroke');
  assert.ok(strokes.at(-1) < ops.indexOf('arc(5)'), 'the trail under the ring');
  assert.deepEqual(ops.slice(-4), ['fill(0)', 'stroke(0)', 'stroke(0)', 'restore(0)'], 'the dark core and halo, then the ring'); // prettier-ignore
  assert.ok(TRAIL_LOOK.alpha.every((a, b) => b === 0 || a < TRAIL_LOOK.alpha[b - 1]), 'fainter with age'); // prettier-ignore
  draw();
  assert.equal(neutronTrailStats().segments, 9, 'the same frame again (a pause): held');
  // Gone (captured, escaped or decayed): no sprite, and the trail ages out.
  const left = [];
  for (let f = 11; f <= 10 + TRAIL_AGE; f++) {
    mirrorParticles(snap([], true, f));
    draw();
    left.push(neutronTrailStats().segments);
  }
  assert.equal(ops.includes('arc(5)'), false, 'no ring once it is gone');
  // left[k] is frame 11 + k: frame 56 keeps the segment from frame 9, 58 frees the slot.
  assert.deepEqual([left[0], left[45], left.at(-1)], [9, 1, 0], 'fading out, then none');
  assert.equal(neutronTrailStats().ids, 0, 'its slot freed');
  draw();
  assert.deepEqual(ops, [], 'nothing left to draw');
  mirrorParticles(snap([[8, 'neutron', 1000, 600, 0]], true, 1));
  draw();
  mirrorParticles(snap([[8, 'neutron', 1003.3, 600, 0]], true, 2));
  draw();
  assert.equal(neutronTrailStats().segments, 1);
  clearParticles(); // a new epoch: a load, reset or clear
  mirrorParticles(snap([[8, 'neutron', 1500, 600, 0]], true, 3));
  draw();
  assert.deepEqual([neutronTrailStats().ids, neutronTrailStats().segments], [1, 0], 'a clear drops the trail'); // prettier-ignore
});
