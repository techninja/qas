/**
 * Property 8: Target_Test promotion rule.
 * For any run history of a Target_Test, the test is listed as a promotion
 * candidate iff it passed in each of the 3 most recent Check_Command runs.
 * **Validates: Requirements 12.11**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fc from 'fast-check';
import {
  PROMOTION_RUNS,
  candidatesFromFile,
  promotionCandidates,
  readHistory,
  targetResultsOf,
  withCurrentRun,
} from './promotion.js';

const IDS = ['T1', 'T2', 'T3', 'T7', 'T11', 'T12'];

/** One run: each id is absent, passed, or failed. */
const entryArb = (runId) =>
  fc
    .array(fc.tuple(fc.constantFrom(...IDS), fc.boolean()), { maxLength: IDS.length })
    .map((pairs) => ({ runId, targetResults: Object.fromEntries(pairs) }));

const historyArb = fc
  .integer({ min: 0, max: 8 })
  .chain((len) => fc.tuple(...Array.from({ length: len }, (_, i) => entryArb(`r${i}`))));

/** Reference: count each id's trailing run of passes, newest first. */
function reference(history, n) {
  if (history.length < n) return [];
  const ids = new Set(history.flatMap((e) => Object.keys(e.targetResults)));
  return [...ids]
    .filter((id) => {
      let streak = 0;
      for (let i = history.length - 1; i >= 0; i--) {
        if (history[i].targetResults[id] !== true) break;
        streak++;
      }
      return streak >= n;
    })
    .sort();
}

test('Property 8: candidates match the reference promotion rule', () => {
  fc.assert(
    fc.property(historyArb, fc.integer({ min: 1, max: 5 }), (history, n) => {
      assert.deepEqual(promotionCandidates(history, n), reference(history, n));
      assert.deepEqual(promotionCandidates(history), reference(history, PROMOTION_RUNS));
    }),
    { numRuns: 500 },
  );
});

test('PROMOTION_RUNS is 3', () => assert.equal(PROMOTION_RUNS, 3));

test('fewer than n runs gives no candidates', () => {
  const pass = { runId: 'a', targetResults: { T1: true } };
  assert.deepEqual(promotionCandidates([pass, pass]), []);
  assert.deepEqual(promotionCandidates([pass, pass, pass]), ['T1']);
});

test('a test missing from one recent run is not a candidate', () => {
  const h = [
    { runId: 'a', targetResults: { T1: true, T2: true } },
    { runId: 'b', targetResults: { T2: true } },
    { runId: 'c', targetResults: { T1: true, T2: true } },
  ];
  assert.deepEqual(promotionCandidates(h), ['T2']);
});

test('only the most recent n runs count', () => {
  const h = [
    { runId: 'a', targetResults: { T1: false } },
    { runId: 'b', targetResults: { T1: true } },
    { runId: 'c', targetResults: { T1: true } },
    { runId: 'd', targetResults: { T1: true } },
  ];
  assert.deepEqual(promotionCandidates(h), ['T1']);
});

test('targetResultsOf keeps only target results', () => {
  const results = [
    { id: 'T1', kind: 'target', pass: true },
    { id: 'G1', kind: 'gate', pass: true },
    { id: 'T2', kind: 'target', pass: false },
  ];
  assert.deepEqual(targetResultsOf(results), { T1: true, T2: false });
});

test('withCurrentRun appends the current run without mutating history', () => {
  const history = [{ runId: 'a', targetResults: { T1: true } }];
  const out = withCurrentRun(history, [{ id: 'T1', kind: 'target', pass: true }]);
  assert.equal(history.length, 1);
  assert.deepEqual(out, [...history, { runId: 'current', targetResults: { T1: true } }]);
});

test('readHistory and candidatesFromFile use a history file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'promotion-'));
  try {
    assert.deepEqual(await readHistory(join(dir, 'missing.json')), []);
    const bad = join(dir, 'bad.json');
    await writeFile(bad, '{not json');
    assert.deepEqual(await readHistory(bad), []);
    const obj = join(dir, 'obj.json');
    await writeFile(obj, '{"runId":"a"}');
    assert.deepEqual(await readHistory(obj), []);

    const good = join(dir, 'history.json');
    const history = [
      { runId: 'a', targetResults: { T1: true, T2: true } },
      { runId: 'b', targetResults: { T1: true, T2: false } },
    ];
    await writeFile(good, JSON.stringify(history));
    assert.deepEqual(await readHistory(good), history);
    const current = [
      { id: 'T1', kind: 'target', pass: true },
      { id: 'T2', kind: 'target', pass: true },
    ];
    assert.deepEqual(await candidatesFromFile(current, good), ['T1']);
    assert.deepEqual(await candidatesFromFile(current, join(dir, 'missing.json')), []);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
