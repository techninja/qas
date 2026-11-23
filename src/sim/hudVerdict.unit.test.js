/**
 * Smoke checks for the Experiment_HUD verdict helpers (Req 13.4).
 * The running-maximum property test lives in hudVerdict.test.js (Property 26).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextHighestVerdict, evaluateProducts } from './hudVerdict.js';
import { EXPERIMENT_CATALOG } from '../data/experimentCatalog.js';

test('nextHighestVerdict keeps the higher verdict', () => {
  assert.equal(nextHighestVerdict('NONE', 'PARTIAL'), 'PARTIAL');
  assert.equal(nextHighestVerdict('COMPLETE', 'PARTIAL'), 'COMPLETE');
  assert.equal(nextHighestVerdict('PARTIAL', 'NONE'), 'PARTIAL');
});

test('nextHighestVerdict treats unknown values as no change / NONE', () => {
  assert.equal(nextHighestVerdict('PARTIAL', 'bogus'), 'PARTIAL');
  assert.equal(nextHighestVerdict(undefined, null), 'NONE');
  assert.equal(nextHighestVerdict(42, 'COMPLETE'), 'COMPLETE');
});

test('evaluateProducts reports counts and the best met tier for knallgas', () => {
  const spec = EXPERIMENT_CATALOG.find((e) => e.id === 'knallgas');
  const expected = spec.expected_products;
  const few = evaluateProducts(expected, new Map([['H2O', 2]]));
  assert.equal(few.verdict, 'PARTIAL');
  assert.deepEqual(
    few.rows.map((r) => [r.formula, r.count, r.min_count, r.met]),
    expected.map((p) => [
      p.formula,
      p.formula === 'H2O' ? 2 : 0,
      p.min_count,
      p.formula === 'H2O' && 2 >= p.min_count,
    ]),
  );
  assert.equal(evaluateProducts(expected, new Map([['H2O', 4]])).verdict, 'COMPLETE');
  assert.equal(evaluateProducts(expected, new Map()).verdict, 'NONE');
});
