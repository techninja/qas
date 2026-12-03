/**
 * Splat scene geometry about the locality centre (canvas-first-ui Req 22.2,
 * checkpoint 16): with a locality region the clouds are wrapped and culled
 * about `view.center` (renderLocality.js, the Camera focus moved by the pan
 * and, in 3D, at the Focal_Slab depth), as the Canvas_Renderer's
 * `cullAtoms` is, and not about the unpanned view anchor `xf.focus`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ATOM_STRIDE } from '#sim/simProtocolLayout.js';
import { viewTransform } from '#sim/renderTransform.js';
import { focalSlab } from '#sim/renderSlab.js';
import { localityRegion } from '#sim/renderLocality.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { sceneOf } from '#sim/splat/splatScene.js';

const BOX = [2000, 1200, 600];
const CANVAS = { width: 1000, height: 600 };
const ANCHOR = [1000, 600, 0];
const HALF_DIAG = 0.5 * Math.hypot(...BOX);

/** Snapshot of O atoms at [x, y, z] (ids 1…n), no bonds. @param {number[][]} at */
function snapshot(at) {
  const a = new Float64Array(at.length * ATOM_STRIDE);
  at.forEach(([x, y, z], k) =>
    a.set([k + 1, EL_SYMBOLS.indexOf('O'), 1, 0, x, y, z, 0, 0, 0, NaN], k * ATOM_STRIDE),
  );
  return { nAtoms: at.length, atoms: a, nBonds: 0, bonds: new Float64Array(0) };
}
/** The view fields `buildView` hands the Splat_Renderer, for view settings `vs`. */
function view(vs) {
  const persp = vs.mode === 'persp';
  const xf = viewTransform(CANVAS, { ppm: 0.5, box: BOX, focus: ANCHOR, persp }, vs);
  const slab = focalSlab(vs, BOX[2]);
  return { xf, slab, ...localityRegion(vs, ANCHOR, slab, HALF_DIAG) };
}
const placed = (/** @type {any} */ sc, /** @type {number} */ k) => sc.place(sc.pos(k), 0) !== null;

test('a panned locality region keeps the clouds at the Camera focus, not at the anchor', () => {
  const v = view({ mode: 'ortho', locality: 0.1, panX: 600, panY: 0 });
  assert.deepEqual(v.center, [1600, 600, 0]);
  const sc = sceneOf(snapshot([[1600, 600, 0], ANCHOR]), v);
  assert.ok(placed(sc, 0), 'the atom at the panned centre is drawn');
  assert.ok(!placed(sc, 1), 'the atom at the anchor, 600 pm from the centre, is culled');
});

test('atoms wrap to their minimum image about the locality centre', () => {
  const v = view({ mode: 'ortho', locality: 0.1, panX: 950, panY: 0 });
  const sc = sceneOf(snapshot([[30, 600, 0]]), v);
  assert.equal(sc.pos(0)[0], 2030, 'the image across the +x face, 80 pm from x = 1950');
  assert.ok(placed(sc, 0));
});

test('in 3D the region follows the Focal_Slab depth', () => {
  const vs = { mode: 'persp', locality: 0.1, slabDepth: -250, slabThickness: 100 };
  const v = view(vs);
  assert.equal(v.center[2], -250);
  const sc = sceneOf(snapshot([[1000, 600, -250], ANCHOR]), v);
  assert.ok(placed(sc, 0), 'on the focal plane');
  assert.ok(!placed(sc, 1), 'at the anchor depth, 250 pm in front of it');
});

test('with no region (locality 1) the centre is the anchor and nothing is culled by radius', () => {
  const v = view({ mode: 'ortho', locality: 1 });
  assert.equal(v.radius, Infinity);
  const sc = sceneOf(snapshot([ANCHOR, [1400, 800, 0]]), v);
  assert.ok(placed(sc, 0) && placed(sc, 1));
  const bare = sceneOf(snapshot([ANCHOR]), { xf: v.xf, radius: 100 });
  assert.ok(placed(bare, 0), 'a view without `center` falls back to xf.focus');
});
