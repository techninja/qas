/**
 * Tests of the `so` Path_Profile metrics (`fidelitySo.js`, task 3.22). Runs
 * the real CLI_Harness `--path-profile` (a few ms each).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SO_REACTIONS, soMetrics } from './fidelitySo.js';
import { loadReference } from './reference.js';
import { referencesFor, measure } from './fidelityPlan.js';
/** Spin_Orbit_Stabilization of each reaction's reactant centre (kJ/mol). */
const EPS = { cl_h2: 3.5184, oh_h2: 0.8327 };
test('so metrics measure full values against REF2 and the nr barrier against REF1', async () => {
  const presets = ['baseline', 'so-quench'];
  const defs = await soMetrics(presets);
  assert.deepEqual(
    defs.map((d) => d.ref),
    SO_REACTIONS.flatMap((r) => [
      `rxn.${r}.barrier_so`,
      `rxn.${r}.reaction_energy_so`,
      `rxn.${r}.barrier`,
    ]),
  );
  const { entries } = referencesFor(loadReference(), 'so');
  const m = Object.fromEntries(measure('so', entries, [], [], presets, defs).map((x) => [x.id, x]));
  for (const x of Object.values(m)) {
    assert.deepEqual(x.missing, [], x.id);
    assert.ok(Number.isFinite(x.baseValue) && Number.isFinite(x.candValue), x.id);
  }
  // Without the term the full barrier is the nr barrier.
  for (const r of SO_REACTIONS)
    assert.equal(m[`so.${r}.barrier`].baseValue, m[`so.${r}.barrier_nr`].baseValue, r);
  // With S = 0 at the barrier the full barrier is the nr barrier + ε of the reactant centre.
  for (const [r, eps] of Object.entries(EPS)) {
    const d = m[`so.${r}.barrier`].candValue - m[`so.${r}.barrier_nr`].candValue;
    assert.ok(Math.abs(d - eps) < 1e-3, `${r} shift ${d} vs ε ${eps}`);
  }
});
