/**
 * Edit_Undo (canvas-first-ui task 30.2; Req 37.9; design §30) over the real
 * atomManager channels (`createAtomPm`, `removeAtom`) and a simClient whose
 * port records every Command: the undo of the last add removes the added id;
 * the undo of the last erase re-adds each atom through addAtom with its
 * element, isotope mass, charge, position, and velocity (fresh ids, no bond
 * Command: the kernel rebonds from BO(r)); a molecule's second-tap erase
 * joins its first atom's, so one Undo restores the whole molecule; one level
 * (a new edit replaces the record, an undo consumes it); a scene change or a
 * vanished added atom leaves nothing to undo.
 * **Validates: Requirements 37.9**
 */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { createAtomPm, getAtomById, removeAtom } from '#sim/atomManager.js';
import { createEditUndo, restorable } from '#sim/sceneEditUndo.js';

/** @type {any[]} */
let posted = [];
let scene = 1;
let changes = 0;
const sent = (type) => posted.filter((m) => m.type === type);
const undo = () =>
  createEditUndo({
    add: (a) => createAtomPm(a.symbol, a, a.vx, a.vy, a.mass, a.charge, a.vz),
    remove: removeAtom,
    exists: (id) => getAtomById(id) !== null,
    scene: () => scene,
    onChange: () => changes++,
  });
/** A water in the scene: O (id 11), H (12) with a heavy isotope, H⁺ (13). */
const WATER = [
  {
    id: 11,
    symbol: 'O',
    mass: 15.999,
    charge: 0,
    x: 500,
    y: 400,
    z: 60,
    vx: 0.1,
    vy: -0.2,
    vz: 0.05,
  },
  { id: 12, symbol: 'H', mass: 2.014, charge: 0, x: 596, y: 400, z: 60, vx: -0.3, vy: 0, vz: 0 },
  { id: 13, symbol: 'H', mass: 1.008, charge: 1, x: 476, y: 493, z: 70, vx: 0, vy: 0.4, vz: -0.1 },
];

beforeEach(() => {
  posted = [];
  const port = { post: ({ seq, ...m }) => posted.push(structuredClone(m)), on: () => {} };
  bridge.client = createSimClient(port, { shared: false });
  Object.assign(SimState, { atoms: WATER.map((a) => ({ ...a })), bonds: [], nextId: 100 });
  Object.assign(SimState, { selectedAtomId: null, bathTemp: 298 });
  [scene, changes] = [1, 0];
});
afterEach(() => {
  bridge.client = null;
  bridge.pendingAdd.clear();
  bridge.pendingRemove.clear();
});

test('the undo of the last add removes the added id, once', () => {
  const u = undo();
  assert.deepEqual([u.canUndo(), u.pending(), u.undo()], [false, null, null], 'nothing yet');
  const atom = createAtomPm('C', { x: 10, y: 20, z: 0 });
  u.noteAdd(atom.id);
  assert.deepEqual([u.canUndo(), u.pending()], [true, 'add']);
  posted = [];
  assert.deepEqual(u.undo(), { kind: 'add', ids: [atom.id] });
  assert.deepEqual(sent('removeAtom'), [{ type: 'removeAtom', id: atom.id }]);
  assert.equal(getAtomById(atom.id), null, 'gone from the scene');
  assert.deepEqual([u.canUndo(), u.undo(), posted.length], [false, null, 1], 'no redo');
  assert.equal(changes, 2, 'the record changed twice: the add and the undo');
});

test('the undo of the last erase re-adds each atom with its element, mass, charge, position, velocity', () => {
  const u = undo();
  const copies = WATER.map((a) => ({ ...getAtomById(a.id) }));
  u.noteErase(copies.slice(0, 1)); // the first tap: the O
  u.noteErase(copies.slice(1), true); // the second tap: the rest joins it
  for (const a of WATER) removeAtom(a.id);
  posted = [];
  const r = u.undo();
  assert.equal(r?.kind, 'erase');
  const adds = sent('addAtom');
  assert.equal(adds.length, 3, 'one addAtom per atom: the whole molecule');
  assert.deepEqual(posted.length, 3, 'no bond Command: the kernel rebonds from BO(r)');
  for (const [i, a] of WATER.entries()) {
    const { id, el, x, y, z, vx, vy, vz, mass, charge } = adds[i];
    assert.deepEqual(
      [el, x, y, z, vx, vy, vz, mass, charge],
      [EL_SYMBOLS.indexOf(a.symbol), a.x, a.y, a.z, a.vx, a.vy, a.vz, a.mass, a.charge],
      a.symbol,
    );
    assert.ok(id >= 100 && !WATER.some((w) => w.id === id), `a fresh id ${id}`);
  }
  assert.deepEqual(
    r?.ids,
    adds.map((m) => m.id),
  );
  assert.deepEqual(
    r?.ids.map((id) => getAtomById(id)?.symbol),
    ['O', 'H', 'H'],
  );
  assert.equal(u.canUndo(), false, 'one level');
});

test('one level: a new edit replaces the record; a rest with no erase to join stands alone', () => {
  const u = undo();
  u.noteErase([restorable(WATER[0])]);
  const atom = createAtomPm('N', { x: 0, y: 0 });
  u.noteAdd(atom.id);
  assert.equal(u.pending(), 'add', 'the add replaced the erase');
  u.noteErase([WATER[1]], true);
  assert.equal(u.pending(), 'erase');
  posted = [];
  u.undo();
  assert.deepEqual(
    sent('addAtom').map((m) => m.el),
    [EL_SYMBOLS.indexOf('H')],
    'only the rest: the add was no erase to join',
  );
  u.noteErase([]);
  assert.equal(u.canUndo(), false, 'an empty erase records nothing');
});

test('a scene change or a vanished added atom leaves nothing to undo', () => {
  const u = undo();
  u.noteErase([WATER[2]]);
  scene = 2; // a load, reset, or clear: a new Snapshot epoch
  assert.deepEqual([u.canUndo(), u.pending()], [false, null]);
  posted = [];
  assert.deepEqual([u.undo(), posted], [null, []], 'nothing re-added into another scene');
  const atom = createAtomPm('H', { x: 1, y: 1 });
  u.noteAdd(atom.id);
  removeAtom(atom.id); // gone some other way (Clear, a scene load)
  assert.equal(u.canUndo(), false);
  u.noteAdd(atom.id);
  u.clear();
  assert.equal(u.canUndo(), false, 'clear forgets the record');
});

test('restorable keeps what a re-add needs; a missing z or velocity is 0', () => {
  assert.deepEqual(restorable({ id: 5, symbol: 'Na', mass: 22.99, x: 1, y: 2, _sx: 9 }), {
    ...{ symbol: 'Na', x: 1, y: 2, z: 0, vx: 0, vy: 0, vz: 0, mass: 22.99, charge: 0 },
  });
});
