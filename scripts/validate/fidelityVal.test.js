/**
 * Tests of the `val` Fidelity_Report metrics (`fidelityVal.js`, task 5.32).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VAL_BLOCKS, VAL_METRICS, pooled } from './fidelityVal.js';
import { T34 } from './tests/phaseA2T34.js';
import { T35 } from './tests/phaseA2T35.js';
import { loadReference } from './reference.js';
import { referencesFor } from './fidelityPlan.js';
test('pooled is the count-weighted mean and skips empty or missing values', () => {
  assert.equal(
    pooled([
      [150, 2],
      [120, 1],
      [null, 0],
      [Number.NaN, 3],
    ]),
    140,
  );
  assert.equal(pooled([[null, 0]]), null);
  assert.equal(pooled([]), null);
});
test('the O₃ and NH₃ metric blocks are the T34 and T35 runs (photolysis spark included) on both presets', () => {
  const presets = ['baseline', 'val-pi'];
  for (const [b, def] of [
    [VAL_BLOCKS.ozone(presets), T34],
    [VAL_BLOCKS.nh3(presets), T35],
  ]) {
    const t = def.matrix[0];
    assert.deepEqual(b.axes.preset, presets);
    for (const [k, v] of Object.entries(t.axes)) assert.deepEqual(b.axes[k], v, `${b.id}.${k}`);
    assert.deepEqual(b.detail, t.detail);
  }
  // T34's ozone run fires the Photolysis at the spark frame; without it no O₃ forms.
  assert.ok(VAL_BLOCKS.ozone(presets).axes.spark?.length === 1);
});
test('the val item resolves from val-pi and has every reference its metrics need', () => {
  const { canonical, entries } = referencesFor(loadReference(), 'val-pi');
  assert.equal(canonical, 'val');
  for (const m of Object.values(VAL_METRICS))
    assert.ok(
      entries.some((e) => e.id === m.ref),
      m.ref,
    );
  assert.ok(entries.some((e) => e.id === 'bond.N-N-triple.D'));
});
