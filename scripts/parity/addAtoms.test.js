/**
 * Unit tests of the Z_Placement parity case commands (subatomic-expansion
 * task 13.3, Req 41.8): an `addAtom` case command is the Commands_File entry
 * as is, the worker `addAtomZ` by its placed id and `wasm_add_atom_z` with
 * the CLI defaults; the `[add]` lines read back; the reply check catches a
 * differing worker reply or CLI line; and the generator keeps to its notes
 * (Z 1–118, N omitted or a bound listed N of Z, q −1 to +2, in the box).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { cliCommand, workerCommand } from './caseCommands.js';
import { wasmApply } from './caseCommandsWasm.js';
import { PLACED_ID_BASE, addReplyMismatch, cliAdds, placedSlots, zReply } from './addAtoms.js';
import { BOUND_N, addAtoms } from './addAtomArb.js';

const OG = { atFrame: 3, type: 'addAtom', protons: 118, neutrons: 176, x: 900, y: 600, z: 0, atom: 0 }; // prettier-ignore
const XE = { atFrame: 1, type: 'addAtom', protons: 54, x: 10, y: 20, z: 5, vx: 1, vy: 0, vz: 0, charge: 1, tEff: 600, atom: 1 }; // prettier-ignore

test('an addAtom case command on the three legs', () => {
  const { atom, ...entry } = OG;
  assert.deepEqual(JSON.parse(JSON.stringify(cliCommand(OG))), entry, 'the Commands_File entry');
  const { atFrame, type, ...args } = entry;
  assert.deepEqual(workerCommand(OG, 100), ['addAtomZ', { ...args, id: PLACED_ID_BASE }]);
  assert.deepEqual(workerCommand(XE, 100)[1].id, PLACED_ID_BASE + 1);
  /** @type {number[][]} */
  const calls = [];
  const w = { wasm_add_atom_z: (/** @type {number[]} */ ...a) => (calls.push(a), 7) };
  assert.equal(wasmApply(w, OG), 7);
  wasmApply(w, XE);
  assert.deepEqual(calls, [
    [900, 600, 0, 0, 0, 0, 118, 176, 0, 298],
    [10, 20, 5, 1, 0, 0, 54, -1, 1, 600],
  ]);
});

test('the [add] lines, the worker replies and the placed slots', () => {
  const err = [
    'HASH\t00',
    '[add] frame=1 slot=8 z=54 n=-1 q=1 code=0',
    '[add] frame=3 slot=-1 z=118 n=176 q=0 code=13',
    '[tickle] frame 3 slot 2 +e: unboundAnion',
  ].join('\n');
  const adds = cliAdds(err);
  assert.deepEqual(adds, [
    [1, 8, 54, -1, 1, 0],
    [3, -1, 118, 176, 0, 13],
  ]);
  assert.deepEqual([zReply(8), zReply(-13)], [{ slot: 8, code: 0 }, { slot: -1, code: 13 }]); // prettier-ignore
  const cmds = [OG, XE];
  const wasm = [-13, 8];
  const worker = [zReply(-13), zReply(8)];
  assert.equal(addReplyMismatch(cmds, wasm, worker, adds), null);
  assert.match(addReplyMismatch(cmds, wasm, [zReply(-13), zReply(9)], adds) ?? '', /command 1/);
  assert.match(addReplyMismatch(cmds, wasm, worker, adds.slice(1)) ?? '', /\[add\] lines/);
  assert.deepEqual([...placedSlots(cmds, worker)], [[PLACED_ID_BASE + 1, 8]]);
});

test('the generator keeps Z, N, q and the point to its notes', () => {
  assert.deepEqual(
    [BOUND_N[1], BOUND_N[2].slice(0, 2)],
    [
      [0, 1, 2],
      [1, 2],
    ],
    '¹H ²H ³H; ³He ⁴He',
  );
  assert.ok(BOUND_N[118].includes(176) && BOUND_N.slice(1).every((ns) => ns.length > 0));
  const s = { box: [2000, 1200] };
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 300 }).chain((f) => fc.tuple(fc.constant(f), addAtoms(s, f))),
      ([f, cmds]) => {
        // prettier-ignore
        assert.ok(cmds.length <= 2);
        cmds.forEach((m, i) => {
          assert.equal(m.atom, i);
          assert.ok(Number.isInteger(m.atFrame) && m.atFrame >= 0 && m.atFrame < f);
          assert.ok(Number.isInteger(m.protons) && m.protons >= 1 && m.protons <= 118);
          assert.ok(m.neutrons === undefined || BOUND_N[m.protons].includes(m.neutrons));
          assert.ok(Number.isInteger(m.charge) && m.charge >= -1 && m.charge <= 2);
          assert.ok(m.x >= 0 && m.x <= 2000 && m.y >= 0 && m.y <= 1200 && Math.abs(m.z) <= 100);
          assert.ok(m.vx === undefined || [m.vx, m.vy, m.vz].every((v) => Math.abs(v) <= 1));
        });
      },
    ),
    { numRuns: 200 },
  );
});
