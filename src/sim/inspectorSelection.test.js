/**
 * Node tests for the Inspector's Selection view (canvas-first-ui Req 5.4):
 * the molecule and the marked atom are shown together, a single atom keeps
 * its molecule as context, and the empty Selection shows the hint.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_HINT,
  atomScope,
  inspectorView,
  moleculeModel,
  summaryText,
  viewKey,
} from './inspectorSelection.js';

/** Water (1 O, 2 H) and a lone F, as the snapshot mirror holds them. */
const ATOMS = new Map(
  [
    { id: 1, symbol: 'O', mass: 16, charge: 0 },
    { id: 2, symbol: 'H', mass: 1, charge: 0 },
    { id: 3, symbol: 'H', mass: 1, charge: 0 },
    { id: 4, symbol: 'F', mass: 19, charge: 0 },
  ].map((a) => [a.id, a]),
);
const byId = (id) => ATOMS.get(id);
const moleculeOf = (id) => (id === 4 ? [4] : [1, 2, 3]);
const WATER = { macroName: 'Water', formula: 'H₂O', description: 'd', wikiUrl: 'w' };
const sel = (ids, atomId) => ({ moleculeIds: new Set(ids), atomId });

test('the empty Selection shows the hint and no atom', () => {
  for (const s of [null, undefined, sel([], null)]) {
    const v = inspectorView(s, byId, moleculeOf);
    assert.equal(v.kind, 'none');
    assert.equal(v.atom, null);
    assert.equal(summaryText(v), EMPTY_HINT);
    assert.equal(viewKey(v), 'none');
  }
});

test('a selected molecule shows the molecule and its marked atom together', () => {
  const s = sel([1, 2, 3], 2);
  const v = inspectorView(s, byId, moleculeOf);
  assert.equal(v.kind, 'molecule');
  assert.equal(v.atom, ATOMS.get(2));
  assert.deepEqual(v.moleculeIds, [1, 2, 3]);
  assert.deepEqual(moleculeModel(v, WATER), {
    scope: 'Selected molecule',
    name: 'Water',
    formula: '(H₂O)',
    count: '3 atoms',
    desc: 'd',
    wiki: 'w',
  });
  assert.equal(atomScope(v), 'Marked atom');
  assert.equal(summaryText(v, WATER), 'Water (H₂O) · 3 atoms · H marked');
  assert.deepEqual([...s.moleculeIds], [1, 2, 3], 'the Selection is not mutated');
});

test('a single atom keeps the molecule it belongs to as context', () => {
  const v = inspectorView(sel([], 1), byId, moleculeOf);
  assert.equal(v.kind, 'atom');
  assert.equal(v.atom.symbol, 'O');
  assert.deepEqual(v.moleculeIds, [1, 2, 3]);
  assert.equal(moleculeModel(v, WATER).scope, 'In molecule');
  assert.equal(atomScope(v), 'Selected atom');
  assert.equal(summaryText(v, WATER), 'O selected · Water (H₂O)');
});

test('an unbonded atom is its own one-atom species', () => {
  const v = inspectorView(sel([], 4), byId, () => null);
  assert.deepEqual(v.moleculeIds, [4]);
  const m = moleculeModel(v, null);
  assert.deepEqual([m.scope, m.name, m.formula, m.count], ['Free atom', '—', '', '1 atom']);
  assert.equal(summaryText(v), 'F selected · 1 atom');
});

test('a Selection whose atom is gone shows the empty view', () => {
  assert.equal(inspectorView(sel([], 99), byId, moleculeOf).kind, 'none');
  assert.equal(inspectorView(sel([98, 99], 99), byId, moleculeOf).kind, 'none');
});

test('the change key follows the atom, its isotope, and the molecule membership', () => {
  const key = (s, atoms = byId, mol = moleculeOf) => viewKey(inspectorView(s, atoms, mol));
  assert.equal(key(sel([1, 2, 3], 1)), key(sel([1, 2, 3], 1)));
  assert.notEqual(key(sel([1, 2, 3], 1)), key(sel([], 1)), 'narrowed to the atom');
  assert.notEqual(key(sel([1, 2, 3], 1)), key(sel([1, 2, 3], 2)), 'another marked atom');
  const heavy = (id) => (id === 1 ? { ...ATOMS.get(1), mass: 18 } : byId(id));
  assert.notEqual(key(sel([], 1)), key(sel([], 1), heavy), 'isotope change');
  assert.notEqual(
    key(sel([], 1)),
    key(sel([], 1), byId, () => [1, 2]),
    'bond broke',
  );
});
