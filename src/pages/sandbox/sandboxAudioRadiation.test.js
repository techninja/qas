/**
 * The Radiation_Channel's page wiring (subatomic-expansion task 13.10;
 * design Component 21) over the fake AudioContext and a recording sim
 * client: each Radiation_Delivery (`notifyTrackDelivery`) sounds one voice
 * per Particle_Birth on the radiation channel, in the Snapshot reader's key;
 * with the Subatomic_Layer off or audio off nothing sounds (and with audio
 * off no engine is made); a delivery without births makes nothing; and the
 * audio posts no Command.
 *
 * **Validates: Requirements 36.2, 36.5**
 */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { notifyTrackDelivery } from '#sim/snapshotTick.js';
import { createAudioEngine } from '#utils/audioEngine.js';
import { fakeAudioContext, nodesOf } from '#utils/audioTestKit.js';
import { freqToNote } from '#utils/audioScale.js';
import { bindRadiationAudio, radiationAudioStats } from './sandboxAudioRadiation.js';

let unbind = () => {};
afterEach(() => {
  unbind();
  bridge.client = null;
});

/** A Radiation_Delivery of `n` 661.657 keV photon births (ids from `id0`). */
const gammas = (/** @type {number} */ n, id0 = 1) => ({
  births: Float64Array.from({ length: 6 * n }, (_, i) => [id0 + Math.floor(i / 6), 0, 661.657, 1000, 600, 0][i % 6]), // prettier-ignore
  nBirths: n,
  photonRays: null,
  nPhotonRays: 0,
});

/** A recording client and the binding over an enabled engine on the fake context. */
function setup(state = { audio: true, layer: true }, key = 'C') {
  const posted = /** @type {any[]} */ ([]);
  bridge.client = createSimClient({ post: (m) => posted.push(m), on: () => {} }, { shared: false });
  const ctx = /** @type {any} */ (fakeAudioContext());
  const engine = createAudioEngine({ createContext: () => ctx, softStart: 0 });
  engine.enable();
  let made = 0;
  unbind = bindRadiationAudio({
    ...{ engine: () => (made++, engine), on: () => state.audio, layer: () => state.layer },
    ...{ view: () => null, consonance: () => ({ scale: 'pentatonic', key }) },
  });
  const pings = () => nodesOf(ctx, 'oscillator');
  return { state, posted, engine, pings, made: () => made };
}

test('each delivery sounds one voice per birth on the radiation channel, in the key; no Command', () => {
  const { pings, engine, posted } = setup();
  notifyTrackDelivery(/** @type {any} */ (gammas(2)));
  notifyTrackDelivery(/** @type {any} */ (gammas(1, 3)));
  notifyTrackDelivery(/** @type {any} */ ({ ...gammas(0), trackVerts: new Float64Array(6) }));
  assert.equal(pings().length, 3, 'three births, three pings');
  const feeds = (/** @type {any} */ n) => n === engine.bus.channel.radiation || n.outputs.some(feeds); // prettier-ignore
  assert.ok(pings().every(feeds));
  assert.deepEqual(pings().map((o) => Math.round(freqToNote(o.frequency.calls[0][1]))), [86, 86, 86], 'D6'); // prettier-ignore
  assert.deepEqual(radiationAudioStats(), { births: 3, voices: 3, bells: 0, muted: 0, dropped: 0 });
  assert.deepEqual(posted, [], 'no Command');
  unbind();
  const inE = setup(undefined, 'E');
  notifyTrackDelivery(/** @type {any} */ (gammas(1)));
  assert.equal(Math.round(freqToNote(inE.pings()[0].frequency.calls[0][1])), 85, 'C♯6 in E');
});

test('layer off or audio off: no voice (and no engine with audio off)', () => {
  const s = setup();
  s.state.layer = false;
  notifyTrackDelivery(/** @type {any} */ (gammas(2)));
  s.state.layer = true;
  notifyTrackDelivery(/** @type {any} */ (gammas(1)));
  s.state.audio = false;
  notifyTrackDelivery(/** @type {any} */ (gammas(3)));
  assert.equal(s.pings().length, 1, 'only the layer-on, audio-on birth');
  unbind();
  const off = setup({ audio: false, layer: true });
  notifyTrackDelivery(/** @type {any} */ (gammas(4)));
  assert.deepEqual([off.pings().length, off.made(), off.posted], [0, 0, []]);
});
