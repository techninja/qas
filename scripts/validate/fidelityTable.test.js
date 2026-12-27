/**
 * Tests for the `BOND_TABLE` correction metrics (`fidelityTable.js`, Req 21.4, 21.5).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BOND_TABLE } from '../../src/data/elements.js';
import { loadReference } from './reference.js';
import { relError } from './metrics.js';
import {
  CONFIG_RS,
  effectiveTable,
  parsePresetOverrides,
  presetOverrides,
  tableKey,
  tableMetrics,
} from './fidelityTable.js';

test('parses pair_overrides of the config.rs presets', () => {
  const all = parsePresetOverrides(readFileSync(CONFIG_RS, 'utf8'));
  assert.deepEqual(all['bt-cl-na'], [
    { a: 'Cl', b: 'Na', field: 'r0', value: 236.08 },
    { a: 'Cl', b: 'Na', field: 'alpha', value: 0.8969 },
  ]);
  assert.deepEqual(all['bt-h-h'], [{ a: 'H', b: 'H', field: 'De', value: 458.39 }]);
  assert.equal(Object.keys(all).filter((k) => k.startsWith('bt-')).length, 12);
  assert.equal(all['legacy-40a8639'].length, 13);
  assert.deepEqual(
    all['legacy-40a8639'].filter((o) => o.a === 'Cl' && o.b === 'Na'),
    [
      { a: 'Cl', b: 'Na', field: 'r0', value: 200 },
      { a: 'Cl', b: 'Na', field: 'alpha', value: 1.1 },
    ],
  );
  assert.deepEqual(presetOverrides('noble-wall'), []);
  assert.deepEqual(presetOverrides('no-such-preset'), []);
});

test('effective table applies overrides by element pair, order-free, without touching BOND_TABLE', () => {
  assert.equal(tableKey('Na', 'Cl'), 'Cl-Na');
  assert.equal(tableKey('O', 'O'), 'O-O');
  const t = effectiveTable([{ a: 'Na', b: 'Cl', field: 'r0', value: 200 }]);
  assert.deepEqual(t['Cl-Na'], { ...BOND_TABLE['Cl-Na'], r0: 200 });
  assert.equal(BOND_TABLE['Cl-Na'].r0, 236.08);
  assert.deepEqual(t['H-H'], BOND_TABLE['H-H']);
});

test('table metrics cover the corrected pair only, with like-kind references', () => {
  const doc = loadReference();
  // After task 19.3 the Cl–Na correction is in BOND_TABLE; legacy-40a8639 restores the old entry.
  const P = ['legacy-40a8639', 'bt-cl-na'];
  const defs = tableMetrics(P, doc).filter((d) => d.id.startsWith('table.Cl-Na.'));
  assert.deepEqual(
    defs.map((d) => d.id),
    ['table.Cl-Na.r0', 'table.Cl-Na.De', 'table.Cl-Na.omega'],
  );
  const ref = (id) => doc.entries.find((e) => e.id === id).value;
  const [r0, , om] = defs;
  assert.ok(relError(r0.compute([], P[0]), ref(r0.ref)) > 0.15);
  assert.ok(relError(r0.compute([], 'bt-cl-na'), ref(r0.ref)) < 1e-9);
  assert.ok(relError(om.compute([], P[0]), ref(om.ref)) > 0.2);
  assert.ok(relError(om.compute([], 'bt-cl-na'), ref(om.ref)) < 1e-3);
  // O–P De is a D_298 mean: not like-kind, no metric.
  assert.deepEqual(
    tableMetrics(['legacy-40a8639', 'bt-o-p'], doc)
      .filter((d) => d.id.includes('O-P'))
      .map((d) => d.id),
    ['table.O-P.omega'],
  );
  // H–H (kept baseline) still differs; accepted presets equal the pre-24.8
  // baseline they were trialled on (`baseline-pre-wf3`).
  const PRE = 'baseline-pre-wf3';
  assert.deepEqual(
    tableMetrics([PRE, 'bt-h-h'], doc).map((d) => d.id),
    ['table.H-H.r0', 'table.H-H.De', 'table.H-H.omega'],
  );
  assert.deepEqual(tableMetrics([PRE, 'bt-cl-na'], doc), []);
  assert.deepEqual(tableMetrics([PRE, 'cand-x'], doc), []);
  // Task 24.8: `baseline` carries the folded `water-fix-3` H–O row.
  assert.deepEqual(
    tableMetrics([PRE, 'baseline'], doc).map((d) => d.id),
    ['table.H-O.r0', 'table.H-O.omega'],
  );
  assert.deepEqual(tableMetrics(['baseline', 'water-fix-3'], doc), []);
});
