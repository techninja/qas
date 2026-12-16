/**
 * The Radiation_Channel's page wiring (subatomic-expansion tasks 13.10,
 * 13.12; design Component 21) over the fake AudioContext and a recording sim
 * client: after the first, each Radiation_Delivery (`notifyTrackDelivery`)
 * sounds one voice per Particle_Birth on the radiation channel, in the
 * Snapshot reader's key; the first delivery after an enable, a scene load or
 * a reset (a new epoch) plays nothing and fades what sounds; with the
 * Subatomic_Layer off or audio off nothing sounds, and with audio off no
 * engine and no AudioContext is made; the voices follow the master fader,
 * the Calm_Preset cap and Reset mix through the channel; and the audio posts
 * no Command.
 *
 * **Validates: Requirements 36.2, 36.5, 37.5, 37.6, 37.7**
 */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { notifyTrackDelivery } from '#sim/snapshotTick.js';
import { createAudioEngine } from '#utils/audioEngine.js';
import { createAudioMixer } from '#utils/audioMixer.js';
import { audioEngine } from '#utils/audioSynth.js';
import { fakeAudioContext, lastTarget, nodesOf } from '#utils/audioTestKit.js';
import { freqToNote } from '#utils/audioScale.js';
import { STEAL_FADE } from '#utils/audioTone.js';
import { bindRadiationAudio, radiationAudioStats } from './sandboxAudioRadiation.js';

let unbind = () => {};
afterEach(() => {
  unbind();
  bridge.client = null;
});

/** A Radiation_Delivery of `n` 661.657 keV photon births (ids from `id0`) in `epoch`. */
const gammas = (/** @type {number} */ n, id0 = 1, epoch = 1) =>
  /** @type {any} */ ({
    epoch,
    births: Float64Array.from({ length: 6 * n }, (_, i) => [id0 + Math.floor(i / 6), 0, 661.657, 1000, 600, 0][i % 6]), // prettier-ignore
    nBirths: n,
    photonRays: null,
    nPhotonRays: 0,
  });

/** A recording client and the binding over an enabled engine on the fake context. */
function setup(state = { audio: true, layer: true, starts: 0 }, key = 'C') {
  const posted = /** @type {any[]} */ ([]);
  bridge.client = createSimClient({ post: (m) => posted.push(m), on: () => {} }, { shared: false });
  const ctx = /** @type {any} */ (fakeAudioContext());
  const engine = createAudioEngine({ createContext: () => ctx, softStart: 0 });
  engine.enable();
  let made = 0;
  unbind = bindRadiationAudio({
    ...{ engine: () => (made++, engine), on: () => state.audio, layer: () => state.layer },
    ...{ view: () => null, consonance: () => ({ scale: 'pentatonic', key }) },
    starts: () => state.starts ?? 0,
  });
  const pings = () => nodesOf(ctx, 'oscillator');
  return { state, posted, ctx, engine, pings, made: () => made };
}

test('after the first, each delivery sounds one voice per birth on the radiation channel, in the key; no Command', () => {
  const { pings, engine, posted } = setup();
  notifyTrackDelivery(gammas(4));
  assert.equal(pings().length, 0, 'the first delivery plays nothing');
  notifyTrackDelivery(gammas(2, 5));
  notifyTrackDelivery(gammas(1, 7));
  notifyTrackDelivery({ ...gammas(0), trackVerts: new Float64Array(6) });
  assert.equal(pings().length, 3, 'three births, three pings');
  const feeds = (/** @type {any} */ n) => n === engine.bus.channel.radiation || n.outputs.some(feeds); // prettier-ignore
  assert.ok(pings().every(feeds));
  assert.deepEqual(pings().map((o) => Math.round(freqToNote(o.frequency.calls[0][1]))), [86, 86, 86], 'D6'); // prettier-ignore
  assert.deepEqual([radiationAudioStats()?.births, radiationAudioStats()?.voices], [3, 3]);
  assert.deepEqual(posted, [], 'no Command');
  unbind();
  const inE = setup(undefined, 'E');
  notifyTrackDelivery(gammas(1));
  notifyTrackDelivery(gammas(1, 2));
  assert.equal(Math.round(freqToNote(inE.pings()[0].frequency.calls[0][1])), 85, 'C♯6 in E');
});

test('the first delivery after an enable, a load or a reset, or with audio seen off, plays nothing and fades what sounds', () => {
  const s = setup();
  const played = () => s.pings().length;
  notifyTrackDelivery(gammas(1));
  notifyTrackDelivery(gammas(1, 2));
  assert.equal(played(), 1);
  s.state.starts = 1; // the Toolbar toggle's enable (`audioStarts`)
  notifyTrackDelivery(gammas(2, 3));
  assert.equal(played(), 1, 'after the enable: nothing');
  assert.deepEqual(s.pings()[0].stops.at(-1), STEAL_FADE + 0.005, 'and the sounding ping faded');
  notifyTrackDelivery(gammas(1, 5));
  assert.equal(played(), 2);
  notifyTrackDelivery(gammas(3, 1, 2)); // a load or a reset: the worker's next epoch
  assert.equal(played(), 2, 'a new epoch: nothing');
  notifyTrackDelivery(gammas(1, 4, 2));
  assert.equal(played(), 3);
  s.state.audio = false;
  notifyTrackDelivery(gammas(2, 5, 2));
  s.state.audio = true;
  notifyTrackDelivery(gammas(2, 7, 2));
  assert.equal(played(), 3, 'audio off, then on: nothing for both');
  notifyTrackDelivery(gammas(1, 9, 2));
  assert.deepEqual([played(), s.posted], [4, []]);
});

test('layer off or audio off: no voice; with audio off no engine and no AudioContext', () => {
  const s = setup();
  s.state.layer = false;
  notifyTrackDelivery(gammas(2));
  s.state.layer = true;
  notifyTrackDelivery(gammas(1, 3));
  notifyTrackDelivery(gammas(1, 4));
  s.state.audio = false;
  notifyTrackDelivery(gammas(3, 5));
  assert.equal(s.pings().length, 1, 'only the layer-on, audio-on birth after the first');
  unbind();
  const off = setup({ audio: false, layer: true, starts: 0 });
  for (let i = 0; i < 3; i++) notifyTrackDelivery(gammas(4, 1 + 4 * i));
  assert.deepEqual([off.pings().length, off.made(), off.posted], [0, 0, []]);
  unbind();
  unbind = bindRadiationAudio({ on: () => false, layer: () => true }); // the page's own engine
  for (let i = 0; i < 3; i++) notifyTrackDelivery(gammas(4, 1 + 4 * i));
  assert.equal(audioEngine().context, null, 'no AudioContext');
});

test('the voices follow the master fader, the Calm_Preset cap and Reset mix through the radiation channel', () => {
  const s = setup();
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const mixer = createAudioMixer({ engine: s.engine, storage });
  const gain = (/** @type {string} */ n) => lastTarget(s.engine.bus.channel[n].gain);
  notifyTrackDelivery(gammas(1));
  notifyTrackDelivery(gammas(2, 2));
  const into = s.pings().map((o) => o.outputs[0].outputs[0]);
  assert.ok(into.every((n) => n === s.engine.bus.channel.radiation), 'each ping into the channel gain'); // prettier-ignore
  mixer.set({ preset: true });
  assert.deepEqual([s.engine.levels().radiation, gain('radiation')], [0.3, 0.3], 'Calm caps it');
  mixer.set({ preset: false, radiation: 0.8, mutes: { radiation: true } });
  assert.equal(gain('radiation'), 0, 'muted');
  mixer.reset();
  assert.deepEqual([s.engine.levels().radiation, gain('radiation')], [0.5, 0.5], 'Reset mix');
  mixer.set({ master: 0.4 });
  assert.equal(lastTarget(s.engine.bus.master.gain), 0.4, 'the master fader');
  notifyTrackDelivery(gammas(1, 4));
  assert.deepEqual([s.pings().length, s.posted], [3, []]);
});
