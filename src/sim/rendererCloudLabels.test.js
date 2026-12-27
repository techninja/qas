/**
 * Positions, labels and orientation over the clouds (canvas-first-ui task
 * 23.4, Req 31.15–31.19; design §24), through the full canvas renderer
 * (`renderSimulation`) on recorded 2D-context calls: a Nucleus_Marker at
 * every nucleus, under the labels, with the Selection ring on top; in a
 * dense scene no two element labels overlap, none covers a molecule-name
 * pill, and each is within the leader limit; the selected O of a water at
 * close zoom gets its per-lobe labels (2 σ O–H, 2 lone pairs) and axis hints,
 * which the "Orbital Labels" toggle, a far zoom and Density_Mode turn off;
 * the Orientation_Gizmo draws in the 3D view only, clouds or not.
 * **Validates: Requirements 31.15, 31.16, 31.17, 31.18, 31.19**
 */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { ATOM_STRIDE, BOND_STRIDE } from '#sim/simProtocolLayout.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';

/** @type {any[][]} */
const ops = [];
/** A 2D context that records every call and property write. */
const ctx = new Proxy(/** @type {Record<string | symbol, any>} */ ({}), {
  get(t, k) {
    if (k === 'measureText') return (/** @type {string} */ s) => ({ width: 6 * String(s).length });
    if (k === 'createRadialGradient' || k === 'createLinearGradient')
      return () => ({ addColorStop: () => {} });
    if (k === 'getLineDash') return () => [];
    return k in t ? t[k] : (/** @type {any[]} */ ...a) => ops.push([k, ...a]);
  },
  set: (t, k, v) => ((t[k] = v), ops.push(['=', k, v]), true),
});
const canvas = { id: 'simCanvas', width: 900, height: 600, getContext: () => ctx };
/** @type {any} */ (globalThis).document = {
  getElementById: (/** @type {string} */ id) => (id === 'simCanvas' ? canvas : null),
  querySelectorAll: () => [],
  querySelector: () => null,
};
const SimState = (await import('#store/SimState.js')).default;
const { renderSimulation } = await import('#sim/renderer.js');
const { lastView } = await import('#sim/renderView.js');
const { lastCloudOverlay } = await import('#sim/rendererCloudLabels.js');
const { lastGizmo } = await import('#sim/rendererGizmo.js');
const { moleculePills } = await import('#sim/rendererLabels.js');
const { overlaps } = await import('#sim/rendererLabelLayout.js');
const { LAYOUT } = await import('#sim/rendererLabelLayout.js');
const { MARKER_OUTER } = await import('#sim/rendererMarkers.js');
const { RING_COLOUR } = await import('#sim/rendererSelection.js');
const { setSplatClouds } = await import('#sim/splat/splatChoice.js');
const { buildLobeInstances } = await import('#sim/splat/splatLobes.js');
const { publishLobes } = await import('#sim/splat/splatLobeList.js');

const half = (104.5 / 2) * (Math.PI / 180);
/** Waters face on at (x, y) pm, ids from `id`: O, then two H below it. */
const water = (/** @type {number} */ id, /** @type {number} */ x, /** @type {number} */ y) => [
  { id, symbol: 'O', mass: 16, charge: -0.66, x, y, z: 0 },
  { id: id + 1, symbol: 'H', mass: 1, charge: 0.33, x: x + 96 * Math.sin(half), y: y + 96 * Math.cos(half), z: 0 }, // prettier-ignore
  { id: id + 2, symbol: 'H', mass: 1, charge: 0.33, x: x - 96 * Math.sin(half), y: y + 96 * Math.cos(half), z: 0 }, // prettier-ignore
];
/** Set the scene: atoms and their O–H bonds. @param {any[]} atoms */
function setScene(atoms) {
  SimState.atoms = atoms;
  SimState.bonds = atoms
    .filter((a) => a.symbol === 'H')
    .map((h) => ({ a: atoms.find((o) => o.symbol === 'O' && Math.hypot(o.x - h.x, o.y - h.y) < 100).id, b: h.id, eqDist: 96 })); // prettier-ignore
}
/** The Snapshot of SimState's atoms and bonds, for the lobe pass. */
function snapshotOf() {
  const A = new Float64Array(SimState.atoms.length * ATOM_STRIDE);
  SimState.atoms.forEach(
    (a, k) =>
    A.set([a.id, EL_SYMBOLS.indexOf(a.symbol), 1, a.charge, a.x, a.y, a.z, 0, 0, 0, NaN], k * ATOM_STRIDE), // prettier-ignore
  );
  const B = new Float64Array(SimState.bonds.length * BOND_STRIDE);
  SimState.bonds.forEach((b, i) => B.set([b.a, b.b, 459, 96, 2.2], i * BOND_STRIDE));
  return { nAtoms: SimState.atoms.length, atoms: A, nBonds: SimState.bonds.length, bonds: B };
}
/** One frame: the renderer, then (as the page does) the clouds' lobe pass for the next frame. */
function frame() {
  ops.length = 0;
  renderSimulation();
  publishLobes(buildLobeInstances(snapshotOf(), /** @type {any} */ (lastView()), { shapes: false }).lobeList); // prettier-ignore
  return ops.slice();
}

beforeEach(() => {
  Object.assign(SimState, { domainW: 2000, domainH: 1200, domainDepth: 0, pxPerPm: 0.45 });
  Object.assign(SimState, { showMolLabels: false, showLobeLabels: true, paused: true });
  SimState.view = { mode: 'ortho', locality: 1, cloudMode: 'orbitals' };
  SimState.selectedMoleculeIds = new Set();
  SimState.selectedAtomId = null;
  setSplatClouds(true);
});
afterEach(() => {
  setSplatClouds(false);
  publishLobes(null);
});

test('a marker at every nucleus, under the labels; the Selection ring on top', () => {
  setScene(water(1, 1000, 560));
  SimState.selectedAtomId = 1;
  frame();
  const log = frame();
  const v = lastView();
  const casings = log.filter((o) => o[0] === 'arc' && o[3] === MARKER_OUTER);
  assert.equal(casings.length, 3);
  for (const a of v.atoms)
    assert.ok(casings.some((o) => Math.abs(o[1] - a._sx) < 1e-9 && Math.abs(o[2] - a._sy) < 1e-9));
  const firstMarker = log.findIndex((o) => o[0] === 'arc' && o[3] === MARKER_OUTER);
  const symbols = ['O', 'H', '-0.66', '+0.33']; // the element labels (the bond pass's Δχ text comes earlier)
  const texts = log.map((o, i) => [o, i]).filter(([o]) => o[0] === 'fillText' && symbols.includes(o[1])); // prettier-ignore
  assert.ok(texts.length >= 3 && texts[0][1] > firstMarker, 'the labels over the markers');
  const ring = log.findIndex((o) => o[0] === '=' && o[1] === 'strokeStyle' && o[2] === RING_COLOUR);
  assert.ok(ring > texts[texts.length - 1][1], 'the Selection ring over every label');
  const sel = log.filter((o) => o[0] === 'arc' && o[3] > 10);
  const o = v.byId.get(1);
  assert.ok(
    sel.every((a) => a[1] === o._sx && a[2] === o._sy),
    'the ring circles the marker',
  );
  assert.deepEqual(['O', 'H', 'H'].sort(), lastCloudOverlay().boxes.filter((b) => b.kind === 'atom').map((b) => b.text).sort()); // prettier-ignore
});

test('a dense scene: element labels never overlap, avoid the molecule names, stay within the leader limit', () => {
  const atoms = [];
  for (let i = 0; i < 9; i++) for (let j = 0; j < 6; j++) atoms.push(...water(1 + 3 * (6 * i + j), 230 + 175 * i, 140 + 170 * j)); // prettier-ignore
  setScene(atoms);
  SimState.showMolLabels = true;
  frame();
  frame();
  const v = lastView();
  const sxd = (/** @type {number} */ pm) => pm * v.scale + v.offX;
  const syd = (/** @type {number} */ pm) => pm * v.scale + v.offY;
  const world = SimState.atoms;
  SimState.atoms = v.atoms;
  const pills = moleculePills(/** @type {any} */ (ctx), canvas.height, sxd, syd);
  SimState.atoms = world;
  assert.ok(pills.length > 3, `molecule names drawn: ${pills.length}`);
  const { boxes, dropped, markers } = lastCloudOverlay();
  assert.equal(markers, atoms.length, 'a marker on every nucleus');
  assert.ok(boxes.length + dropped === atoms.length && boxes.length > 0.6 * atoms.length, `${boxes.length} labels, ${dropped} left out`); // prettier-ignore
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++)
      assert.ok(!overlaps(boxes[i], boxes[j]), `${boxes[i].text} ${boxes[i].id} over ${boxes[j].text} ${boxes[j].id}`); // prettier-ignore
    for (const p of pills)
      assert.ok(!overlaps(boxes[i], { x: p.x, y: p.y + 4.5, w: p.w, h: 27 }), `label ${boxes[i].id} under "${p.text}"`); // prettier-ignore
    assert.ok(boxes[i].lead <= LAYOUT.maxLeader, `lead ${boxes[i].lead}`);
  }
  assert.ok(
    boxes.some((b) => b.lead > LAYOUT.leaderMin),
    'some labels moved off and got a leader',
  );
});

test('the selected O at close zoom: per-lobe labels and axis hints; off with the toggle, a far zoom or Density_Mode', () => {
  setScene(water(1, 1000, 560));
  SimState.selectedAtomId = 1;
  SimState.view = { mode: 'ortho', locality: 1, zoom: 2.4, cloudMode: 'orbitals' }; // 1.08 px/pm
  frame();
  frame();
  const ov = lastCloudOverlay();
  const lobes = ov.boxes.filter((b) => b.kind !== 'atom' && b.kind !== 'dipole');
  assert.equal(ov.dipoleLabels, 2, 'the bonds’ Δχ labels join the layout over the clouds');
  for (const [i, a] of ov.boxes.entries())
    for (const b of ov.boxes.slice(i + 1))
      assert.ok(!overlaps(a, b), `"${a.text}" over "${b.text}"`);
  // Face on, the two lone pairs project onto one spot: one label for both.
  assert.deepEqual(lobes.map((b) => b.text).sort(), ['lone pair ×2', 'σ O–H', 'σ O–H']);
  assert.ok(lobes.every((b) => b.id === 1 && b.lead <= LAYOUT.maxLeader));
  assert.equal(ov.hints, 4, 'an axis through the O along each of its four lobes');
  SimState.showLobeLabels = false;
  frame();
  assert.deepEqual([lastCloudOverlay().lobeLabels, lastCloudOverlay().hints], [0, 4], 'the toggle hides the labels, not the hints'); // prettier-ignore
  SimState.showLobeLabels = true;
  SimState.view = { mode: 'ortho', locality: 1, zoom: 1, cloudMode: 'orbitals' }; // 0.45 px/pm
  frame();
  frame();
  assert.deepEqual(
    [lastCloudOverlay().lobeLabels, lastCloudOverlay().hints],
    [0, 4],
    'far: no labels',
  );
  SimState.view = { mode: 'ortho', locality: 1, zoom: 2.4, cloudMode: 'density' };
  frame();
  assert.deepEqual([lastCloudOverlay().lobeLabels, lastCloudOverlay().hints], [0, 0], 'Density_Mode'); // prettier-ignore
});

test('a bare nucleus: its marker and charge; an illustrative cloud: the ≈ (subatomic task 11.10)', () => {
  const comp = (/** @type {number} */ z, /** @type {number} */ ne) => ({ z, n: z === 1 ? 0 : 30, ne, net: z - ne, flags: 0 }); // prettier-ignore
  const at = (/** @type {number} */ id, /** @type {string} */ symbol, /** @type {number} */ x, /** @type {any} */ c) => ({ id, symbol, mass: 1, charge: 0, x, y: 560, z: 0, comp: c }); // prettier-ignore
  SimState.subatomic = true;
  try {
    // A bare proton, Fe⁺ (a d-block ion) and neutral Fe.
    SimState.atoms = [at(1, 'H', 600, comp(1, 0)), at(2, 'Fe', 1000, comp(26, 25)), at(3, 'Fe', 1400, comp(26, 26))]; // prettier-ignore
    SimState.bonds = [];
    frame();
    const log = frame();
    const ov = lastCloudOverlay();
    assert.equal(ov.markers, 3, 'a marker at every nucleus, the bare one too');
    const boxes = ov.boxes.filter((b) => b.kind === 'atom').sort((a, b) => a.id - b.id);
    assert.deepEqual(boxes.map((b) => [b.id, b.text, b.mark ?? '']), [[1, 'H', ''], [2, 'Fe', '≈'], [3, 'Fe', '']]); // prettier-ignore
    const texts = log.filter((o) => o[0] === 'fillText').map((o) => o[1]);
    assert.equal(texts.filter((t) => t === '+1').length, 2, 'the bare proton and Fe⁺ show +1');
    const mark = log.findIndex((o) => o[0] === 'fillText' && o[1] === '≈');
    const amber = log.findLastIndex((o, i) => i < mark && o[0] === '=' && o[1] === 'fillStyle');
    assert.ok(mark > 0 && log[amber][2] === '#fbbf24', 'one amber ≈');
    assert.equal(texts.filter((t) => t === '≈').length, 1);
  } finally {
    SimState.subatomic = false;
  }
});

test('the gizmo axes: x right, y down, z toward the viewer; a Camera rotation turns them', async () => {
  const { gizmoAxes } = await import('#sim/rendererGizmo.js');
  const id = Object.fromEntries(gizmoAxes().map((a) => [a.axis, [a.dx, a.dy, a.dz]]));
  assert.deepEqual(id, { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] });
  assert.equal(gizmoAxes()[2].axis, 'z', 'drawn last: it points at the viewer');
  // 90° about the screen y axis: world x goes into the screen, world z to the right.
  const turned = gizmoAxes([0, 0, 1, 0, 1, 0, -1, 0, 0]);
  assert.deepEqual(turned.map((a) => [a.axis, a.dx, a.dy, a.dz]), [['x', 0, 0, -1], ['y', 0, 1, 0], ['z', 1, 0, 0]]); // prettier-ignore
});

test('the Orientation_Gizmo draws in the 3D view only, with the clouds on or off', () => {
  setScene(water(1, 1000, 560));
  for (const clouds of [true, false]) {
    setSplatClouds(clouds);
    SimState.view = { mode: 'ortho', locality: 1, cloudMode: 'orbitals' };
    const flat = frame();
    assert.equal(lastGizmo(), null, `2D, clouds ${clouds}`);
    assert.ok(!flat.some((o) => o[0] === 'fillText' && ['x', 'y', 'z'].includes(o[1])));
    SimState.view = { mode: 'persp', locality: 1, cloudMode: 'orbitals' };
    const deep = frame();
    const g = lastGizmo();
    assert.ok(g && g.cx < 100 && g.cy > canvas.height - 150, `3D, clouds ${clouds}: lower left`);
    const axes = deep.filter((o) => o[0] === 'fillText' && ['x', 'y', 'z'].includes(o[1]));
    assert.deepEqual(axes.map((o) => o[1]).sort(), ['x', 'y', 'z']);
  }
});
