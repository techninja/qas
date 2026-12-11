/**
 * Property 6 helpers of the parity harness (subatomic-expansion task 1.15):
 * the `layerOnCommands` generator switches the Subatomic_Layer on at or
 * before the first op and maybe off later; `cliCompBlock` reads the
 * `qas_sim --comp` lines, `snapRows` the `get_composition` block with the
 * flags whole, and `legsCompMismatch` names the first differing row of a leg
 * bit for bit (NaN = NaN, −0 ≠ 0).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { cliCompBlock, legsCompMismatch, snapRows } from './compareComp.js';
import { layerOnCommands } from './compArb.js';

test('Property 6 commands: one or more ops, the layer on at or before the first', () => {
  const s = { slots: [0, 1, 2, 5, 6] };
  const arb = fc
    .integer({ min: 1, max: 300 })
    .chain((f) => fc.tuple(fc.constant(f), layerOnCommands(s, f)));
  fc.assert(
    fc.property(arb, ([f, cmds]) => {
      const ops = cmds.filter((m) => m.type === 'tickle');
      const sw = cmds.filter((m) => m.type === 'subatomic');
      const first = Math.min(...ops.map((m) => m.atFrame));
      assert.ok(ops.length >= 1 && ops.length <= 8);
      for (const m of cmds) assert.ok(Number.isInteger(m.atFrame) && m.atFrame >= 0 && m.atFrame < f);
      assert.ok(cmds[0].type === 'subatomic' && cmds[0].on === true && cmds[0].atFrame <= first);
      assert.ok(sw.length <= 2 && sw.slice(1).every((m) => !m.on && m.atFrame >= first));
      for (const m of ops) assert.equal(m.slot, s.slots[m.atom]);
    }),
  ); // prettier-ignore
});

test('COMP lines, get_composition rows with whole flags, and the first difference', () => {
  const err = ['A\t1\t0\tH', 'COMP\t0\t2\t1\t1\t1\t0', 'COMP\t3\t1\t1\t1\t0\t2', 'HASH\t00ff'];
  const cli = { comp: cliCompBlock(err.join('\n')), events: [[5, 3, 1, 1, 1, 2, 1, 1, 0, NaN]] };
  assert.deepEqual(cli.comp, [
    [0, 2, 1, 1, 1, 0],
    [3, 1, 1, 1, 0, 2],
  ]);
  assert.ok(Object.is(cliCompBlock('COMP\t0\t1\t0\t1\t-0\t2')[0][4], -0));
  const block = Float64Array.from([2, 1, 1, 1, 0, 1, 1, 1, 0, 2]);
  assert.deepEqual(snapRows(block, [0, 3]), cli.comp);
  const same = { comp: snapRows(block, [0, 3]), events: [[5, 3, 1, 1, 1, 2, 1, 1, 0, NaN]] };
  assert.equal(legsCompMismatch(cli, { wasm: same, worker: same }), null);
  const flags = { ...same, comp: [same.comp[0], [3, 1, 1, 1, 0, 6]] };
  const diff = legsCompMismatch(cli, { wasm: same, worker: flags });
  assert.equal(diff, 'worker comp row 1 (2 vs 2 rows): 3 1 1 1 0 6 ≠ CLI 3 1 1 1 0 2');
  const short = { ...same, events: [] };
  assert.match(legsCompMismatch(cli, { wasm: short }), /^wasm events row 0 \(0 vs 1 rows\)/);
  const negZero = { ...same, comp: [[0, 2, 1, 1, 1, -0], same.comp[1]] };
  assert.match(legsCompMismatch(cli, { wasm: negZero }), /-0 ≠ CLI 0 2 1 1 1 0$/);
});
