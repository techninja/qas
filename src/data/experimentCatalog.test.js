/**
 * Experiment_Catalog rules: every `trigger: true` entry lists its
 * `expected_products` (Req 8.5).
 * **Validates: Requirements 8.5**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXPERIMENT_CATALOG } from './experimentCatalog.js';

/** Ids of triggered entries with no non-empty `expected_products` list. */
export const missingProducts = (/** @type {any[]} */ catalog) =>
  catalog
    .filter((e) => e.trigger === true)
    .filter((e) => !Array.isArray(e.expected_products) || e.expected_products.length === 0)
    .map((e) => e.id);

test('every trigger: true entry has expected_products', () => {
  assert.deepEqual(missingProducts(EXPERIMENT_CATALOG), []);
});

test('missingProducts flags a triggered entry without a list', () => {
  const cat = [
    { id: 'a', trigger: true, expected_products: [{ formula: 'HF', min_count: 1 }] },
    { id: 'b', trigger: true },
    { id: 'c', trigger: true, expected_products: [] },
    { id: 'd' },
  ];
  assert.deepEqual(missingProducts(cat), ['b', 'c']);
});
