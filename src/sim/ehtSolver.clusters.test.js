// Feature: physics-platform-buildout, Property 32: EHT clusters are components of reported plus transition edges
/**
 * Property 32: ehtClusters equals the connected components of reported ∪ transition edges.
 * **Validates: Requirements 16.3**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { ehtClusters, transitionEdges } from './ehtSolver.js';

/** Independent union-find reference: components over every atom that appears in an edge. */
function referenceComponents(edges) {
  const parent = new Map();
  const find = (x) => {
    if (!parent.has(x)) parent.set(x, x);
    while (parent.get(x) !== x) {
      parent.set(x, parent.get(parent.get(x)));
      x = parent.get(x);
    }
    return x;
  };
  for (const { a, b } of edges) parent.set(find(a), find(b));
  const groups = new Map();
  for (const x of [...parent.keys()]) {
    const r = find(x);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(x);
  }
  return [...groups.values()];
}

const canon = (comps) =>
  comps
    .map((c) => [...c].sort((x, y) => x - y).join(','))
    .sort()
    .join('|');

const edgeArb = (maxId) =>
  fc.record({ a: fc.integer({ min: 0, max: maxId }), b: fc.integer({ min: 0, max: maxId }) });
const graphArb = fc.integer({ min: 0, max: 30 }).chain((maxId) =>
  fc.record({
    reported: fc.array(edgeArb(maxId), { maxLength: 40 }),
    transitions: fc.array(edgeArb(maxId), { maxLength: 40 }),
  }),
);

test('Property 32: clusters are the components of reported ∪ transition edges', () => {
  fc.assert(
    fc.property(graphArb, ({ reported, transitions }) => {
      const all = [...reported, ...transitions];
      const got = ehtClusters(reported, transitions);
      // Same partition as the union-find reference
      assert.equal(canon(got), canon(referenceComponents(all)));
      // No isolated atoms: every clustered atom is an endpoint of some edge
      const endpoints = new Set(all.flatMap(({ a, b }) => [a, b]));
      for (const c of got) for (const id of c) assert.ok(endpoints.has(id));
      // Disjoint and largest first
      const ids = got.flatMap((c) => [...c]);
      assert.equal(ids.length, new Set(ids).size);
      for (let i = 1; i < got.length; i++) assert.ok(got[i - 1].size >= got[i].size);
      // Each edge's endpoints share one component
      for (const { a, b } of all) assert.ok(got.some((c) => c.has(a) && c.has(b)));
    }),
    { numRuns: 200 },
  );
});

test('ehtClusters: transitions merge reported molecules; default transitions is empty', () => {
  const reported = [
    { a: 1, b: 2 },
    { a: 3, b: 4 },
  ];
  assert.equal(canon(ehtClusters(reported)), '1,2|3,4');
  const merged = ehtClusters(reported, [
    { a: 2, b: 3 },
    { a: 7, b: 8 },
  ]);
  assert.equal(canon(merged), '1,2,3,4|7,8');
  assert.equal(merged[0].size, 4);
  assert.deepEqual(ehtClusters([], []), []);
});

test('transitionEdges maps stride-3 slots to ids and drops unknown slots', () => {
  const ids = new Map([
    [0, 10],
    [1, 11],
    [2, 12],
  ]);
  const slotToId = (s) => ids.get(s);
  const view = Float64Array.from([0, 1, 0.3, 1, 2, 0.5, 2, 9, 0.4, 0, 2, 0.2]);
  assert.deepEqual(transitionEdges({ view, count: 3 }, slotToId), [
    { a: 10, b: 11 },
    { a: 11, b: 12 },
  ]);
  assert.deepEqual(transitionEdges({ view, count: 4 }, slotToId).at(-1), { a: 10, b: 12 });
  assert.deepEqual(transitionEdges(null, slotToId), []);
  assert.deepEqual(transitionEdges({ view, count: 0 }, slotToId), []);
});

test('Property 32: transitionEdges feeds ehtClusters consistently', () => {
  fc.assert(
    fc.property(
      fc.array(fc.tuple(fc.nat(12), fc.nat(12), fc.double({ min: 0, max: 1, noNaN: true })), {
        maxLength: 20,
      }),
      fc.uniqueArray(fc.nat(12), { maxLength: 13 }),
      (triples, knownSlots) => {
        const known = new Set(knownSlots);
        const slotToId = (s) => (known.has(s) ? s + 100 : undefined);
        const view = Float64Array.from(triples.flat());
        const edges = transitionEdges({ view, count: triples.length }, slotToId);
        const expected = triples
          .filter(([i, j]) => known.has(i) && known.has(j))
          .map(([i, j]) => ({ a: i + 100, b: j + 100 }));
        assert.deepEqual(edges, expected);
        assert.equal(canon(ehtClusters([], edges)), canon(referenceComponents(expected)));
      },
    ),
    { numRuns: 200 },
  );
});
