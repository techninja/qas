/**
 * Tests of the `leps` Path_Profile barrier metrics (`fidelityLeps.js`,
 * task 3.5). Runs the real CLI_Harness `--path-profile` (a few ms each).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEPS_REACTIONS, lepsMetrics } from './fidelityLeps.js';
import { loadReference } from './reference.js';
import { referencesFor, measure } from './fidelityPlan.js';
test('leps metrics read each reaction barrier per preset and measure against rxn.*.barrier', async () => {
  // `leps-oh` is built on `baseline-pre-b` (the `baseline` before the task
  // 5.27 `coul-dsf` fold), so it is compared with that preset.
  const presets = ['baseline-pre-b', 'leps-oh'];
  const defs = await lepsMetrics(presets);
  assert.deepEqual(
    defs.map((d) => d.ref),
    LEPS_REACTIONS.map((r) => `rxn.${r}.barrier`),
  );
  const { entries } = referencesFor(loadReference(), 'leps');
  const m = measure('leps', entries, [], [], presets, defs);
  for (const x of m) {
    assert.deepEqual(x.missing, [], x.id);
    assert.ok(x.baseValue > 0, `${x.id} barrier ${x.baseValue}`);
    // `leps-oh` keeps today's O Sato set (task 3.3), so the barriers are equal.
    assert.equal(x.candValue, x.baseValue, x.id);
  }
});
