/**
 * Node tests for the Energy_Readout formatting (canvas-first-ui Req 10.2).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DASH, ENERGY_LABEL, ENERGY_UNIT, formatChipKj, formatKjPerMol } from './energyFormat.js';

test('labels the readout in plain language with kJ/mol', () => {
  assert.equal(ENERGY_LABEL, "Energy you've added");
  assert.equal(ENERGY_UNIT, 'kJ/mol');
});

test('shows the dash before the first Snapshot and for non-finite values', () => {
  for (const v of [null, undefined, NaN, Infinity, -Infinity, '12']) {
    assert.equal(formatKjPerMol(/** @type {any} */ (v)), DASH, String(v));
  }
});

test('shows zero, never negative zero, for values that round to zero', () => {
  for (const v of [0, -0, 0.004, -0.004]) assert.equal(formatKjPerMol(v), '0.00', String(v));
});

test('scales the precision with the magnitude', () => {
  const cases = [
    [1.234, '1.23'],
    [-9.876, '-9.88'],
    [42.12, '42.1'],
    [-512.34, '-512.3'],
    [12345.6, '12,346'],
    [-999999, '-999,999'],
    [2.5e6, '2.50e+6'],
  ];
  for (const [v, want] of cases) assert.equal(formatKjPerMol(v), want, String(v));
});

test('header chips show one decimal without floating-point noise', () => {
  const cases = [
    [-2513.3599999999997, '-2513.4'],
    [-565, '-565.0'],
    [458.88, '458.9'],
    [0, '0.0'],
    [-0.04, '0.0'],
    [-0, '0.0'],
  ];
  for (const [v, want] of cases) assert.equal(formatChipKj(v), want, String(v));
  for (const v of [null, undefined, NaN, Infinity])
    assert.equal(formatChipKj(/** @type {any} */ (v)), DASH);
});

test('a signed header chip marks positive (endothermic) values with +', () => {
  assert.equal(formatChipKj(180, true), '+180.0');
  assert.equal(formatChipKj(-80, true), '-80.0');
  assert.equal(formatChipKj(0.01, true), '0.0');
  assert.equal(formatChipKj(565.04, false), '565.0');
});
