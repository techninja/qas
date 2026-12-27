/**
 * Unit tests of the parity case commands (canvas-first-ui tasks 5.2, 19.17):
 * one trap or impulse choice becomes the CLI Commands_File entry by kernel
 * slot, the Sim_Worker message by atom id, and the raw Wasm_Build call by
 * slot, a damped trap with its c and target velocity on every leg; the
 * generator keeps to the parity notes (trap id < 16, atoms active at load,
 * finite k and cap ≥ 0 in the tool ranges, targets in the box, damped
 * Force_Hand grabs sometimes, target velocities within the Speed_Cap).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { cliCommand, expectsApplied, workerCommand } from './caseCommands.js';
import { wasmApply } from './caseCommandsWasm.js';
import { CAPS, DAMPING, SPEED_CAP, trapImpulseCommands } from './trapArb.js';

const single = {
  atFrame: 12,
  type: 'trap',
  trapId: 3,
  slot: 7,
  atom: 5,
  k: 0.5,
  cap: 1.5,
  x: 1200,
  y: 800,
};
const group = {
  atFrame: 20,
  type: 'trap',
  trapId: 1,
  slots: [9, 8],
  atoms: [6, 4],
  k: 0.01,
  cap: 0.03,
  x: 3,
  y: 4,
};
const clear = { atFrame: 40, type: 'trap', trapId: 3, slot: -1, atom: -1 };
/** A damped (Force_Hand) group trap: damping c and the target velocity. */
const damped = { ...group, trapId: 2, k: 0.16, cap: 30, c: 0.8, vx: 6, vy: -3 };
const kick = { atFrame: 50, type: 'impulse', slots: [9, 8], atoms: [6, 4], dvx: 10, dvy: -2 };

test('trap and impulse: CLI by kernel slot, worker by atom id', () => {
  assert.deepEqual(cliCommand(single), {
    atFrame: 12,
    type: 'trap',
    trapId: 3,
    slot: 7,
    k: 0.5,
    cap: 1.5,
    tx: 1200,
    ty: 800,
  });
  assert.deepEqual(workerCommand(single, 100), [
    'trap',
    { trapId: 3, id: 105, k: 0.5, cap: 1.5, x: 1200, y: 800 },
  ]);
  assert.deepEqual(cliCommand(group), {
    atFrame: 20,
    type: 'trap',
    trapId: 1,
    slots: [9, 8],
    k: 0.01,
    cap: 0.03,
    tx: 3,
    ty: 4,
  });
  assert.deepEqual(workerCommand(group, 100)[1].ids, [106, 104]);
  assert.deepEqual(cliCommand(clear), { atFrame: 40, type: 'trap', trapId: 3, slot: -1 });
  assert.deepEqual(workerCommand(clear, 100), ['trap', { trapId: 3, id: -1 }]);
  assert.deepEqual(cliCommand(kick), {
    atFrame: 50,
    type: 'impulse',
    slots: [9, 8],
    dvx: 10,
    dvy: -2,
  });
  assert.deepEqual(workerCommand(kick, 1), ['impulse', { dvx: 10, dvy: -2, ids: [7, 5] }]);
  const D = { k: 0.16, cap: 30, tx: 3, ty: 4, c: 0.8, vtx: 6, vty: -3 };
  assert.deepEqual(cliCommand(damped), {
    atFrame: 20,
    type: 'trap',
    trapId: 2,
    slots: [9, 8],
    ...D,
  });
  assert.deepEqual(workerCommand(damped, 100), [
    'trap',
    { trapId: 2, k: 0.16, cap: 30, x: 3, y: 4, c: 0.8, vx: 6, vy: -3, ids: [106, 104] },
  ]);
  const bath = { atFrame: 2, type: 'bath', t: 500, morseScale: 1 };
  assert.equal(cliCommand(bath), bath);
  assert.deepEqual(workerCommand(bath, 1), ['bath', { t: 500, morseScale: 1 }]);
  assert.deepEqual([single, group, clear, kick, bath].map(expectsApplied), [
    true,
    true,
    false,
    true,
    false,
  ]);
});

test('the raw Wasm_Build gets the slots through the worker handler exports', () => {
  const calls = [];
  const rec =
    (name) =>
    (...a) => (calls.push([name, ...a.map((v) => (ArrayBuffer.isView(v) ? [...v] : v))]), true);
  const w = new Proxy({}, { get: (_, name) => rec(name) });
  for (const m of [single, group, clear, kick, damped, { ...damped, slots: undefined, slot: 7 }])
    wasmApply(w, m);
  assert.deepEqual(calls, [
    ['wasm_set_trap', 3, 7, 0.5, 1.5, 1200, 800],
    ['wasm_set_group_trap', 1, [9, 8], 0.01, 0.03, 3, 4],
    ['wasm_clear_trap', 3],
    ['wasm_add_impulse', 9, 10, -2],
    ['wasm_add_impulse', 8, 10, -2],
    ['wasm_set_group_trap', 2, [9, 8], 0.16, 30, 3, 4, 0.8, 6, -3],
    ['wasm_set_trap', 2, 7, 0.16, 30, 3, 4, 0.8, 6, -3],
  ]);
  assert.throws(() => wasmApply(w, { type: 'drag' }), /unknown command drag/);
});

test('generated commands keep to the parity notes', () => {
  // Slots offset from load indices, so a slot/atom mix-up shows.
  const s = {
    slots: [10, 11, 12, 13, 14, 15],
    molecules: [
      [0, 1, 2],
      [3, 4],
    ],
    box: [1800, 1200],
  };
  const inCap = (c) => Object.values(CAPS).some(([lo, hi]) => c >= lo && c <= hi);
  const lists = fc.sample(trapImpulseCommands(s, 30, 4), { numRuns: 300, seed: 1 });
  const all = lists.flat();
  assert.ok(
    all.some((m) => m.slots) && all.some((m) => m.slot >= 0) && all.some((m) => m.slot === -1),
  );
  const sets = all.filter((m) => m.type === 'trap' && m.slot !== -1);
  assert.ok(
    sets.some((m) => m.c !== undefined) && sets.some((m) => m.c === undefined),
    'damped sometimes',
  );
  for (const m of sets.filter((m) => m.c !== undefined)) {
    const [lo, hi] = DAMPING; // log-uniform: 10^log10(hi) may round 1 ulp past hi
    assert.ok(
      m.c >= lo * (1 - 1e-12) && m.c <= hi * (1 + 1e-12) && m.cap >= CAPS.hand[0],
      JSON.stringify(m),
    );
    assert.ok(Math.hypot(m.vx, m.vy) <= SPEED_CAP * (1 + 1e-12), JSON.stringify(m));
  }
  assert.ok(
    sets.every((m) => m.c !== undefined || !('vx' in m)),
    'no velocity without damping',
  );
  for (const m of all) {
    assert.ok(Number.isInteger(m.atFrame) && m.atFrame >= 0 && m.atFrame < 30, JSON.stringify(m));
    const atoms = m.atoms ?? [m.atom];
    if (m.slot === -1) assert.equal(m.atom, -1);
    else
      assert.deepEqual(
        m.slots ?? [m.slot],
        atoms.map((i) => s.slots[i]),
        JSON.stringify(m),
      );
    if (m.type === 'trap') {
      assert.ok(Number.isInteger(m.trapId) && m.trapId >= 0 && m.trapId < 16);
      if (m.slot === -1) continue;
      assert.ok(Number.isFinite(m.k) && m.k >= 0 && inCap(m.cap), JSON.stringify(m));
      assert.ok(m.x >= 0 && m.x <= s.box[0] && m.y >= 0 && m.y <= s.box[1], JSON.stringify(m));
    } else {
      assert.equal(m.type, 'impulse');
      assert.ok(Math.hypot(m.dvx, m.dvy) <= SPEED_CAP * (1 + 1e-12), JSON.stringify(m));
    }
  }
});
