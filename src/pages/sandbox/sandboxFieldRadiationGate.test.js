/**
 * The Radiation Tools' gate (subatomic-expansion task 3.13; Req 1.5, 17.8):
 * open before the first Snapshot and while the layer is on (a pending drawer
 * switch included), closed with the reason while it is off; written into
 * every toolbar only when it changes, and told to the document once per
 * change for the Mode_Chip.
 * **Validates: Requirements 1.5, 17.8**
 */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import {
  LAYER_OFF_WHY,
  RADIATION_GATE_EVENT,
  radiationWhy,
  syncRadiationGate,
} from './sandboxFieldRadiationGate.js';

afterEach(() => {
  bridge.lastSeq = -1;
  SimState.subatomic = false;
});

test('open before the first Snapshot and while the layer is on; the reason while off', () => {
  bridge.lastSeq = -1;
  SimState.subatomic = false;
  assert.equal(radiationWhy(), '', 'no Snapshot yet: no flash of a disabled face');
  bridge.lastSeq = 4;
  assert.equal(radiationWhy(), LAYER_OFF_WHY);
  assert.match(LAYER_OFF_WHY, /Developer drawer/, 'it says where to turn the layer on');
  SimState.subatomic = true;
  assert.equal(radiationWhy(), '');
});

test('the gate is written into every toolbar on a change and told once', () => {
  const tbs = [{ radiationWhy: '' }, { radiationWhy: '' }];
  /** @type {string[]} */
  const told = [];
  const doc = /** @type {any} */ ({
    querySelectorAll: () => tbs,
    dispatchEvent: (/** @type {CustomEvent} */ e) => told.push(`${e.type}:${e.detail.why}`),
  });
  let why = 'off';
  syncRadiationGate(doc, () => why);
  syncRadiationGate(doc, () => why);
  assert.deepEqual(
    tbs.map((t) => t.radiationWhy),
    ['off', 'off'],
  );
  why = '';
  syncRadiationGate(doc, () => why);
  assert.deepEqual(told, [`${RADIATION_GATE_EVENT}:off`, `${RADIATION_GATE_EVENT}:`]);
  assert.deepEqual(
    tbs.map((t) => t.radiationWhy),
    ['', ''],
  );
});
