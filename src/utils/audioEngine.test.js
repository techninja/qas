/**
 * Audio_Engine core (task 17.1) over the fake AudioContext: off by default,
 * no AudioContext before the enable gesture, the graph built once on the
 * first enable, the master level, mute, and disable, the Voice_Budget cap
 * with stealing, the events submix following base/√N, and each voice on its
 * Mixer_Channel (task 26.6; the channel mutes: audioMixerChannels.test.js).
 *
 * **Validates: Requirements 17.4, 23.1, 23.5, 23.10, 23.13, 23.14, 33.29, 33.32**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAudioEngine } from './audioEngine.js';
import { MIX_DEFAULTS } from './audioChannels.js';
import { AUDIO_DEFAULTS } from './audioPrefs.js';
import { VOICE_BUDGET } from './audioVoices.js';
import { fakeAudioContext, lastTarget, nodesOf } from './audioTestKit.js';

/** An engine over a counting fake-context factory. */
function rig(ctxOpts = {}, opts = {}) {
  const made = /** @type {ReturnType<typeof fakeAudioContext>[]} */ ([]);
  const createContext = () => /** @type {any} */ (made[made.push(fakeAudioContext(ctxOpts)) - 1]);
  return { made, engine: createAudioEngine({ createContext, ...opts }) };
}
/** A plain event of energy `energy` (kJ/mol). */
const ev = (energy, bus = 'events') => ({
  bus,
  energy,
  proximity: 0,
  tone: { freq: 440, peak: 0.2, env: {} },
});

test('off by default: no AudioContext, no graph, and nothing plays before the enable gesture', () => {
  const { made, engine } = rig();
  assert.deepEqual([engine.enabled, engine.context, engine.bus], [false, null, null]);
  assert.equal(engine.play(ev(400)), null);
  engine.update();
  engine.setMute(true);
  engine.setLevel('master', 0.2);
  engine.disable();
  assert.equal(made.length, 0, 'no AudioContext before a gesture');
});

test('the first enable creates one context and builds the graph; later enables reuse it', () => {
  const { made, engine } = rig();
  assert.equal(engine.enable(), true);
  assert.equal(made.length, 1);
  const ctx = made[0];
  assert.equal(engine.context, ctx);
  assert.deepEqual([nodesOf(ctx, 'compressor').length, nodesOf(ctx, 'waveshaper').length], [1, 1]);
  assert.equal(lastTarget(engine.bus.master.gain), AUDIO_DEFAULTS.master);
  engine.disable();
  engine.enable();
  assert.equal(made.length, 1, 'still one context');
  assert.equal(nodesOf(ctx, 'compressor').length, 1, 'the graph is built once');
});

test('enable resumes a suspended context; no Web Audio leaves audio off', async () => {
  const { made, engine } = rig({ state: 'suspended' });
  engine.enable();
  await Promise.resolve();
  assert.deepEqual([made[0].resumes, made[0].state], [1, 'running']);
  engine.enable();
  assert.equal(made[0].resumes, 1, 'a running context is not resumed again');
  const none = createAudioEngine({ createContext: () => null });
  assert.deepEqual([none.enable(), none.enabled, none.play(ev(400))], [false, false, null]);
});

test('mute, the master fader, and disable drive the master gain; levels are clamped', () => {
  const { engine } = rig({}, { prefs: { ...AUDIO_DEFAULTS, master: 0.6, enabled: true } });
  assert.equal(engine.enabled, false, 'a stored enable flag is ignored');
  engine.enable();
  const g = engine.bus.master.gain;
  assert.equal(lastTarget(g), 0.6);
  engine.setMute(true);
  assert.deepEqual([engine.muted, lastTarget(g)], [true, 0]);
  engine.setMute(false);
  engine.setLevel('master', 0.3);
  assert.equal(lastTarget(g), 0.3);
  engine.setLevel('formed', 2);
  engine.setLevel('pad', -1);
  engine.setLevel('bogus', 0.1);
  engine.setLevel('clicks', NaN);
  engine.setLevel('events', 0.1); // a four-fader name is no level now
  const levels = { ...MIX_DEFAULTS, master: 0.3, formed: 1.4, pad: 0 };
  assert.deepEqual(engine.levels(), levels, 'clamped to [0, the fader top]');
  engine.setLevel('master', 2);
  assert.equal(engine.levels().master, 1, 'the master tops out at 1');
  engine.setLevel('master', 0.3);
  engine.disable();
  assert.deepEqual([engine.enabled, lastTarget(g)], [false, 0]);
  assert.equal(engine.play(ev(400)), null, 'nothing plays once disabled');
});

test('a burst never sounds above the Voice_Budget; louder events steal, quieter ones drop', () => {
  const { made, engine } = rig();
  engine.enable();
  const ctx = made[0];
  for (let i = 1; i <= 12; i++) {
    assert.ok(engine.play(ev(100 * i)), `event ${i} sounds`);
    assert.ok(engine.pool.count() <= VOICE_BUDGET);
  }
  const oscs = nodesOf(ctx, 'oscillator');
  assert.equal(oscs.length, 12);
  // The four lowest-energy voices were stolen: each got a quick fade and an early stop.
  for (const [i, o] of oscs.entries())
    assert.equal(o.stops.length, i < 4 ? 2 : 1, `voice ${i + 1}`);
  assert.equal(engine.play(ev(50)), null, 'below every sounding voice: dropped');
  assert.equal(nodesOf(ctx, 'oscillator').length, 12, 'a dropped event builds no node');
  engine.disable();
  assert.equal(engine.pool.count(), 0);
  assert.ok(
    oscs.slice(4).every((o) => o.stops.length === 2),
    'disable fades every voice',
  );
});

test('each event submix follows base/√N of its sounding voices, and recovers as they end', () => {
  const { made, engine } = rig();
  engine.enable();
  const { events, collisions } = engine.bus.submix;
  const { formed, broken, clicks } = engine.bus.channel;
  for (let i = 0; i < 3; i++) engine.play(ev(300));
  engine.play({ ...ev(300), channel: 'broken' });
  engine.play(ev(300, 'collisions'));
  assert.equal(lastTarget(events.gain), 1 / 2);
  assert.equal(lastTarget(collisions.gain), 1);
  // Each voice feeds its Mixer_Channel (its submix's default without one), each into its submix.
  const amps = nodesOf(made[0], 'oscillator').map((o) => o.outputs[0]);
  assert.deepEqual(
    amps.map((a) => a.outputs[0]),
    [formed, formed, formed, broken, clicks],
  );
  assert.deepEqual(
    [formed, broken, clicks].map((c) => c.outputs[0]),
    [events, events, collisions],
  );
  assert.equal(lastTarget(formed.gain), AUDIO_DEFAULTS.formed, 'the channel carries the fader');
  made[0].currentTime = 5;
  engine.update();
  assert.equal(engine.pool.count(), 0);
  assert.equal(lastTarget(events.gain), 1);
});
