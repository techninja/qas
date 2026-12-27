/**
 * Selection transitions (canvas-first-ui task 8.1): molecule first, then one
 * atom, empty space clears. Molecule membership is the real `clusterIds` walk
 * over `SimState.bonds`; the property checks it against `ehtClusters`.
 * **Validates: Requirements 5.1, 5.2, 5.3**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import SimState from '#store/SimState.js';
import { clusterIds } from '#pages/sandbox/sandboxFieldCluster.js';
import { ehtClusters } from '#sim/ehtClusters.js';
import { emptySelection, nextSelection, selectionKind } from '#pages/sandbox/sandboxFieldSelect.js';

/** Water-like {1,2,3}, a dimer {4,5}, and lone atom 6. */
const SCENE = [
  { a: 1, b: 2 },
  { a: 1, b: 3 },
  { a: 4, b: 5 },
];
/** Tap atom `id` (or empty space for null) from `sel`. */
const tap = (sel, id) => nextSelection(sel, id === null ? null : { id }, clusterIds);
/** Plain view of a Selection for deepEqual. */
const view = (s) => ({ ids: [...s.moleculeIds].sort((x, y) => x - y), atomId: s.atomId });
const molecule = (ids, atomId) => ({ moleculeIds: new Set(ids), atomId });
const atom = (atomId) => ({ moleculeIds: new Set(), atomId });

test('first tap on a bonded atom selects its molecule with the atom marked (5.1)', () => {
  SimState.bonds = SCENE;
  assert.deepEqual(view(tap(emptySelection(), 2)), { ids: [1, 2, 3], atomId: 2 });
  assert.deepEqual(view(tap(null, 5)), { ids: [4, 5], atomId: 5 });
});

test('a tap inside the selected molecule narrows to that atom, marked atom included (5.2)', () => {
  SimState.bonds = SCENE;
  assert.deepEqual(view(tap(molecule([1, 2, 3], 2), 3)), { ids: [], atomId: 3 });
  assert.deepEqual(view(tap(molecule([1, 2, 3], 2), 2)), { ids: [], atomId: 2 });
});

test('a tap on empty space clears every Selection, and stays empty when repeated (5.3)', () => {
  SimState.bonds = SCENE;
  for (const sel of [molecule([1, 2, 3], 1), atom(6), emptySelection(), null])
    assert.equal(selectionKind(tap(sel, null)), 'none');
  assert.equal(selectionKind(tap(tap(atom(4), null), null)), 'none');
});

test('a tap on an atom of a different molecule selects that molecule', () => {
  SimState.bonds = SCENE;
  assert.deepEqual(view(tap(molecule([1, 2, 3], 1), 4)), { ids: [4, 5], atomId: 4 });
  assert.deepEqual(view(tap(atom(3), 5)), { ids: [4, 5], atomId: 5 });
});

test('the selected single atom stays selected; a sibling atom re-selects the molecule', () => {
  SimState.bonds = SCENE;
  assert.deepEqual(view(tap(atom(3), 3)), { ids: [], atomId: 3 });
  assert.deepEqual(view(tap(atom(3), 1)), { ids: [1, 2, 3], atomId: 1 });
});

test('a lone atom becomes a single-atom Selection and stays one on a second tap', () => {
  SimState.bonds = SCENE;
  const once = tap(emptySelection(), 6);
  assert.deepEqual(view(once), { ids: [], atomId: 6 });
  assert.deepEqual(view(tap(once, 6)), { ids: [], atomId: 6 });
  assert.deepEqual(view(tap(molecule([1, 2, 3], 1), 6)), { ids: [], atomId: 6 });
  assert.deepEqual(view(nextSelection(null, { id: 7 }, () => null)), { ids: [], atomId: 7 });
});

test('nextSelection does not mutate the current Selection', () => {
  SimState.bonds = SCENE;
  const cur = molecule([1, 2, 3], 2);
  const next = tap(cur, 4);
  assert.deepEqual(view(cur), { ids: [1, 2, 3], atomId: 2 });
  assert.notEqual(next.moleculeIds, cur.moleculeIds);
  assert.notEqual(tap(cur, 3).moleculeIds, cur.moleculeIds);
});

test('selectionKind names the three forms', () => {
  assert.equal(selectionKind(emptySelection()), 'none');
  assert.equal(selectionKind(undefined), 'none');
  assert.equal(selectionKind(atom(0)), 'atom');
  assert.equal(selectionKind(molecule([0, 1], 0)), 'molecule');
});

/** Random bond graph over atoms 1..n and a sequence of taps (null = empty space). */
const scene = fc.integer({ min: 2, max: 8 }).chain((n) => {
  const id = fc.integer({ min: 1, max: n });
  // A self-pair is moved to the next atom, so every bond joins two atoms.
  const bond = fc.tuple(id, id).map(([a, b]) => ({ a, b: a === b ? (a % n) + 1 : b }));
  return fc.record({
    bonds: fc.array(bond, { maxLength: 10 }),
    taps: fc.array(fc.option(id, { nil: null }), { minLength: 1, maxLength: 12 }),
  });
});

test('Property 8: each tap follows the Selection model over random graphs and taps', () => {
  fc.assert(
    fc.property(scene, ({ bonds, taps }) => {
      SimState.bonds = bonds;
      const comps = ehtClusters(bonds);
      let sel = emptySelection();
      for (const id of taps) {
        const next = tap(sel, id);
        if (id === null) assert.equal(selectionKind(next), 'none');
        else if (sel.moleculeIds.has(id) || sel.atomId === id)
          assert.deepEqual(view(next), { ids: [], atomId: id });
        else {
          const comp = comps.find((c) => c.has(id));
          const ids = comp ? [...comp].sort((x, y) => x - y) : [];
          assert.deepEqual(view(next), { ids, atomId: id });
        }
        if (selectionKind(next) === 'molecule') {
          assert.ok(next.moleculeIds.size > 1 && next.moleculeIds.has(next.atomId));
        }
        sel = next;
      }
    }),
    { numRuns: 300 },
  );
});
