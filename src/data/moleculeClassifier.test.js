/**
 * The lone-ion formula shows its charge magnitude (subatomic-expansion
 * checkpoint 12): ³He²⁺ reads "He²⁺", Mg²⁺ "Mg²⁺", O²⁻ "O²⁻". A singly
 * charged ion and a fractional partial charge keep their old text, and the
 * cluster `key` the expected products match stays the symbol.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyCluster } from '#data/moleculeClassifier.js';

const lone = (symbol, charge, mass = 1) => classifyCluster([{ symbol, mass, charge }]);
const read = (c) => [c.key, c.formula, c.macroName];

test('a lone ion of charge 2 or more shows its magnitude; the key stays the symbol', () => {
  assert.deepEqual(read(lone('He', 2, 3)), ['He', 'He²⁺', 'Helium Ion']);
  assert.deepEqual(read(lone('Mg', 2)), ['Mg', 'Mg²⁺', 'Magnesium Ion']);
  assert.deepEqual(read(lone('Ca', 2)), ['Ca', 'Ca²⁺', 'Calcium Ion']);
  assert.deepEqual(read(lone('O', -2)), ['O', 'O²⁻', 'Oxygen Ion']);
  assert.deepEqual(read(lone('Fe', 3)), ['Fe', 'Fe³⁺', 'Iron Ion']);
  assert.deepEqual(read(lone('Xe', 12)), ['Xe', 'Xe¹²⁺', 'Xenon Ion']);
  assert.deepEqual(read(lone('Be', 4)), ['Be', 'Be⁴⁺', 'Beryllium Ion']);
});

test('a singly charged ion, a partial charge and a neutral atom read as before', () => {
  assert.deepEqual(read(lone('Na', 1)), ['Na', 'Na+', 'Sodium Ion']);
  assert.deepEqual(read(lone('Cl', -1)), ['Cl', 'Cl⁻', 'Chlorine Ion']);
  assert.deepEqual(read(lone('He', 1, 3)), ['He', 'He⁺', 'Helium Ion']);
  assert.deepEqual(read(lone('Xe', 1)), ['Xe', 'Xe⁺', 'Xenon Ion']);
  assert.deepEqual(read(lone('O', -0.834)), ['O', 'O⁻', 'Oxygen Ion']);
  assert.deepEqual(read(lone('Ca', 2.5)), ['Ca', 'Ca+', 'Calcium Ion']);
  assert.deepEqual(read(lone('O', 0)), ['O', 'O·', 'Oxygen Radical']);
  assert.deepEqual(read(lone('He', 0, 4)), ['He', 'He', 'Helium Atom']);
  assert.deepEqual(read(lone('H', 1)), ['H+', 'H⁺', 'Bare Proton']);
  assert.equal(lone('Ar', 0).key, 'Ar');
});
