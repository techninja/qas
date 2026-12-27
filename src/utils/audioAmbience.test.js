/**
 * Temperature_Coupling (task 17.3, unchanged at 26.2): the level is 0 at 0 K
 * (and for NaN or negative T), non-decreasing and capped; a frame-0 Snapshot
 * has no temperature; the master is fader × level while the coupling is on,
 * the fader alone while off. The pad it drives: `audioAmbiencePad.test.js`.
 *
 * **Validates: Requirements 23.16, 33.4**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COUPLING,
  TEMP_SMOOTH,
  TEMP_TOP,
  couplingLevel,
  heat,
  smoothTemp,
  snapTemperature,
} from './audioAmbience.js';
import { FADER, near, rig } from './audioAmbienceKit.js';
import { AUDIO_DEFAULTS } from './audioPrefs.js';
import { lastTarget } from './audioTestKit.js';
import { fakeSnapshot } from './audioSnapKit.js';

test('the coupling level is 0 at 0 K, rises on a log curve, never decreases, and is capped', () => {
  assert.equal(couplingLevel(0), 0);
  for (const T of [NaN, -1, -Infinity, undefined])
    assert.equal(couplingLevel(/** @type {any} */ (T)), 0, `${T}`);
  near(couplingLevel(300), 0.473);
  near(couplingLevel(1000), 0.741);
  near(couplingLevel(TEMP_TOP), COUPLING.cap, 1e-12);
  assert.deepEqual([couplingLevel(1e4), couplingLevel(Infinity)], [COUPLING.cap, COUPLING.cap]);
  let prev = 0;
  for (let T = 0; T <= 2e4; T += 3.7) {
    const l = couplingLevel(T);
    assert.ok(l >= prev && l <= COUPLING.cap, `T ${T}`);
    prev = l;
  }
  const calm = { ...COUPLING, cap: 0.5 };
  assert.deepEqual([couplingLevel(0, calm), couplingLevel(1e4, calm)], [0, 0.5]);
  assert.deepEqual([heat(300), heat(1e4)], [couplingLevel(300), 1], 'the pad heat tops out at 1');
});

test('the Snapshot temperature is OBS.T from frame 1 on, smoothed; a frame-0 Snapshot has none', () => {
  for (const s of [fakeSnapshot({ frame: 0, temp: 300 }), fakeSnapshot({ temp: NaN }), undefined])
    assert.ok(Number.isNaN(snapTemperature(s)));
  assert.equal(snapTemperature(fakeSnapshot({ temp: 300 })), 300);
  assert.equal(snapTemperature(fakeSnapshot({ temp: -4 })), 0);
  assert.equal(smoothTemp(NaN, 300), 300, 'the first reading as it is');
  assert.equal(smoothTemp(300, NaN, 0.1), 300, 'no reading keeps the last');
  assert.equal(smoothTemp(300, 3000), 300, 'no dt keeps the last');
  near(smoothTemp(300, 3000, TEMP_SMOOTH), 300 + 2700 * (1 - Math.exp(-1)), 1e-9);
  let T = 300;
  for (let i = 0; i < 300; i++) T = smoothTemp(T, 3000, 1 / 60);
  near(T, 3000, 1);
});

test('the engine master is fader × coupling level while on, and the fader alone while off', () => {
  const { engine } = rig();
  const g = engine.bus.master.gain;
  assert.equal(lastTarget(g), FADER, 'no reading yet: the fader alone');
  const at = (/** @type {number} */ level) => (engine.couple(level), lastTarget(g));
  // a level scales the fader; 0 is silent; above 1 is clamped; NaN is the fader alone
  assert.deepEqual([at(0.5), at(0), at(3), at(NaN)], [FADER * 0.5, 0, FADER, FADER]);
  engine.couple(0.25);
  engine.setTempCoupling(false);
  assert.equal(lastTarget(g), FADER, 'coupling off');
  engine.setTempCoupling(true);
  assert.equal(lastTarget(g), FADER * 0.25);
  engine.setMute(true);
  assert.equal(lastTarget(g), 0, 'mute still silences');
  const off = rig({ ...AUDIO_DEFAULTS, tempCoupling: false }).engine;
  off.couple(0.1);
  assert.equal(lastTarget(off.bus.master.gain), FADER, 'a stored coupling-off is honoured');
});
