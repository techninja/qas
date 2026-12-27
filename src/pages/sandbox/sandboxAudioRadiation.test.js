/**
 * The Radiation_Channel's page wiring (subatomic-expansion tasks 13.10,
 * 13.12, 13.13, 15.3; design Components 21, 22, 27) over the fake
 * AudioContext and a recording sim client: after the first, each
 * Radiation_Delivery (`notifyTrackDelivery`) sounds one voice per
 * Particle_Birth on the radiation channel, in the Snapshot reader's key;
 * the first delivery after an enable, audio seen off or a Reset mix plays
 * nothing and fades what sounds, while a scene load's (a new epoch) sounds,
 * its burst bounded by the Radiation_Budget and the texture, and the
 * transmutation audio forgets the old scene's Snapshot; with the
 * Subatomic_Layer off or audio off nothing sounds, and with audio off no
 * engine and no AudioContext is made; the voices follow the master fader,
 * the Calm_Preset cap and Reset mix through the channel; a free neutron's
 * decay plays no motif, its proton and electron voices; the Snapshots
 * (`notifySnapshot`) give a Composition_API +p its glide after the wait,
 * under the same gates; and the audio posts no Command.
 *
 * **Validates: Requirements 36.2, 36.5, 37.5, 37.6, 37.7, 38.4, 39.1, 39.6, 50.1, 50.2, 50.3, 50.4**
 */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { notifySnapshot, notifyTrackDelivery } from '#sim/snapshotTick.js';
import { createAudioEngine } from '#utils/audioEngine.js';
import { createAudioMixer } from '#utils/audioMixer.js';
import { audioEngine } from '#utils/audioSynth.js';
import { fakeAudioContext, lastTarget, nodesOf } from '#utils/audioTestKit.js';
import { freqToNote } from '#utils/audioScale.js';
import { STEAL_FADE } from '#utils/audioTone.js';
import { compSnapshot, decayRow, delivery } from '#utils/audioTransmuteKit.js';
import { FLUSH_MS, bindRadiationAudio, radiationAudioStats } from './sandboxAudioRadiation.js';
import {
  radiationAudioState,
  transmuteAudioState,
  transmuteAudioStats,
} from './sandboxAudioRadiation.js';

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
  const timers = /** @type {(() => void)[]} */ ([]);
  unbind = bindRadiationAudio({
    ...{ engine: () => (made++, engine), on: () => state.audio, layer: () => state.layer },
    ...{ view: () => null, consonance: () => ({ scale: 'pentatonic', key }) },
    starts: () => state.starts ?? 0,
    defer: (fn) => void timers.push(fn),
  });
  const pings = () => nodesOf(ctx, 'oscillator');
  return { state, posted, ctx, engine, pings, timers, made: () => made };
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

test('the first delivery after an enable, or with audio seen off, plays nothing and fades what sounds; a load with audio on sounds its first', () => {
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
  assert.equal(played(), 5, "a new epoch with audio on: the load's first delivery sounds");
  assert.deepEqual(s.pings()[1].stops.at(-1), STEAL_FADE + 0.005, "the old scene's ping faded");
  s.state.audio = false;
  notifyTrackDelivery(gammas(2, 5, 2));
  s.state.audio = true;
  notifyTrackDelivery(gammas(2, 7, 2));
  assert.equal(played(), 5, 'audio off, then on: nothing for both');
  notifyTrackDelivery(gammas(1, 9, 2));
  assert.deepEqual([played(), s.posted], [6, []]);
});

test("the Radiation_Budget and the texture bound a load's first-delivery burst", () => {
  const s = setup();
  notifyTrackDelivery(gammas(1));
  notifyTrackDelivery(gammas(1, 2));
  notifyTrackDelivery(gammas(40, 3, 2)); // a load whose first delivery carries 40 photons
  const [st, now] = [radiationAudioStats(), radiationAudioState()];
  assert.deepEqual([st?.births, st?.textures, st?.absorbed], [41, 1, 40], 'one γ texture takes the burst'); // prettier-ignore
  assert.ok((st?.most ?? 0) <= 6 && (now?.sounding ?? 0) <= 6, 'six at most');
  assert.deepEqual(now?.textures, ['photon']);
  assert.deepEqual(s.posted, []);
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

test('the voices follow the master fader, the Calm_Preset cap and Reset mix; the delivery after a Reset mix plays nothing', () => {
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
  assert.equal(s.pings().length, 2, 'the first delivery after Reset mix (`mixResets`): nothing');
  assert.deepEqual(s.pings()[1].stops.at(-1), STEAL_FADE + 0.005, 'and the sounding ping faded');
  notifyTrackDelivery(gammas(1, 5));
  assert.deepEqual([s.pings().length, s.posted], [3, []]);
});

test("a free neutron's decay plays no motif; its proton and electron are Radiation_Voices", () => {
  const s = setup();
  const free = decayRow({ frame: 5, slot: -1, z0: 0, n0: 1, z1: 1, n1: 0, mode: 1, parent_particle: 42 }); // prettier-ignore
  const births = [[43, 5, 300, 1000, 600, 0], [44, 1, 400, 1000, 600, 0]]; // prettier-ignore
  notifyTrackDelivery(gammas(1));
  notifyTrackDelivery(/** @type {any} */ (delivery([free], { frame: 5, births })));
  assert.deepEqual([radiationAudioStats()?.voices, transmuteAudioStats()?.gestures], [2, 0]);
  assert.deepEqual([s.timers.length, s.posted], [0, []], 'nothing waits; no Command');
});

test('the Snapshots: a Composition_API +p glides I → Xe after the wait; the gates hold for the Snapshots too', () => {
  const s = setup();
  const radiation = s.engine.bus.channel.radiation;
  const feeds = (/** @type {any} */ n) => n === radiation || (n.outputs ?? []).some(feeds);
  notifySnapshot(/** @type {any} */ (compSnapshot([[3, 53, 74]], 9)));
  notifySnapshot(/** @type {any} */ (compSnapshot([[3, 54, 74]], 10)));
  assert.deepEqual(
    [s.pings().length, s.timers.length, FLUSH_MS],
    [0, 1, 50],
    'it waits for a delivery',
  );
  s.ctx.currentTime = 0.1;
  s.timers.shift()?.();
  assert.equal(transmuteAudioStats()?.lifts, 1);
  assert.ok(s.pings().length > 0 && s.pings().every(feeds), 'a glide on the radiation channel');
  // A late first delivery is silent for its own decays and keeps the waiting +n.
  notifySnapshot(
    /** @type {any} */ (
      compSnapshot(
        [
          [3, 54, 75],
          [4, 1, 2],
        ],
        11,
      )
    ),
  );
  const beta = decayRow({ slot: 4, z0: 1, n0: 2, z1: 2, n1: 1, mode: 1 });
  notifyTrackDelivery(/** @type {any} */ (delivery([beta], { frame: 11 })));
  notifySnapshot(
    /** @type {any} */ (
      compSnapshot(
        [
          [3, 54, 75],
          [4, 2, 1],
        ],
        12,
      )
    ),
  );
  s.ctx.currentTime = 0.5;
  while (s.timers.length) s.timers.shift()?.();
  assert.deepEqual([transmuteAudioStats()?.graces, transmuteAudioStats()?.gestures], [1, 2], 'the +n sounds, the first delivery\'s β⁻ does not'); // prettier-ignore
  s.state.layer = false;
  notifySnapshot(/** @type {any} */ (compSnapshot([[3, 53, 74]], 13)));
  s.state.layer = true;
  notifySnapshot(/** @type {any} */ (compSnapshot([[3, 54, 74]], 14)));
  s.state.starts = 1;
  notifySnapshot(/** @type {any} */ (compSnapshot([[3, 53, 74]], 15)));
  s.state.audio = false;
  notifySnapshot(/** @type {any} */ (compSnapshot([[3, 54, 74]], 16)));
  assert.deepEqual([transmuteAudioStats()?.gestures, transmuteAudioState()?.sounding, s.timers.length], [2, 0, 0], 'layer off, an enable, audio off: nothing'); // prettier-ignore
  unbind();
  const off = setup({ audio: false, layer: true, starts: 0 });
  for (let f = 0; f < 3; f++)
    notifySnapshot(/** @type {any} */ (compSnapshot([[3, 53 + f, 74]], f)));
  assert.deepEqual([off.pings().length, off.made(), off.posted], [0, 0, []]);
});

test("a load with audio on: the old scene's Snapshot is forgotten, and the first delivery's decays sound", () => {
  const s = setup();
  const st = () => transmuteAudioStats();
  const snap = (/** @type {number[][]} */ atoms, frame = 0, epoch = 1) =>
    notifySnapshot(/** @type {any} */ (compSnapshot(atoms, frame, epoch)));
  snap([[3, 53, 74]], 9);
  notifyTrackDelivery(gammas(1)); // the enable's silent delivery
  // The load's Snapshot first: only stored, so id 3's new nuclide is no (Z, N) jump.
  snap([[3, 84, 126], [4, 1, 2]], 0, 2); // prettier-ignore
  const beta = decayRow({ slot: 4, z0: 1, n0: 2, z1: 2, n1: 1, mode: 1 });
  notifyTrackDelivery(/** @type {any} */ (delivery([beta], { frame: 1, epoch: 2 })));
  snap([[3, 84, 126], [4, 2, 1]], 1, 2); // prettier-ignore
  assert.deepEqual([st()?.gestures, st()?.lifts, st()?.withMotif, transmuteAudioState()?.last?.id], [1, 1, 1, 4], "the first delivery's ³H β⁻ glides with its motif"); // prettier-ignore
  // The load's delivery first: it forgets the old scene; its α waits, then sounds its motif alone.
  const alpha = decayRow({ slot: 3, z0: 84, n0: 126, z1: 82, n1: 124, mode: 0 });
  notifyTrackDelivery(/** @type {any} */ (delivery([alpha], { frame: 1, epoch: 3 })));
  snap([[3, 82, 124]], 1, 3);
  s.ctx.currentTime = 0.5;
  while (s.timers.length) s.timers.shift()?.();
  assert.deepEqual([st()?.gestures, st()?.glides, st()?.motifs], [2, 1, 1], 'a motif, no jump');
  assert.deepEqual(s.posted, []);
});
