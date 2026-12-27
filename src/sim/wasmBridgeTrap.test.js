/**
 * Page bridge Trap commands: `wasmSetTrap` (single and group) and
 * `wasmClearTrap` post one frame-boundary `trap` message addressed by atom
 * id through the Sim_Worker client, and reject invalid arguments without
 * posting anything.
 * **Validates: Requirements 12.3, 12.4**
 */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { MAX_TRAPS, wasmClearTrap, wasmSetTrap } from '#sim/wasmBridgeCommands.js';

/** A real simClient over a port that records every posted message. */
function attachClient() {
  /** @type {any[]} */
  const posted = [];
  const port = { post: (/** @type {any} */ m) => posted.push(structuredClone(m)), on: () => {} };
  bridge.client = createSimClient(port, { shared: false });
  return posted;
}

afterEach(() => {
  bridge.client = null;
});

test('single trap posts { trapId, id, k, cap, x, y } by atom id', () => {
  const posted = attachClient();
  assert.equal(wasmSetTrap(3, 42, 0.5, 1.5, 1200, -800), true);
  assert.deepEqual(posted, [
    { type: 'trap', seq: 1, trapId: 3, id: 42, k: 0.5, cap: 1.5, x: 1200, y: -800 },
  ]);
  assert.ok(!('ids' in posted[0]));
});

test('group trap posts the molecule atom ids as `ids` (a copy)', () => {
  const posted = attachClient();
  const ids = [7, 8, 9];
  assert.equal(wasmSetTrap(MAX_TRAPS - 1, ids, 0.2, 3, 300, 900), true);
  ids.push(10);
  assert.deepEqual(posted, [
    { type: 'trap', seq: 1, trapId: 15, ids: [7, 8, 9], k: 0.2, cap: 3, x: 300, y: 900 },
  ]);
  assert.ok(!('id' in posted[0]));
});

test('clear posts { trapId, id: -1 }, the worker form of a negative slot', () => {
  const posted = attachClient();
  assert.equal(wasmClearTrap(0), true);
  assert.equal(wasmClearTrap(15), true);
  assert.deepEqual(posted, [
    { type: 'trap', seq: 1, trapId: 0, id: -1 },
    { type: 'trap', seq: 2, trapId: 15, id: -1 },
  ]);
});

test('updating a trap re-sends the same trapId with the new target', () => {
  const posted = attachClient();
  wasmSetTrap(2, 5, 0.5, 1.5, 100, 100);
  wasmSetTrap(2, 5, 0.5, 1.5, 140, 90);
  wasmClearTrap(2);
  assert.deepEqual(
    posted.map((m) => [m.seq, m.trapId, m.id, m.x, m.y]),
    [
      [1, 2, 5, 100, 100],
      [2, 2, 5, 140, 90],
      [3, 2, -1, undefined, undefined],
    ],
  );
});

test('trapId must be an integer in 0..15', () => {
  const posted = attachClient();
  for (const bad of [-1, 16, 1.5, NaN, Infinity, '3', null, undefined]) {
    assert.throws(() => wasmSetTrap(/** @type {any} */ (bad), 1, 0.5, 1.5, 0, 0), RangeError);
    assert.throws(() => wasmClearTrap(/** @type {any} */ (bad)), RangeError);
  }
  assert.deepEqual(posted, []);
});

test('k, cap, and the target must be finite numbers (k, cap ≥ 0)', () => {
  const posted = attachClient();
  const ok = [0, 1, 0.5, 1.5, 10, 20];
  const nonFinite = [NaN, Infinity, -Infinity, '1', null, undefined];
  for (const i of [2, 3, 4, 5]) {
    for (const bad of nonFinite) {
      /** @type {any[]} */
      const args = ok.slice();
      args[i] = bad;
      assert.throws(() => wasmSetTrap.apply(null, args), RangeError);
    }
  }
  assert.throws(() => wasmSetTrap(0, 1, -0.1, 1.5, 0, 0), RangeError);
  assert.throws(() => wasmSetTrap(0, 1, 0.5, -1, 0, 0), RangeError);
  assert.deepEqual(posted, []);
  // Zero spring and zero cap are valid (a trap that pulls with no force).
  assert.equal(wasmSetTrap(0, 1, 0, 0, -5, -5), true);
  assert.equal(posted.length, 1);
});

test('the optional damping c, vx, vy rides on the message; absent ones are 0 (Req 12.7)', () => {
  const posted = attachClient();
  assert.equal(wasmSetTrap(1, 4, 0.16, 30, 10, 20, 0.8, 6, -3), true);
  assert.equal(wasmSetTrap(2, [5, 6], 0.16, 30, 10, 20, 3.4), true);
  assert.equal(wasmSetTrap(3, 4, 0.16, 30, 10, 20, undefined, 2), true);
  const H = { k: 0.16, cap: 30, x: 10, y: 20 };
  assert.deepEqual(posted, [
    { type: 'trap', seq: 1, trapId: 1, id: 4, ...H, c: 0.8, vx: 6, vy: -3 },
    { type: 'trap', seq: 2, trapId: 2, ids: [5, 6], ...H, c: 3.4, vx: 0, vy: 0 },
    { type: 'trap', seq: 3, trapId: 3, id: 4, ...H, c: 0, vx: 2, vy: 0 },
  ]);
  for (const bad of [
    [-0.1],
    [NaN],
    [Infinity],
    ['1'],
    [null],
    [1, NaN],
    [1, 0, Infinity],
    [1, '2'],
  ]) {
    assert.throws(
      () => wasmSetTrap(0, 1, 0.5, 1.5, 0, 0, .../** @type {any[]} */ (bad)),
      RangeError,
    );
  }
  assert.equal(posted.length, 3, 'an invalid damping posts nothing');
});

test('target must be an atom id or a non-empty list of atom ids', () => {
  const posted = attachClient();
  for (const bad of [-1, 1.5, NaN, '4', null, undefined, [], [1, -2], [1, 2.5], ['3']]) {
    assert.throws(() => wasmSetTrap(0, /** @type {any} */ (bad), 0.5, 1.5, 0, 0), RangeError);
  }
  assert.deepEqual(posted, []);
});

test('before the worker starts: valid calls post nothing and return false', () => {
  assert.equal(bridge.client, null);
  assert.equal(wasmSetTrap(0, 1, 0.5, 1.5, 0, 0), false);
  assert.equal(wasmSetTrap(0, [1, 2], 0.5, 1.5, 0, 0), false);
  assert.equal(wasmClearTrap(0), false);
  assert.throws(() => wasmClearTrap(16), RangeError);
});
