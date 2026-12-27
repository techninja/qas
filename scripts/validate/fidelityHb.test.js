/**
 * Tests of the `hb` water-dimer metrics (`fidelityHb.js`, task 5.31). Runs
 * the real CLI_Harness `--relax` of `water_dimer` and `mol_h2o` (< 1 s each).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hbMetrics } from './fidelityHb.js';
import { loadReference } from './reference.js';
import { referencesFor, measure } from './fidelityPlan.js';
test('hb metrics read the relaxed dimer D_e and R_OO per preset against the water_dimer entries', async () => {
  // `baseline-pre-hb` is the `baseline` before the task 5.31 fold.
  const presets = ['baseline-pre-hb', 'hb-intermol'];
  const defs = await hbMetrics(presets);
  assert.deepEqual(
    defs.map((d) => d.ref),
    ['water_dimer.D_e', 'water_dimer.R_OO'],
  );
  const { canonical, entries } = referencesFor(loadReference(), 'hb-intermol');
  assert.equal(canonical, 'hb');
  const m = measure('hb', entries, [], [], presets, defs).slice(-2);
  for (const x of m) {
    assert.deepEqual(x.missing, [], x.id);
    assert.ok(x.baseValue > 0 && x.candValue > 0, `${x.id} ${x.baseValue} ${x.candValue}`);
  }
  // The candidate binds the dimer more strongly than the pre-fold baseline (G39).
  assert.ok(m[0].candValue > m[0].baseValue, `${m[0].candValue} vs ${m[0].baseValue}`);
});
