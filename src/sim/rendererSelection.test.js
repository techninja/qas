/**
 * Selection pass (canvas-first-ui task 19.11; design §16): the rings sit on
 * the drawn view atoms through the view's transform (`view.xf`, Camera zoom
 * and pan, 2D and 3D) with `drawAtom`'s parallax; a single atom gets a dashed
 * ring and a molecule's marked atom a solid one inside its hull circle; the
 * radii stay finite for Sim_Worker snapshot atoms, which carry no
 * `electrons` (the regression: a NaN radius drew nothing); the frame's
 * record says what was drawn.
 * **Validates: Requirements 5.7, 5.8**
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { buildView } from '#sim/renderView.js';
import { worldToScreen } from '#sim/renderTransform.js';
import { parallax } from '#sim/rendererAtoms.js';
import { hullRadius } from '#sim/rendererOverlay.js';
import {
  MARK_INSET_PX,
  RING_COLOUR,
  drawSelection,
  lastDrawnSelection,
  selectionRings,
} from '#sim/rendererSelection.js';

const CANVAS = { width: 900, height: 520 };
/** A water and a free argon as the snapshot mirror holds them: no `electrons`. */
const ATOMS = [
  { id: 1, symbol: 'O', mass: 15.999, charge: -0.66, x: 1000, y: 600, z: 120 },
  { id: 2, symbol: 'H', mass: 1.008, charge: 0.33, x: 1080, y: 640, z: 100 },
  { id: 3, symbol: 'H', mass: 1.008, charge: 0.33, x: 940, y: 660, z: 140 },
  { id: 4, symbol: 'Ar', mass: 39.95, charge: 0, x: 400, y: 300, z: -150 },
];
const WATER = new Set([1, 2, 3]);
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} ≉ ${b}`);

/** A 2D context that records every call and property set. */
function recorder() {
  const ops = [];
  const ctx = new Proxy(/** @type {Record<string | symbol, any>} */ ({}), {
    get: (t, k) => (k in t ? t[k] : (...a) => ops.push([k, ...a])),
    set: (t, k, v) => ((t[k] = v), ops.push(['set', k, v]), true),
  });
  return { ctx: /** @type {any} */ (ctx), ops };
}

/** Draw the pass as `renderer.js` does: the view atoms stand in for SimState.atoms. */
function draw(view, k) {
  const world = SimState.atoms;
  const { ctx, ops } = recorder();
  const g = {
    view,
    sxd: (pm) => pm * view.scale + view.offX,
    syd: (pm) => pm * view.scale + view.offY,
    dw: view.box[0],
    dh: view.box[1],
    k,
  };
  SimState.atoms = view.atoms;
  try {
    return { drawn: drawSelection(ctx, g), ops };
  } finally {
    SimState.atoms = world;
  }
}

/** Where atom `id` is drawn: its world point through `view.xf`, plus the parallax. */
function drawnAt(view, id) {
  const v = view.byId.get(id);
  const [sx, sy] = worldToScreen(view.xf, v._wx, v._wy, v._wz);
  const [px, py] = parallax(v.z);
  return { x: sx + px, y: sy + py };
}

beforeEach(() => {
  Object.assign(SimState, { domainW: 2000, domainH: 1200, domainDepth: 600, pxPerPm: 0.41 });
  SimState.atoms = ATOMS.map((a) => ({ ...a }));
  SimState.bonds = [
    { a: 1, b: 2 },
    { a: 1, b: 3 },
  ];
});

test('selectionRings: none, a culled atom, or an unmarked molecule draw no ring', () => {
  const view = buildView(CANVAS);
  assert.deepEqual(selectionRings({ moleculeIds: new Set(), atomId: null }, view.byId), []);
  assert.deepEqual(selectionRings(null, view.byId), []);
  assert.deepEqual(selectionRings({ moleculeIds: WATER, atomId: null }, view.byId), []);
  assert.deepEqual(selectionRings({ moleculeIds: new Set(), atomId: 99 }, view.byId), []);
});

for (const mode of ['ortho', 'persp']) {
  test(`drawSelection (${mode}, zoom and pan): hull and marked atom, then the single atom`, () => {
    SimState.view = { mode, locality: 1, zoom: 1.5, panX: 40, panY: -30 };
    const view = buildView(CANVAS);
    const k = 1.5;
    SimState.selectedMoleculeIds = new Set(WATER);
    SimState.selectedAtomId = 1;
    const mol = draw(view, k);
    assert.deepEqual(mol.drawn, lastDrawnSelection());
    assert.deepEqual(
      [mol.drawn.kind, mol.drawn.moleculeIds, mol.drawn.atomId],
      ['molecule', [1, 2, 3], 1],
    );
    assert.deepEqual(
      mol.drawn.hull.map((c) => c.id),
      [1, 2, 3],
    );
    for (const c of mol.drawn.hull) {
      const v = view.byId.get(c.id);
      close(c.x, v._sx, `hull ${c.id} x`);
      close(c.y, v._sy, `hull ${c.id} y`);
    }
    const [marked] = mol.drawn.rings;
    assert.deepEqual([mol.drawn.rings.length, marked.kind, marked.id], [1, 'marked', 1]);
    const o = drawnAt(view, 1);
    close(marked.x, o.x, 'marked x');
    close(marked.y, o.y, 'marked y');
    close(marked.r, hullRadius('O', k) - MARK_INSET_PX * k, 'marked r');
    const arcs = mol.ops.filter((op) => op[0] === 'arc');
    assert.ok(
      arcs.length > 3 && arcs.every((a) => a.slice(1, 4).every(Number.isFinite)),
      'finite arcs',
    );
    assert.ok(
      mol.ops.some((op) => op[0] === 'set' && op[2] === RING_COLOUR),
      'ring colour',
    );

    SimState.selectedMoleculeIds = new Set();
    SimState.selectedAtomId = 2;
    const one = draw(view, k);
    assert.deepEqual([one.drawn.kind, one.drawn.hull], ['atom', []]);
    const [ring] = one.drawn.rings;
    const h = drawnAt(view, 2);
    assert.deepEqual([one.drawn.rings.length, ring.kind, ring.id], [1, 'atom', 2]);
    close(ring.x, h.x, 'ring x');
    close(ring.y, h.y, 'ring y');
    close(ring.r, hullRadius('H', k), 'ring r');
    const dashes = one.ops.filter((op) => op[0] === 'setLineDash').map((op) => op[1]);
    assert.deepEqual(dashes, [[4, 4]], 'the single-atom ring is dashed');
    const ringArc = one.ops.find((op) => op[0] === 'arc');
    assert.deepEqual(ringArc.slice(1, 4), [ring.x, ring.y, ring.r]);

    SimState.selectedAtomId = null;
    const none = draw(view, k);
    assert.deepEqual([none.drawn.kind, none.drawn.hull, none.drawn.rings], ['none', [], []]);
    assert.equal(none.ops.filter((op) => op[0] === 'arc').length, 0);
  });
}
