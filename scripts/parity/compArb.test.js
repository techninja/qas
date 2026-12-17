/**
 * Composition commands of the parity harness (subatomic-expansion task 1.14,
 * carried over from tasks 1.9 and 1.13): a `tickle` is the CLI Commands_File
 * entry by kernel slot, the Sim_Worker message by atom id and the raw
 * Wasm_Build `wasm_tickle` by slot, a `subatomic` switch passes as is; the
 * replies and rejections of the legs are compared; the generator targets
 * atoms active at load with the six ops and switches the layer before the
 * first op. The `composition.js` readers parse the `qas_sim` output the
 * parity scripts compare, dE bit for bit.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { cliCommand, workerCommand } from './caseCommands.js';
import { wasmApply } from './caseCommandsWasm.js';
import { compReplyMismatch } from './compareComp.js';
import { compositionCommands } from './compArb.js';
import * as cp from './composition.js';

const tickle = { atFrame: 5, type: 'tickle', slot: 9, atom: 4, op: '+p' };
const on = { atFrame: 2, type: 'subatomic', on: true };

test('tickle: CLI and Wasm_Build by slot, worker by id; a switch passes as is', () => {
  assert.deepEqual(cliCommand(tickle), { atFrame: 5, type: 'tickle', slot: 9, op: '+p' });
  assert.deepEqual(workerCommand(tickle, 100), ['tickle', { id: 104, op: '+p' }]);
  assert.deepEqual(cliCommand(on), on);
  assert.deepEqual(workerCommand(on, 100), ['subatomic', { on: true }]);
  const calls = [];
  const w = {
    wasm_tickle: (...a) => (calls.push(['tickle', ...a]), 8),
    wasm_set_subatomic: (v) => calls.push(['layer', v]),
    wasm_get_subatomic: () => true,
  };
  assert.equal(wasmApply(w, tickle), 8);
  assert.equal(wasmApply(w, on), true);
  assert.deepEqual(calls, [
    ['tickle', 9, 2],
    ['layer', true],
  ]);
});

test('the legs agree on replies and rejections, or the first difference is named', () => {
  const cmds = [{ ...tickle, atFrame: 7 }, on, { ...tickle, atFrame: 3, slot: 2, op: '-n' }];
  const wasm = [4, true, 0];
  const cli = [[7, 9, '+p', 'zAboveMax']];
  assert.equal(compReplyMismatch(cmds, wasm, ['zAboveMax', true, 'ok'], cli), null);
  assert.match(compReplyMismatch(cmds, wasm, ['ok', true, 'ok'], cli), /command 0 \(tickle\)/);
  assert.match(compReplyMismatch(cmds, wasm, ['zAboveMax', true, 'ok'], []), /rejected ops/);
  // Codes 8 and 11 (task 11.4) keep their names, though the kernel no longer
  // returns them (task 3.19: an op onto an unbound nucleus is queued).
  const unbound = [11, true, 0];
  const cliU = [[7, 9, '+p', 'unbound']];
  assert.equal(compReplyMismatch(cmds, unbound, ['unbound', true, 'ok'], cliU), null);
  assert.match(compReplyMismatch(cmds, unbound, ['noNuclide', true, 'ok'], cliU), /command 0/);
  // Task 3.17: code 12 is `unboundAnion` on every leg.
  const anion = [12, true, 0];
  const cliA = [[7, 9, '+p', 'unboundAnion']];
  assert.equal(compReplyMismatch(cmds, anion, ['unboundAnion', true, 'ok'], cliA), null);
});

test('the generator targets load atoms with the six ops, the layer on before the first', () => {
  const s = { slots: [0, 1, 2, 5, 6] };
  fc.assert(
    fc.property(fc.integer({ min: 1, max: 300 }).chain((f) => fc.tuple(fc.constant(f), compositionCommands(s, f))), ([f, cmds]) => {
      const ops = cmds.filter((m) => m.type === 'tickle');
      for (const m of cmds) assert.ok(Number.isInteger(m.atFrame) && m.atFrame >= 0 && m.atFrame < f);
      for (const m of ops) {
        assert.equal(m.slot, s.slots[m.atom]);
        assert.ok(['+e', '-e', '+p', '-p', '+n', '-n'].includes(m.op));
      }
      const sw = cmds.filter((m) => m.type === 'subatomic');
      if (sw.length) assert.equal(sw[0].on, true);
      if (sw.length) assert.equal(sw[0].atFrame, Math.min(...ops.map((m) => m.atFrame)));
      assert.ok(sw.length <= 2 && (ops.length || !sw.length));
    }),
  ); // prettier-ignore
});

test('the CLI readers: composition columns, CE lines with dE bit for bit, rejections', () => {
  const a = (f, slot, comp) => `A\t${f}\t${slot}\tH\t1.0\t2.0\t0.0\t0.000\t0.000\t0\t0${comp}`;
  const err = [
    a(1, 0, '\t1\t0\t1\t0\t1H\t0'),
    a(2, 0, '\t2\t1\t1\t1\t3He\t0'),
    a(2, 3, '\t13\t14\t13\t0\t27Al\t1'),
    'CE\t1\t0\t1\t0\t1\t2\t1\t1\tuser\t-5.30047812345e8',
    // H − e books IE(H) = 13.598434599702 eV (task 3.17; it was NaN before).
    'CE\t1\t3\t1\t0\t1\t1\t0\t0\tuser\t1.3120494786643467e3',
    'CE\t1\t4\t1\t0\t1\t1\t0\t0\tuser\tNaN',
    '[tickle] frame 1 slot 2 -p: zBelowOne',
    '[tickle] frame 2 slot 4 -n: nNegative',
    '[tickle] frame 2 slot 6 +e: unboundAnion',
  ].join('\n');
  assert.deepEqual(cp.cliComposition(err), [
    [0, 2, 1, 1, 1, 0],
    [3, 13, 14, 13, 0, 1],
  ]);
  const ev = cp.cliEvents(err);
  assert.deepEqual(ev[0], [1, 0, 1, 0, 1, 2, 1, 1, 0, -530047812.345]);
  assert.equal(
    ev[1][9],
    13.598434599702 * 96.48533212,
    'the electron-op dE reads back bit for bit',
  );
  assert.ok(Number.isNaN(ev[2][9]), 'a NaN still reads (the reader is not limited to finite dE)');
  assert.deepEqual(cp.cliRejections(err), [
    [1, 2, '-p', 'zBelowOne'],
    [2, 4, '-n', 'nNegative'],
    [2, 6, '+e', 'unboundAnion'],
  ]);
  assert.deepEqual(cp.cliComposition(a(1, 0, '')), [], 'layer off: no columns');
  // Bitwise: NaN equals NaN, −0 differs from 0; the JSON hand-off keeps both.
  assert.ok(cp.sameRows([[NaN, 1]], [[NaN, 1]]));
  assert.ok(!cp.sameRows([[-0]], [[0]]));
  const rows = [[-0, NaN, -530047812.345]];
  assert.ok(cp.sameRows(cp.decodeRows(JSON.parse(JSON.stringify(cp.encodeRows(rows)))), rows));
  assert.deepEqual(cp.compRows([2, 1, 1, 1, 9, 13, 14, 13, 0, 17], [4, 7]), [
    [4, 2, 1, 1, 1, 1],
    [7, 13, 14, 13, 0, 1],
  ]);
});

test('the op script stays inside the run and the atom count', () => {
  for (const [frames, n] of [
    [1, 7],
    [300, 7],
    [600, 3],
  ]) {
    const s = cp.tickleScript(frames, n);
    assert.equal(s.length, 14);
    for (const t of s)
      assert.ok(t.atFrame >= 0 && t.atFrame < frames && t.slot < n, `${frames} ${n}`);
    assert.deepEqual(cp.cliCompArgs(s).slice(0, 5), [
      '--atoms',
      '--events',
      '--ledger',
      '--tickle',
      `${s[0].atFrame}:${s[0].slot}:+n`,
    ]);
  }
  assert.deepEqual(
    cp.tickleScript(300, 7).map((t) => `${t.atFrame}:${t.slot}:${t.op}`),
    [
      // Task 3.19: ⁴H, then ⁵H, on the ³H (before it decays at frame 59), and ²He on an H.
      '9:4:+n',
      '18:5:+n',
      '28:4:+n',
      '28:4:+n',
      '37:3:+p',
      '46:2:+p',
      // Task 3.9: Cl⁻ − p is S²⁻, which sheds an electron at the boundary.
      '65:6:-p',
      '75:0:+n',
      '112:5:+e',
      '150:6:-e',
      '187:4:+p',
      '225:1:-e',
      '262:0:-n',
      '262:2:-p',
    ],
  );
});
