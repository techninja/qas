/**
 * Splat scene geometry about the locality centre (canvas-first-ui Req 22.2,
 * checkpoint 16): with a locality region the clouds are wrapped and culled
 * about `view.center` (renderLocality.js, the Camera focus moved by the pan
 * and, in 3D, at the Focal_Slab depth), as the Canvas_Renderer's
 * `cullAtoms` is, and not about the unpanned view anchor `xf.focus`. On the
 * Canvas_LOD path (task 31.3, `view.only`) only the cloud set's atoms draw,
 * each as it would in the whole scene, since the bond graph stays whole.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ATOM_STRIDE, BOND_STRIDE } from '#sim/simProtocolLayout.js';
import { viewTransform } from '#sim/renderTransform.js';
import { focalSlab } from '#sim/renderSlab.js';
import { localityRegion } from '#sim/renderLocality.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { sceneOf } from '#sim/splat/splatScene.js';
import { LOBE_FLOATS, buildLobeInstances } from '#sim/splat/splatLobes.js';
import { LOBE_ENTRY_FLOATS } from '#sim/splat/splatLobeList.js';
import { buildInstances } from '#sim/splat/splatInstances.js';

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

/** A water at the box centre (O id 1, H ids 2 and 3), bonded. */
function water() {
  const at = [
    ['O', 1000, 600, -0.8],
    ['H', 1096, 600, 0.4],
    ['H', 975, 693, 0.4],
  ];
  const a = new Float64Array(3 * ATOM_STRIDE);
  at.forEach(([s, x, y, q], k) =>
    a.set([k + 1, EL_SYMBOLS.indexOf(String(s)), 1, +q, +x, +y, 0, 0, 0, 0, NaN], k * ATOM_STRIDE),
  );
  const b = new Float64Array(2 * BOND_STRIDE);
  b.set([1, 2, 459, 96, 2.2, 1, 3, 459, 96, 2.2]);
  return { nAtoms: 3, atoms: a, nBonds: 2, bonds: b };
}

test('the Canvas_LOD (task 31.3): only the cloud set draws, over the whole bond graph', () => {
  const v = view({ mode: 'ortho', locality: 1 });
  const sc = sceneOf(water(), { ...v, only: new Set([1, 3]) });
  assert.deepEqual([0, 1, 2].map(sc.drawn), [true, false, true]);
  assert.deepEqual(sc.nb, [[1, 2], [0], [0]], 'the bonds to an undrawn atom stay');
  assert.deepEqual([0, 1, 2].map(sceneOf(water(), v).drawn), [true, true, true], 'no set: all');

  const full = buildLobeInstances(water(), v, { shapes: true });
  const fullO = { count: full.count, data: full.data.slice(), list: full.lobeList.n };
  const o = buildLobeInstances(water(), { ...v, only: new Set([1]) }, { shapes: true });
  const ids = Array.from({ length: o.lobeList.n }, (_, e) => o.lobeList.f[e * LOBE_ENTRY_FLOATS]);
  assert.ok(o.count > 0 && o.count < fullO.count && ids.every((id) => id === 1), 'the O only');
  assert.deepEqual(
    o.data.slice(0, o.count * LOBE_FLOATS),
    fullO.data.slice(0, o.count * LOBE_FLOATS),
    'the O draws its lobes as in the whole scene: hybrids from both its bonds',
  );
  assert.equal(buildLobeInstances(water(), { ...v, only: new Set() }).count, 0);

  const dens = (/** @type {Set<number> | undefined} */ only) =>
    buildInstances(water(), { ...v, only }, { mode: 'density', compact: true, display: true })
      .count;
  const all = dens(undefined);
  assert.equal(dens(new Set([1, 2, 3])), all);
  assert.ok(dens(new Set([1])) > 0 && dens(new Set([1])) < all);
  assert.equal(dens(new Set()), 0, 'no atom, and no bond term with no drawn atom');
});

test('the element follows the composition Z when the Snapshot carries one (subatomic task 1.14)', () => {
  const v = view({ mode: 'ortho' });
  const snap = snapshot([ANCHOR, [1200, 600, 0], [800, 600, 0]]);
  assert.deepEqual(
    [0, 1, 2].map((k) => sceneOf(snap, v).el(k)?.symbol),
    ['O', 'O', 'O'],
    'v1: the index',
  );
  // O kept, O transmuted to F, and an Unsupported_Element (Al) on its Ne host index, which
  // draws by Z since task 11.10.
  const comp = Float64Array.from([8, 8, 8, 0, 2, 9, 9, 8, 1, 0, 13, 14, 13, 0, 1]);
  const els = [0, 1, 2].map((k) => sceneOf({ ...snap, comp }, v).el(k)?.symbol ?? null);
  assert.deepEqual(els, ['O', 'F', 'Al']);
});
