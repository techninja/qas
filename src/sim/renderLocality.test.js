/**
 * Locality region (canvas-first-ui task 14.2, Req 22.2): with a locality
 * below 1 only atoms within the region around the Camera focus are drawn;
 * the region follows the Camera pan, and in the 3D view the Focal_Slab
 * depth; with the locality at 1 there is no region, as before.
 * **Validates: Requirements 22.2**
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { buildView } from '#sim/renderView.js';
import { LOCALITY_MIN_PM, localityRegion } from '#sim/renderLocality.js';

const CANVAS = { width: 1000, height: 600 };
const [W, H, D] = [2400, 1600, 2000];
const HALF_DIAG = 0.5 * Math.hypot(W, H, D);
/** Atom 1 at the box centre, atom 2 700 pm to its right, atom 3 800 pm in front of it. */
const ATOMS = [
  { id: 1, symbol: 'O', mass: 16, x: 1200, y: 800, z: 0 },
  { id: 2, symbol: 'N', mass: 14, x: 1900, y: 800, z: 0 },
  { id: 3, symbol: 'C', mass: 12, x: 1200, y: 800, z: 800 },
];
const drawn = (vs) => {
  SimState.view = { locality: 1, ...vs };
  const v = buildView(CANVAS);
  return { ids: v.atoms.map((a) => a.id).sort(), center: v.center, radius: v.radius };
};

beforeEach(() => {
  Object.assign(SimState, { domainW: W, domainH: H, domainDepth: D, pxPerPm: 0.4 });
  SimState.atoms = ATOMS.map((a) => ({ ...a }));
  SimState.bonds = [];
  SimState.selectedAtomId = null;
});

test('localityRegion: none at locality 1; else the anchor moved by the pan, at the slab depth in 3D', () => {
  const anchor = [1200, 800, 30];
  const off = { active: false, depth: 0 };
  const on = { active: true, depth: -450 };
  for (const loc of [1, 2, undefined, NaN])
    assert.deepEqual(localityRegion({ locality: loc, panX: 9 }, anchor, on, HALF_DIAG), {
      ...{ local: false, center: anchor, radius: Infinity },
    });
  const vs = { locality: 0.25, panX: 300, panY: -120 };
  assert.deepEqual(localityRegion(vs, anchor, off, HALF_DIAG), {
    ...{ local: true, center: [1500, 680, 30], radius: 0.25 * HALF_DIAG },
  });
  assert.deepEqual(localityRegion(vs, anchor, on, HALF_DIAG).center, [1500, 680, -450]);
  const tiny = localityRegion({ locality: 0.001, panX: NaN }, anchor, off, HALF_DIAG);
  assert.deepEqual([tiny.center, tiny.radius], [anchor, LOCALITY_MIN_PM]);
});

test('2D: only the atoms around the Camera focus are drawn, and the region follows the pan', () => {
  const R = 0.2 * HALF_DIAG;
  assert.ok(R < 700, 'atoms 2 and 3 are outside a region about atom 1');
  assert.deepEqual(drawn({ mode: 'ortho' }).ids, [1, 2, 3], 'locality 1: the whole box');
  assert.deepEqual(drawn({ mode: 'ortho', locality: 0.2 }), {
    ...{ ids: [1], center: [1200, 800, 0], radius: R },
  });
  const panned = drawn({ mode: 'ortho', locality: 0.2, panX: 700 });
  assert.deepEqual([panned.ids, panned.center], [[2], [1900, 800, 0]]);
});

test('3D: the region follows the Focal_Slab depth', () => {
  const mid = drawn({ mode: 'persp', locality: 0.2, slabDepth: 0, slabThickness: 400 });
  assert.deepEqual(mid.ids, [1]);
  const front = drawn({ mode: 'persp', locality: 0.2, slabDepth: 800, slabThickness: 400 });
  assert.deepEqual([front.ids, front.center], [[3], [1200, 800, 800]]);
  const all = drawn({ mode: 'persp', slabDepth: 800 });
  assert.deepEqual([all.ids, all.radius], [[1, 2, 3], Infinity], 'no region: every atom');
});
