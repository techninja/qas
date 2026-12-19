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
import {
  cliCompBlock,
  compMismatch,
  compSummary,
  legsCompMismatch,
  snapRows,
} from './compareComp.js';
import { DECAY_SCALES, XS_SCALES, layerOnCommands } from './compArb.js';
import { cliDecays, decayMismatch, decayRows } from './decay.js';
import { cliLedger, LEDGER_LEN, ledgerMismatch, ledgerRows } from './ledger.js';

test('Property 6 commands: one or more ops, the layer on at or before the first', () => {
  const s = { slots: [0, 1, 2, 5, 6], box: [2000, 1200] };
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
      // Task 3.2: at most one Decay_Clock, set with the switch on.
      const dc = cmds.filter((m) => m.type === 'decayScale');
      assert.ok(dc.length <= 1 && dc.every((m) => m.atFrame === cmds[0].atFrame && DECAY_SCALES.includes(m.scale)));
      // Task 3.5: at most 3 spawns, none before the switch on.
      const sp = cmds.filter((m) => m.type === 'particle');
      assert.ok(sp.length <= 3 && sp.every((m) => m.atFrame >= cmds[0].atFrame));
      // Task 3.23: at most one Cross_Section_Scale, set with the switch on.
      const xs = cmds.filter((m) => m.type === 'crossSectionScale');
      assert.ok(xs.length <= 1 && xs.every((m) => m.atFrame === cmds[0].atFrame && XS_SCALES.includes(m.scale)));
      // Task 3.32: at most 2 nucleon beams, none before the switch on.
      const bm = cmds.filter((m) => m.type === 'emitNucleon');
      assert.ok(bm.length <= 2 && bm.every((m) => m.atFrame >= cmds[0].atFrame));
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

test('LG lines, ledger reads, and the first differing ledger column (task 3.1)', () => {
  const row = Array.from({ length: LEDGER_LEN }, (_, k) => (k === 3 ? 9.06e10 : k * 0.5));
  const lg = (r) => ['LG', 7, ...r.map((x) => (x === Infinity ? 'inf' : String(x)))].join('\t');
  const err = ['A\t7\t0\tH', lg(row), lg([...row.slice(0, 9), Infinity, ...row.slice(10)])].join(
    '\n',
  );
  const cli = cliLedger(err);
  assert.equal(cli.length, 2);
  assert.deepEqual(cli[0], [7, ...row]);
  assert.equal(cli[1][10], Infinity, 'Rust prints inf');
  assert.deepEqual(ledgerRows(7, Float64Array.from(row)), [[7, ...row]]);
  assert.deepEqual(ledgerRows(7, new Float64Array(0)), [], 'an empty read: the layer is off');
  assert.equal(ledgerMismatch(cli, err), null);
  const off = [cli[0], [7, ...row.slice(0, 3), 9.06e10 + 1, ...row.slice(4)]];
  assert.match(
    ledgerMismatch(off, err),
    /^ledger row 1 \(2 vs 2 rows\) rest_mass: 90600000001 ≠ CLI 90600000000$/,
  );
  const legs = { wasm: { comp: [], events: [], ledger: [cli[0]] } };
  const want = /^wasm ledger row 1 \(1 vs 2 rows\)/;
  assert.match(legsCompMismatch({ comp: [], events: [], ledger: cli }, legs), want);
});

test('DE lines, Decay_Log reads, and the first differing decay column (tasks 3.2, 3.6, 3.21)', () => {
  const row = [64, 0, 4, 1, 2, 2, 1, 2, 5, 1, 18.59202, 0, 0, 1, 0, 12.5, 0.0021, 0, -1];
  const de =
    'DE\t64\t0\t4\t1\t2\t2\t1\t2\t5\tbeta-\t1.859202e1\t0e0\t0\t1\t0\t1.25e1\t2.1e-3\t0e0\t-1';
  const err = ['A\t64\t0\tH', de, 'HASH\t00ff'].join('\n');
  assert.deepEqual(cliDecays(err), [row]);
  // A free neutron's decay (task 3.21): slot −1, its particle id last.
  const free =
    'DE\t70\t0\t-1\t0\t1\t1\t0\t414\t9\tbeta-\t7.82347e2\t0e0\t1\t2\t3\t4.1e2\t3e-1\t0e0\t2';
  assert.deepEqual(cliDecays(free)[0].slice(2, 4).concat(cliDecays(free)[0].slice(-1)), [-1, 0, 2]);
  assert.deepEqual(decayRows(Float64Array.from([...row, ...row])), [row, row]);
  assert.deepEqual(decayRows(new Float64Array(0)), [], 'an empty read');
  assert.equal(decayMismatch([row], err), null);
  const off = [[...row.slice(0, 9), 3, ...row.slice(10)]];
  assert.equal(decayMismatch(off, err), 'decay row 0 (1 vs 1 rows) mode: 3 ≠ CLI 1');
  const legs = { wasm: { comp: [], events: [], decays: [] } };
  assert.match(
    legsCompMismatch({ comp: [], events: [], decays: [row] }, legs),
    /^wasm decays row 0 \(0 vs 1 rows\)/,
  );
  const leg = { comp: [[0, 1, 0, 1, 0, 0]], events: [], rejections: [], decays: off };
  const cli = `A\t1\t0\tH\t0\t0\t0\t0\t0\t0\t0\t1\t0\t1\t0\t1H\t0\n${de}`;
  assert.equal(compMismatch(leg, cli), 'decay row 0 (1 vs 1 rows) mode: 3 ≠ CLI 1');
  assert.match(
    compSummary(leg),
    /, 1 decays \(0 breakup\), 0 particle rows, 0 interactions, 0 captures, 0 track vertices, 0 rays, 0 births, 0 born, 0 photolysis hits, 0 rejected$/,
  );
  const flagged = [...row.slice(0, 12), 256, ...row.slice(13)];
  assert.match(compSummary({ ...leg, decays: [flagged, row] }), /, 2 decays \(1 breakup\), /);
  // Task 3.21: the born atoms against the BORN lines.
  const born = { ...leg, decays: [row], born: [[1, 0]] };
  assert.equal(compMismatch(born, `${cli}\nBORN\t1\t0`), null);
  assert.match(compMismatch(born, cli), /^born atoms: leg \[\[1,0\]\], CLI \[\]$/);
});
