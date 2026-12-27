/**
 * The Geiger_Channel's page wiring (subatomic-expansion task 3.14; design
 * Component 11) over the fake AudioContext and a recording sim client: the
 * Geiger_Counter's count (`countGeiger` on a Track_Delivery, then
 * `onGeigerHit`) feeds one tick per counted particle into the geiger
 * channel; with the Subatomic_Layer off or audio off nothing sounds (and
 * with audio off no engine is made), while the count goes on; and the audio
 * posts no Command.
 *
 * **Validates: Requirements 19.2, 19.4**
 */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { RAY_STRIDE } from '#sim/simProtocolTracks.js';
import { createAudioEngine } from '#utils/audioEngine.js';
import { fakeAudioContext, nodesOf } from '#utils/audioTestKit.js';
import {
  countGeiger,
  geigerReading,
  placeGeiger,
  removeGeiger,
} from './sandboxFieldRadiationGeiger.js';
import { bindGeigerAudio, geigerAudioStats } from './sandboxAudioGeiger.js';

const BOX = [2000, 1200, 0];
let unbind = () => {};
afterEach(() => {
  unbind();
  removeGeiger();
  bridge.client = null;
});

/** A Track_Delivery of `n` 662 keV Photon_Rays through the detector at (1000, 600). */
function rays(/** @type {number} */ n, /** @type {number} */ frame) {
  const R = new Float64Array(n * RAY_STRIDE);
  for (let k = 0; k < n; k++) R.set([800, 600, 0, 1200, 600, 0, 661657, 0], k * RAY_STRIDE);
  const none = { trackVerts: null, nTrackVerts: 0, particles: new Float64Array(0), nParticles: 0 };
  return /** @type {any} */ ({ frame, photonRays: R, nPhotonRays: n, ...none });
}

/** The detector, a recording client, and the binding over an enabled engine. */
function setup(state = { audio: true, layer: true }) {
  const posted = /** @type {any[]} */ ([]);
  bridge.client = createSimClient({ post: (m) => posted.push(m), on: () => {} }, { shared: false });
  const ctx = fakeAudioContext();
  const engine = createAudioEngine({ createContext: () => /** @type {any} */ (ctx), softStart: 0 });
  engine.enable();
  let made = 0;
  const deps = { engine: () => (made++, engine), on: () => state.audio, layer: () => state.layer };
  unbind = bindGeigerAudio(deps);
  placeGeiger({ x: 1000, y: 600, z: 0 }, BOX);
  const ticks = () => nodesOf(ctx, 'buffersource');
  const deliver = (/** @type {number} */ n, /** @type {number} */ f) => {
    ctx.currentTime = f / 60;
    return countGeiger(rays(n, f));
  };
  return { state, posted, engine, ticks, deliver, made: () => made };
}

test('the count feeds one tick per counted particle, on the geiger channel', () => {
  const { deliver, ticks, engine, posted } = setup();
  assert.deepEqual([deliver(1, 10), deliver(3, 40), deliver(2, 41)], [1, 3, 2], 'counted');
  assert.equal(ticks().length, 6, 'six particles, six ticks');
  const feeds = (/** @type {any} */ n) => n === engine.bus.channel.geiger || n.outputs.some(feeds);
  assert.ok(ticks().every(feeds));
  assert.deepEqual(geigerAudioStats(), { hits: 6, ticks: 6, thinned: 0, dropped: 0 });
  assert.equal(geigerReading(41).total, 6);
  assert.deepEqual(posted, [], 'no Command');
});

test('layer off or audio off: no tick (and no engine with audio off); the count goes on', () => {
  const s = setup();
  s.state.layer = false;
  assert.equal(s.deliver(2, 10), 2);
  s.state.layer = true;
  s.deliver(1, 20);
  s.state.audio = false;
  s.deliver(3, 30);
  assert.deepEqual(
    [s.ticks().length, geigerReading(30).total],
    [1, 6],
    'only the layer-on, audio-on hit',
  );
  unbind();
  removeGeiger();
  const off = setup({ audio: false, layer: true });
  off.deliver(4, 10);
  assert.deepEqual([off.ticks().length, off.made(), off.posted], [0, 0, []]);
});
