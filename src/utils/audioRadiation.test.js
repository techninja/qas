/**
 * The Radiation_Channel's delivery reader (subatomic-expansion task 13.10;
 * design Component 21, D22) over the fake AudioContext: one voice per
 * Particle_Birth on the `radiation` channel only, in its kind's timbre,
 * outside the Voice_Budget and none while off; a positron's two annihilation
 * photons as one Bell_Pair leaning toward their rays, in place of two pings;
 * no buffer source anywhere; each voice panned and attenuated at its birth
 * point through `audioPan` (muted outside the locality region); the channel's
 * mute, Calm cap and migration; and the Geiger_Channel unchanged beside it.
 * Nothing sends a Command.
 *
 * **Validates: Requirements 36.1, 36.2, 36.3, 36.4, 36.6, 36.7, 36.8**
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { buildView, lastView } from '#sim/renderView.js';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { RAY_FLAG } from '#sim/simProtocolTracks.js';
import { createAudioEngine } from './audioEngine.js';
import { CALM_CAPS, CHANNELS, CHANNEL_NAMES } from './audioChannels.js';
import { AUDIO_DEFAULTS, sanitizeAudioPrefs } from './audioPrefs.js';
import { mixerNext } from './audioMixer.js';
import { PAN_SPREAD, placeEvents } from './audioPan.js';
import { fakeAudioContext, lastTarget, nodesOf } from './audioTestKit.js';
import { CANVAS, resetScene } from './audioPanKit.js';
import * as G from './audioGeiger.js';
import * as R from './audioRadiation.js';
import { bellTone } from './audioRadiationVoice.js';

/** Kernel kind codes (`particles::Kind`). */
const K = { photon: 0, electron: 1, positron: 2, alpha: 3, neutron: 4, proton: 5 };
/** The kernel's annihilation photon energy: M_E_U × U_C2_KEV, as the f64 product. */
const ME = 5.48579909065e-4 * 931494.10242;
/** A Radiation_Delivery of `births` ([id, kind, keV, x, y, z]) and `rays`. */
const delivery = (/** @type {number[][]} */ births, /** @type {number[][]} */ rays = []) => ({
  ...{ frame: 1, births: Float64Array.from(births.flat()), nBirths: births.length },
  ...{ photonRays: Float64Array.from(rays.flat()), nPhotonRays: rays.length },
});
/** One birth of each kind at (x, 800, 0), ids 1–6. */
const SIX = Object.entries({
  alpha: 5485.56,
  electron: 100,
  positron: 200,
  photon: 661.657,
  neutron: 4000,
  proton: 2000,
}) // prettier-ignore
  .map(([k, e], i) => [i + 1, K[k], e, 900 + 100 * i, 800, 0]);
/** The reader's counters at zero (task 13.12 added the texture and budget ones). */
const NONE = { births: 0, voices: 0, bells: 0, textures: 0, absorbed: 0, muted: 0, dropped: 0, stolen: 0, most: 0 }; // prettier-ignore
/** Whether `node` reaches `dest`. @param {any} node @param {any} dest @returns {boolean} */
const feeds = (node, dest) => node === dest || (node.outputs ?? []).some((o) => feeds(o, dest));

/** An engine on the fake context (enabled unless `off`) and its Radiation_Voices. */
function rig({ off = false, view = false } = {}) {
  const ctx = /** @type {any} */ (fakeAudioContext());
  const engine = createAudioEngine({ createContext: () => ctx, softStart: 0 });
  if (!off) engine.enable();
  const audio = R.createRadiationAudio(engine, view ? { view: lastView } : {});
  return { ctx, engine, audio, by: (/** @type {string} */ k) => nodesOf(ctx, k) };
}
beforeEach(() => {
  resetScene();
  buildView(CANVAS);
});

test('one voice per birth, in its timbre, on the radiation channel only; outside the Voice_Budget; none while off', () => {
  const posted = /** @type {any[]} */ ([]);
  bridge.client = createSimClient({ post: (m) => posted.push(m), on: () => {} }, { shared: false });
  try {
    const off = rig({ off: true });
    assert.deepEqual([off.audio.deliver(delivery(SIX)), off.engine.context], [null, null]);
    const r = rig();
    const played = /** @type {any[]} */ (r.audio.deliver(delivery(SIX)));
    assert.deepEqual(played.map((p) => p.candidate.kind), ['alpha', 'electron', 'positron', 'photon', 'neutron', 'proton']); // prettier-ignore
    const types = ['triangle', 'sine', 'sine', 'sine', 'sine', 'triangle'];
    assert.deepEqual(
      played.map((p) => p.voice.osc.type),
      types,
    );
    const chirps = played.filter((p) => p.voice.osc.frequency.calls.some((c) => c[0] === 'exp'));
    assert.deepEqual(
      chirps.map((p) => p.candidate.kind),
      ['electron', 'positron'],
      'e± chirp',
    );
    const { channel } = r.engine.bus;
    for (const o of r.by('oscillator')) {
      assert.ok(feeds(o, channel.radiation), 'on the radiation channel');
      assert.deepEqual(
        CHANNEL_NAMES.filter((c) => c !== 'radiation' && feeds(o, channel[c])),
        [],
      );
    }
    assert.deepEqual([r.by('buffersource').length, r.engine.pool.count()], [0, 0], 'no noise; no bond voice'); // prettier-ignore
    assert.deepEqual(r.audio.stats(), { ...NONE, births: 6, voices: 6, most: 6 });
    assert.deepEqual([r.audio.deliver(delivery([[7, 9, 1, 0, 0, 0]])), r.audio.deliver(null)], [[], []]); // prettier-ignore
  } finally {
    bridge.client = null;
  }
  assert.deepEqual(posted, [], 'no Command');
});

test("a positron's annihilation photons are one Bell_Pair, leaning toward their rays, in place of two pings", () => {
  const P = [1500, 800, 0];
  const ray = (/** @type {number} */ x1) => [...P, x1, 800, 0, ME * 1e3, RAY_FLAG.ANNIHILATION | RAY_FLAG.ESCAPED]; // prettier-ignore
  const pair = [[8, K.photon, ME, ...P], [9, K.photon, ME, ...P]]; // prettier-ignore
  const e = [7, K.positron, 300, 600, 800, 0];
  const r = rig({ view: true });
  const played = /** @type {any[]} */ (
    r.audio.deliver(delivery([e, ...pair], [ray(2400), ray(0)]))
  );
  assert.deepEqual(
    played.map((p) => p.candidate.kind),
    ['positron', 'bell'],
  );
  assert.deepEqual(played[1].candidate.dirs, [
    [1, 0, 0],
    [-1, 0, 0],
  ]);
  const at = placeEvents([{ x: P[0], y: P[1], z: 0, ids: [] }], lastView()).spots.values().next().value; // prettier-ignore
  const pans = r.by('panner').map((p) => p.pan.calls[0][1]);
  assert.ok(pans[0] < 0, 'the positron left of centre');
  const clamp = (/** @type {number} */ v) => Math.min(PAN_SPREAD, Math.max(-PAN_SPREAD, v));
  assert.deepEqual(pans.slice(1), [clamp(at.pan + R.BELL_LEAN), clamp(at.pan - R.BELL_LEAN)]);
  const hz = r.by('oscillator').map((o) => o.frequency.calls[0][1]);
  const bell = bellTone().freq;
  assert.deepEqual(hz.slice(1), [bell, 3.5 * bell, bell, 3.5 * bell], 'two bells, no ping');
  assert.deepEqual(r.audio.stats(), { ...NONE, births: 3, voices: 1, bells: 1, most: 2 });
  const kinds = (/** @type {number[][]} */ b) => R.radiationCandidates(delivery(b)).map((c) => c.kind); // prettier-ignore
  assert.deepEqual(kinds(pair), ['bell'], 'no ray: still one pair');
  assert.deepEqual(R.bellPans(R.radiationCandidates(delivery(pair))[0], at), [at.pan, at.pan]);
  assert.deepEqual(kinds([pair[0], [10, K.photon, ME, ...P]]), ['photon', 'photon'], 'ids apart: two pings'); // prettier-ignore
  assert.deepEqual(kinds([pair[0], [9, K.photon, ME, 1501, 800, 0]]), ['photon', 'photon'], 'points apart'); // prettier-ignore
  assert.deepEqual(kinds([pair[0], [9, K.photon, 661.657, ...P]]), ['photon', 'photon'], 'not 511 keV'); // prettier-ignore
});

test('panned and attenuated at the birth point through audioPan; outside the locality region muted', () => {
  SimState.view = { mode: 'ortho', locality: 0.25 };
  buildView(CANVAS);
  const r = rig({ view: true });
  const near = [1, K.photon, 661.657, 1400, 900, 0];
  const played = /** @type {any[]} */ (r.audio.deliver(delivery([near, [2, K.photon, 661.657, 50, 50, 0]]))); // prettier-ignore
  assert.deepEqual([played.length, r.audio.stats().muted], [1, 1], 'the far one takes no voice');
  const want = placeEvents([{ x: 1400, y: 900, z: 0, ids: [] }], lastView());
  const spot = /** @type {any} */ (want.spots.values().next().value);
  assert.ok(spot.placed && spot.pan > 0 && spot.gain < 1, 'right of centre, off the focus');
  const [panner] = r.by('panner');
  assert.deepEqual([panner.pan.calls[0][1], panner.outputs[0]], [spot.pan, r.engine.bus.channel.radiation]); // prettier-ignore
  const peak = played[0].voice.amp.gain.calls[2][1];
  assert.ok(Math.abs(peak - 0.14 * 10 ** (-8 / 20) * spot.gain) < 1e-12, 'peak × the focus gain');
  played[0].voice.osc.onended();
  assert.deepEqual(panner.outputs, [], 'the ended voice lets its panner go');
});

test('the channel: its mute silences it alone; Calm caps it at 0.3; an older record loads 0.5', () => {
  const { engine } = rig();
  const gain = (/** @type {string} */ n) => lastTarget(engine.bus.channel[n].gain);
  assert.deepEqual(CHANNELS.radiation, { submix: 'events', level: 0.5, calm: 0.3, ceiling: 1 });
  engine.setMute(true, 'radiation');
  assert.deepEqual([gain('radiation'), gain('geiger'), gain('tool')], [0, 0.5, 0.5], 'it alone');
  engine.setMute(false, 'radiation');
  engine.setLevel('radiation', 9);
  assert.equal(gain('radiation'), 1, 'up to its +6 dB top');
  for (const v of [0, 0.2, 0.5, 1])
    assert.equal(mixerNext({ ...AUDIO_DEFAULTS, radiation: v }, { preset: true }).radiation, Math.min(v, CALM_CAPS.radiation)); // prettier-ignore
  const { radiation, ...older } = AUDIO_DEFAULTS; // the record from before task 13.10
  const got = sanitizeAudioPrefs(older);
  assert.deepEqual([got.radiation, radiation, sanitizeAudioPrefs(got)], [0.5, 0.5, got], 'idempotent'); // prettier-ignore
  assert.deepEqual([sanitizeAudioPrefs({ ...older, radiation: 0.2 }).radiation, sanitizeAudioPrefs({ radiation: 5 }).radiation], [0.2, 1]); // prettier-ignore
});

test('the Geiger_Channel is unchanged: its level, cap, budget and tick; ticks and voices never cross', () => {
  assert.deepEqual(CHANNELS.geiger, { submix: 'events', level: 0.5, calm: 0.3, ceiling: 1 });
  assert.deepEqual([G.GEIGER_PEAK, G.GEIGER_VOICES, G.GEIGER_RATE_REF, G.GEIGER_RATE_MAX], [0.14, 8, 20, 400]); // prettier-ignore
  const r = rig();
  const geiger = G.createGeigerAudio(r.engine);
  const ticks = [0, 1, 2].map(() => geiger.click({}));
  r.audio.deliver(delivery(SIX));
  assert.ok(ticks.every(Boolean));
  assert.deepEqual(geiger.stats(), { hits: 3, ticks: 3, thinned: 0, dropped: 0 }, 'deliveries add no hit'); // prettier-ignore
  const { channel } = r.engine.bus;
  assert.ok(r.by('buffersource').every((s) => feeds(s, channel.geiger) && !feeds(s, channel.radiation))); // prettier-ignore
  assert.ok(r.by('oscillator').every((o) => feeds(o, channel.radiation) && !feeds(o, channel.geiger))); // prettier-ignore
  assert.ok(r.by('buffersource').every((s) => s.outputs[0].gain.value === G.GEIGER_PEAK), 'the same tick'); // prettier-ignore
});
