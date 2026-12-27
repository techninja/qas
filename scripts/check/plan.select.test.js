/**
 * Property 3: Stage selection is the minimal dependency closure.
 * **Validates: Requirements 3.9**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { selectStages } from './plan.js';

/**
 * Acyclic stage list: stage i may depend only on stages created before it,
 * then the list is shuffled so STAGES order need not be topological.
 */
const stagesArb = fc
  .integer({ min: 1, max: 10 })
  .chain((n) =>
    fc.tuple(
      fc.tuple(
        ...Array.from({ length: n }, (_, i) => fc.subarray(Array.from({ length: i }, (_, j) => j))),
      ),
      fc.shuffledSubarray(
        Array.from({ length: n }, (_, i) => i),
        { minLength: n, maxLength: n },
      ),
    ),
  )
  .map(([depIdx, order]) =>
    order.map((i) => ({ name: `s${i}`, deps: depIdx[i].map((j) => `s${j}`) })),
  );

/** Stages plus a requested subset of their names (possibly empty, possibly repeated). */
const caseArb = stagesArb.chain((stages) =>
  fc.tuple(
    fc.constant(stages),
    fc.array(fc.constantFrom(...stages.map((s) => s.name)), { maxLength: 6 }),
  ),
);

/** Reference closure by fixed-point iteration, independent of the implementation. */
function closure(requested, stages) {
  const byName = new Map(stages.map((s) => [s.name, s]));
  const out = new Set(requested);
  let grew = true;
  while (grew) {
    grew = false;
    for (const n of [...out]) {
      for (const d of byName.get(n).deps) {
        if (!out.has(d)) {
          out.add(d);
          grew = true;
        }
      }
    }
  }
  return out;
}

test('Property 3: selectStages returns the minimal dependency closure in STAGES order', () => {
  fc.assert(
    fc.property(caseArb, ([stages, requested]) => {
      const got = selectStages(requested, stages);
      const all = stages.map((s) => s.name);
      if (requested.length === 0) {
        assert.deepEqual(got, all);
        return;
      }
      const byName = new Map(stages.map((s) => [s.name, s]));
      const set = new Set(got);
      assert.equal(set.size, got.length, 'no duplicates');
      for (const r of requested) assert.ok(set.has(r), `contains requested ${r}`);
      for (const n of got)
        for (const d of byName.get(n).deps) assert.ok(set.has(d), `${n} dep ${d} included`);
      assert.deepEqual(set, closure(requested, stages), 'no extra stages');
      assert.deepEqual(
        got,
        all.filter((n) => set.has(n)),
        'follows STAGES order',
      );
    }),
    { numRuns: 300 },
  );
});

test('selectStages treats null/undefined like an empty request', () => {
  const stages = [
    { name: 'a', deps: [] },
    { name: 'b', deps: ['a'] },
  ];
  assert.deepEqual(selectStages(null, stages), ['a', 'b']);
  assert.deepEqual(selectStages(undefined, stages), ['a', 'b']);
});

test('selectStages throws on unknown names, listing the valid ones', () => {
  fc.assert(
    fc.property(stagesArb, fc.string({ minLength: 1 }), (stages, bogus) => {
      fc.pre(!stages.some((s) => s.name === bogus));
      assert.throws(
        () => selectStages([bogus], stages),
        (err) =>
          err instanceof Error &&
          err.message.includes(bogus) &&
          stages.every((s) => err.message.includes(s.name)),
      );
    }),
    { numRuns: 100 },
  );
});
