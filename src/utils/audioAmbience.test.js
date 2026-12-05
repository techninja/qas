/**
 * Temperature_Coupling and the temperature-driven ambience (task 17.3): the
 * level is 0 at 0 K (and for NaN or negative T), non-decreasing and capped; a
 * frame-0 Snapshot has no temperature; the master is fader × level while the
 * coupling is on, the fader alone while off; and the bed, on the ambience
 * submix, is silent at 0 K, denser and brighter hot, quiet paused and reset.
 *
 * **Validates: Requirements 23.15, 23.16**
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
import { BED_RATE } from './audioAmbienceBed.js';
import { createAudioEngine } from './audioEngine.js';
import { AUDIO_DEFAULTS } from './audioPrefs.js';
import { createSnapshotAudio } from './audioSnapshot.js';
import { fakeAudioContext, lastTarget, nodesOf } from './audioTestKit.js';
import { fakeSnapshot } from './audioSnapKit.js';

const FADER = AUDIO_DEFAULTS.master;
const near = (/** @type {number} */ a, /** @type {number} */ b, eps = 1e-3) =>
  assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

/** An enabled engine and its Snapshot reader; `step` sounds a Snapshot 1/60 s after the last. */
function rig(prefs = AUDIO_DEFAULTS) {
  const ctx = /** @type {any} */ (fakeAudioContext());
  const engine = createAudioEngine({ createContext: () => ctx, prefs });
  engine.enable();
  const audio = createSnapshotAudio(engine);
  const atoms = [{ id: 1 }, { id: 2, x: 500 }];
  let frame = 0;
  const step = (/** @type {number} */ temp, extra = {}) => {
    ctx.currentTime += 1 / 60;
    return audio.frame({ ...fakeSnapshot({ frame: ++frame, atoms, temp }), ...extra });
  };
  const run = (/** @type {number} */ n, /** @type {number} */ temp, extra = {}) =>
    Array.from({ length: n }, () => step(temp, extra));
  /** The bed's grains: noise sources into the ambience submix. */
  const grains = () =>
    nodesOf(ctx, 'buffersource').filter(
      (s) => s.outputs[0].outputs[0].outputs[0] === engine.bus.submix.ambience,
    );
  const master = () => lastTarget(engine.bus.master.gain);
  return { ctx, engine, audio, step, run, grains, master };
}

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
  assert.deepEqual([heat(300), heat(1e4)], [couplingLevel(300), 1], 'the bed heat tops out at 1');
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

test('per Snapshot: silent at 0 K; a warm bed on ambience; a hot bed denser and brighter', () => {
  const cold = rig();
  cold.run(30, 0);
  assert.deepEqual([cold.grains().length, cold.master()], [0, 0], 'silent at 0 K');
  const warm = rig();
  assert.equal(warm.step(300).ambient.temp, 300);
  warm.run(59, 300);
  near(warm.master(), FADER * couplingLevel(300), 1e-12);
  const n = warm.grains().length;
  assert.ok(Math.abs(n - BED_RATE * heat(300)) <= 1, `${n} grains in 1 s at 300 K`);
  const hot = rig();
  hot.run(60, 3000);
  near(hot.master(), FADER, 1e-12);
  const band = (/** @type {ReturnType<typeof rig>} */ r) =>
    r.grains().map((s) => s.outputs[0].frequency.calls[0][1]);
  assert.ok(hot.grains().length > n, 'denser');
  assert.ok(Math.min(...band(hot)) > Math.max(...band(warm)), 'brighter');
  const off = rig({ ...AUDIO_DEFAULTS, tempCoupling: false });
  off.run(30, 300);
  assert.equal(off.master(), FADER, 'coupling off: the fader alone');
  assert.ok(off.grains().length > 0, 'the bed still follows T');
});

test('a frame-0 Snapshot keeps the reading; paused Snapshots start no grain; reset fades the bed', () => {
  const r = rig();
  r.run(30, 1000);
  const level = r.master();
  r.ctx.currentTime += 1 / 60;
  r.audio.frame(fakeSnapshot({ frame: 0, atoms: [{ id: 1 }] }));
  assert.equal(r.master(), level, 'no dip to 0 K on a frame-0 Snapshot');
  const before = r.grains().length;
  r.run(30, 1000, { paused: true });
  assert.deepEqual([r.grains().length, r.master()], [before, level], 'paused: no new grain');
  r.run(5, 1000);
  const live = r.grains().filter((s) => s.stops[0] > r.ctx.currentTime + 0.01);
  r.audio.reset();
  assert.ok(live.length > 0 && live.every((s) => s.stops.length === 2), 'reset fades the bed');
  assert.equal(r.step(300).ambient.temp, 300, 'a fresh reading after reset');
});
