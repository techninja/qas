/**
 * Atom drawing of the Canvas_Renderer over the orbital clouds (canvas-first-ui
 * task 21.5; Req 30.25, 30.26; design §23 "Mode switch and atom drawing"):
 * while the Splat_Renderer draws the clouds (`splatClouds()`), an atom draws
 * no core disc, outline, shadow, fog disc, far-LOD dot or out-of-focus disc,
 * and since task 23.4 the cloud pass draws its symbol (and charge) outlined;
 * with the clouds off it draws its body as before; the selected and the
 * marked atom keep a thin outline (the Selection ring, with a dark casing
 * over a cloud, centred on the Nucleus_Marker), drawn after the atoms and
 * their labels. On the Canvas_LOD path (task 31.3) only the cloud set's atoms
 * draw as clouds and the rest draw their glowing bodies, each atom once, and a
 * bond glows only where neither atom is a cloud. Recorded 2D-context calls, as
 * rendererSelection.test.js.
 * **Validates: Requirements 30.25, 30.26, 41.4**
 */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { buildView, LOD } from '#sim/renderView.js';
import { drawAtom, parallax } from '#sim/rendererAtoms.js';
import { drawAtomPass, lastAtomPass } from '#sim/rendererAtomPass.js';
import { drawCloudOverlay } from '#sim/rendererCloudLabels.js';
import { RING_CASING, RING_COLOUR, drawSelection } from '#sim/rendererSelection.js';
import { drawBonds } from '#sim/rendererBonds.js';
import { bondGeometry } from '#sim/rendererBondWrap.js';
import { setSplatClouds } from '#sim/splat/splatChoice.js';

const CANVAS = { width: 900, height: 520 };
/** A water behind the plane and a free argon, as the snapshot mirror holds them (no `electrons`). */
const ATOMS = [
  { id: 1, symbol: 'O', mass: 16, charge: -1, x: 1000, y: 600, z: -120 },
  { id: 2, symbol: 'H', mass: 1, charge: 0, x: 1080, y: 640, z: -100 },
  { id: 3, symbol: 'H', mass: 1, charge: 0, x: 940, y: 660, z: -140 },
  { id: 4, symbol: 'Ar', mass: 40, charge: 0, x: 400, y: 300, z: 0 },
];

/** A 2D context that records every call and property set. */
function recorder() {
  const ops = [];
  const grad = { addColorStop: (/** @type {any[]} */ ...a) => ops.push(['stop', ...a]) };
  const ctx = new Proxy(/** @type {Record<string | symbol, any>} */ ({}), {
    get: (t, k) =>
      k in t
        ? t[k]
        : (/** @type {any[]} */ ...a) => (
            ops.push([k, ...a]),
            k === 'createRadialGradient' ? grad : undefined
          ),
    set: (t, k, v) => ((t[k] = v), ops.push(['set', k, v]), true),
  });
  return { ctx: /** @type {any} */ (ctx), ops };
}
const calls = (ops, name) => ops.filter((op) => op[0] === name);

/** The pass as `renderer.js` draws it: the view atoms stand in for SimState.atoms. */
function frame(view, draw) {
  const world = SimState.atoms;
  const { ctx, ops } = recorder();
  const g = {
    view,
    full: view.full,
    w: CANVAS.width,
    h: CANVAS.height,
    dw: view.box[0],
    dh: view.box[1],
    sxd: (pm) => pm * view.scale + view.offX,
    syd: (pm) => pm * view.scale + view.offY,
    k: 1,
  };
  SimState.atoms = view.atoms;
  try {
    draw(ctx, g);
  } finally {
    SimState.atoms = world;
  }
  return ops;
}

beforeEach(() => {
  Object.assign(SimState, { domainW: 2000, domainH: 1200, domainDepth: 600, pxPerPm: 0.41 });
  SimState.view = { mode: 'ortho', locality: 1 };
  SimState.atoms = ATOMS.map((a) => ({ ...a }));
  SimState.bonds = [
    { a: 1, b: 2 },
    { a: 1, b: 3 },
  ];
  SimState.selectedMoleculeIds = new Set();
  SimState.selectedAtomId = null;
});
afterEach(() => setSplatClouds(false));

test('clouds off: the atom draws its core disc, outline, symbol, mass and charge', () => {
  setSplatClouds(false);
  const { ctx, ops } = recorder();
  assert.equal(drawAtom(ctx, ATOMS[0], 300, 200, -120), 'body');
  assert.ok(calls(ops, 'arc').length >= 2, 'the shadow halo and the core disc');
  assert.ok(calls(ops, 'fill').length >= 2 && calls(ops, 'stroke').length === 1);
  assert.deepEqual(
    calls(ops, 'fillText').map((op) => op[1]),
    ['O', '16', '-1'],
  );
  assert.equal(calls(ops, 'strokeText').length, 0);
});

test('clouds on: no circle or outline; the cloud pass outlines the symbol and charge, no mass', () => {
  setSplatClouds(true);
  const { ctx, ops } = recorder();
  assert.equal(drawAtom(ctx, ATOMS[0], 300, 200, -120), 'symbol');
  assert.equal(ops.length, 0, 'the atom draws nothing: its marker and label are the cloud pass’s');
  for (const zoom of [1, 7]) {
    SimState.view = { mode: 'ortho', locality: 1, zoom };
    const view = buildView(CANVAS);
    const text = frame(view, (c, g) => drawCloudOverlay(c, { ...g, ppm: view.scale, k: Math.max(0.5, zoom) })); // prettier-ignore
    const fills = calls(text, 'fillText').map((op) => op[1]);
    const want = zoom === 1 ? ['-1', 'Ar', 'H', 'H', 'O'] : ['-1', 'H', 'H', 'O']; // Ar off the canvas at 7
    assert.deepEqual(fills.sort(), want, `zoom ${zoom}: no mass`);
    assert.deepEqual(calls(text, 'strokeText').map((op) => op[1]).sort(), fills, 'outlined over the cloud'); // prettier-ignore
    const [sym] = calls(text, 'fillText').filter((op) => op[1] === 'O');
    const [charge] = calls(text, 'fillText').filter((op) => op[1] === '-1');
    const gap = Math.hypot(charge[2] - sym[2], charge[3] - sym[3]);
    assert.ok(gap < 20, `the charge stays beside the symbol at zoom ${zoom}: ${gap.toFixed(1)} px`);
  }
  const defocused = { ...ATOMS[3], _blur: 0.6, _dim: 0.5 };
  const off = recorder();
  assert.equal(
    drawAtom(off.ctx, defocused, 100, 100),
    'none',
    'the cloud is drawn out of focus instead',
  );
  assert.equal(calls(off.ops, 'arc').length, 0);
  setSplatClouds(false);
  assert.equal(drawAtom(recorder().ctx, defocused, 100, 100), 'defocused');
});

test('the atom pass: bodies, fog and far dots without clouds; text only with them', () => {
  const view = buildView(CANVAS);
  setSplatClouds(false);
  const off = frame(view, drawAtomPass);
  const a = lastAtomPass();
  assert.deepEqual([a.clouds, a.body, a.symbol], [false, view.atoms.length, 0]);
  assert.ok(a.fog > 0, 'the water behind the plane is fogged');
  assert.ok(calls(off, 'arc').length >= view.atoms.length);

  setSplatClouds(true);
  const on = frame(view, drawAtomPass);
  const b = lastAtomPass();
  assert.deepEqual(
    [b.clouds, b.body, b.symbol, b.fog, b.point],
    [true, 0, view.atoms.length, 0, 0],
  );
  assert.deepEqual([calls(on, 'arc').length, calls(on, 'fill').length], [0, 0]);
  const far = view.atoms.map((v) => ({ ...v, _lod: LOD.FAR }));
  frame({ ...view, atoms: far }, drawAtomPass);
  assert.deepEqual([lastAtomPass().point, lastAtomPass().none], [0, far.length], 'no far-LOD dots');
});

test('the selected and the marked atom keep a thin, cased ring over the clouds, drawn after the atoms', () => {
  const view = buildView(CANVAS);
  for (const [sel, kind] of [
    [{ atomId: 2, mol: new Set() }, 'atom'],
    [{ atomId: 1, mol: new Set([1, 2, 3]) }, 'marked'],
  ]) {
    SimState.selectedAtomId = sel.atomId;
    SimState.selectedMoleculeIds = sel.mol;
    setSplatClouds(true);
    let drawn = null;
    const ops = frame(view, (ctx, g) => {
      drawAtomPass(ctx, g);
      drawCloudOverlay(ctx, { ...g, ppm: view.scale });
      drawn = drawSelection(ctx, g);
    });
    assert.equal(drawn.rings[0]?.kind, kind);
    const ring = drawn.rings[0];
    const at = (op) => op[0] === 'arc' && op[1] === ring.x && op[2] === ring.y && op[3] === ring.r;
    const rings = ops.map((op, i) => [op, i]).filter(([op]) => at(op));
    assert.equal(rings.length, 2, 'the casing, then the ring');
    const widthAt = (i) =>
      ops.slice(0, i).findLast((op) => op[0] === 'set' && op[1] === 'lineWidth')[2];
    const styleAt = (i) =>
      ops.slice(0, i).findLast((op) => op[0] === 'set' && op[1] === 'strokeStyle')[2];
    const [[, casing], [, line]] = rings;
    assert.deepEqual([styleAt(casing), styleAt(line)], [RING_CASING, RING_COLOUR]);
    assert.ok(widthAt(line) <= 2, `the ring is thin: ${widthAt(line)} px`);
    assert.ok(widthAt(casing) > widthAt(line) && widthAt(casing) <= 4);
    const lastText = ops.findLastIndex((op) => op[0] === 'fillText');
    assert.ok(lastText >= 0 && casing > lastText, 'the ring is drawn over every atom');

    const v = view.byId.get(sel.atomId);
    assert.deepEqual([ring.x, ring.y], [v._sx, v._sy], 'centred on the Nucleus_Marker');

    setSplatClouds(false);
    let plain = null;
    const off = frame(view, (ctx, g) => (plain = drawSelection(ctx, g)));
    assert.equal(off.filter((op) => op[0] === 'set' && op[2] === RING_CASING).length, 0);
    const [px, py] = parallax(v.z ?? 0);
    assert.deepEqual(
      plain.rings,
      [{ ...ring, x: v._sx + px, y: v._sy + py }],
      'the same ring on the drawn disc, parallax and all, with the clouds off',
    );
  }
});

test('the Canvas_LOD (task 31.3): the cloud set draws as clouds, the rest as glow, none twice', () => {
  const view = buildView(CANVAS);
  setSplatClouds(true, new Set([1, 2])); // the O and one H of the water
  let overlay = null;
  const ops = frame(view, (ctx, g) => {
    drawAtomPass(ctx, g);
    overlay = drawCloudOverlay(ctx, { ...g, ppm: view.scale });
  });
  const a = lastAtomPass();
  assert.deepEqual([a.clouds, a.symbol, a.body], [true, 2, 2], 'two clouds, two glowing bodies');
  assert.equal(a.symbol + a.body + a.defocused + a.point + a.none, view.atoms.length, 'each once');
  assert.equal(a.fog, 1, 'the fog disc of the glowing H behind the plane only');
  for (const id of [3, 4]) {
    const v = view.byId.get(id);
    const [px, py] = parallax(v.z ?? 0);
    const near = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) < 1e-6;
    const disc = (op) => op[0] === 'arc' && near(op[1], v._sx + px) && near(op[2], v._sy + py);
    assert.ok(ops.some(disc), `atom ${id} draws its core disc`);
  }
  const ids = overlay.boxes.filter((b) => b.kind === 'atom').map((b) => b.id);
  assert.deepEqual(
    [overlay.markers, [...new Set(ids)].sort()],
    [2, [1, 2]],
    'markers, labels: clouds',
  );
  const texts = calls(ops, 'fillText').map((op) => op[1]);
  assert.equal(texts.filter((t) => t === 'O').length, 1, 'the O labelled once, by the cloud pass');
  assert.equal(texts.filter((t) => t === 'Ar').length, 1, 'the Ar labelled once, by its body');
});

test('the Canvas_LOD bond glow: only where neither atom is a cloud', () => {
  const view = buildView(CANVAS);
  const worldById = new Map(SimState.atoms.map((a) => [a.id, a]));
  const bondGlows = (/** @type {Set<number> | null} */ set, on = true) => {
    setSplatClouds(on, set);
    const ops = frame(view, (ctx, g) => {
      const gg = { ...g, worldById, ppm: view.scale, offX: view.offX, offY: view.offY };
      drawBonds(ctx, gg, bondGeometry(gg));
    });
    return calls(ops, 'createRadialGradient').filter((op) => op[6] === 54).length;
  };
  assert.equal(bondGlows(null, false), 2, 'the plain glow: both O–H bonds');
  assert.equal(bondGlows(null), 0, 'every atom a cloud: none');
  assert.equal(bondGlows(new Set([2])), 1, 'the O–H with no cloud end');
  assert.equal(bondGlows(new Set([1])), 0, 'the O is a cloud: its bonds are in the clouds');
  assert.equal(bondGlows(new Set([4])), 2);
});
