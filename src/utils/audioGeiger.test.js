/**
 * The Geiger_Channel voice (subatomic-expansion task 3.14; design Component
 * 11) over the fake AudioContext: one tick per hit, into the `geiger`
 * channel only, short, unpitched and the same for every particle, outside
 * the engine's Voice_Budget, and none while off. The rate cap: 2000 hits a
 * second give a few hundred ticks a second, no two within the dead time and
 * as irregular as a random stream (no buzz), each quieter so the crackle's
 * power stays at its GEIGER_RATE_REF level. A muted or zero channel is
 * silent alone, Calm never raises it, an older `ui.audio` record loads it at
 * its default (idempotently), and nothing sends a Command.
 *
 * **Validates: Requirements 19.1, 19.2, 19.4, 19.5**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { createAudioEngine } from './audioEngine.js';
import { CALM_CAPS, CALM_SCALE, CHANNELS, CHANNEL_NAMES } from './audioChannels.js';
import { mixerNext } from './audioMixerState.js';
import { memoryStorage } from './audioMixerKit.js';
import {
  AUDIO_DEFAULTS,
  loadAudioPrefs,
  saveAudioPrefs,
  sanitizeAudioPrefs,
} from './audioPrefs.js';
import { fakeAudioContext, lastTarget, nodesOf } from './audioTestKit.js';
import * as G from './audioGeiger.js';
import { TICK_S, tickWave } from './audioGeigerTick.js';

/** An engine on the fake context and its Geiger ticks (enabled unless `off`). */
function rig({ off = false } = {}) {
  const ctx = fakeAudioContext();
  const engine = createAudioEngine({ createContext: () => /** @type {any} */ (ctx), softStart: 0 });
  if (!off) engine.enable();
  const geiger = G.createGeigerAudio(engine);
  return { ctx, engine, geiger, srcs: () => nodesOf(ctx, 'buffersource') };
}
/** Whether `node` reaches `dest`. @param {any} node @param {any} dest @returns {boolean} */
const feeds = (node, dest) => node === dest || (node.outputs ?? []).some((o) => feeds(o, dest));
const ALPHA = { id: 7, kind: 'charged', keV: 5485.56, frame: 1, total: 1 };
const GAMMA = { id: -1, kind: 'photon', keV: 661.657, frame: 2, total: 2 };

/** `cps` hits a second for `secs` s in 60 Hz deliveries; the ticks started. */
function stream(/** @type {ReturnType<typeof rig>} */ r, /** @type {number} */ cps, secs = 3) {
  const ticks = [];
  for (let f = 0, owed = 0; f < secs * 60; f++) {
    r.ctx.currentTime = f / 60;
    for (owed += cps / 60; owed >= 1; owed--) ticks.push(r.geiger.click(ALPHA));
  }
  return ticks.filter(Boolean).filter((t) => t.at >= 1); // the rate average has settled
}

test('one tick per hit, on the geiger channel only: short, unpitched, alike; none while off', () => {
  const off = rig({ off: true });
  assert.deepEqual([off.geiger.click(ALPHA), off.srcs().length], [null, 0]);
  const r = rig();
  const { channel } = r.engine.bus;
  for (let i = 0; i < 10; i++) {
    r.ctx.currentTime = i * 0.25;
    assert.ok(r.geiger.click(i % 2 ? GAMMA : ALPHA), `hit ${i}`);
  }
  r.ctx.currentTime = 3;
  const batch = [ALPHA, GAMMA, ALPHA].map((h) => r.geiger.click(h));
  assert.equal(r.srcs().length, 13, 'thirteen hits, thirteen ticks');
  for (const s of r.srcs()) {
    assert.ok(feeds(s, channel.geiger), 'on the geiger channel');
    assert.deepEqual(
      CHANNEL_NAMES.filter((c) => c !== 'geiger' && feeds(s, channel[c])),
      [],
    );
    assert.equal(s.buffer, r.srcs()[0].buffer, 'one waveform for every particle');
  }
  assert.equal(r.srcs()[0].buffer.length, Math.round(TICK_S * r.ctx.sampleRate));
  assert.equal(nodesOf(r.ctx, 'oscillator').length, 0, 'unpitched: no oscillator');
  const amps = nodesOf(r.ctx, 'gain').filter((g) => g.outputs[0] === channel.geiger);
  assert.ok(
    amps.every((g) => g.gain.value === G.GEIGER_PEAK),
    'an α and a γ tick alike',
  );
  const at = batch.map((t) => t.at).sort((a, b) => a - b);
  assert.ok(at[0] >= 3 && at[2] <= 3 + G.GEIGER_SPREAD_S + 2 * G.GEIGER_DEAD_S, 'one frame');
  assert.ok(at[1] - at[0] >= G.GEIGER_DEAD_S - 1e-12 && at[2] - at[1] >= G.GEIGER_DEAD_S - 1e-12);
  assert.equal(r.engine.pool.count(), 0, 'outside the Voice_Budget: no bond note displaced');
  const w = tickWave(48000);
  assert.deepEqual([w.length, w[0], w.at(-1)], [144, 1, 0], 'a step onset, at rest at the end');
  assert.ok(
    w.subarray(96).every((v) => Math.abs(v) < 0.01),
    'rung out within 2 ms',
  );
});

test('the rate cap: 2000 hits a second are a few hundred random ticks at flat power', () => {
  const r = rig();
  const ticks = stream(r, 2000);
  const perS = ticks.length / 2;
  assert.ok(perS <= G.GEIGER_RATE_MAX * 1.05 && perS >= 150, `${perS} ticks a second`);
  const at = ticks.map((t) => t.at).sort((a, b) => a - b);
  const gaps = at.slice(1).map((t, i) => t - at[i]);
  assert.ok(Math.min(...gaps) >= G.GEIGER_DEAD_S - 1e-12, 'no two within the dead time');
  assert.ok(
    at.every((t, i) => !(at[i + 2] - t < TICK_S - 1e-9)),
    'at most two overlap',
  );
  const mean = gaps.reduce((a, b) => a + b) / gaps.length;
  const sd = Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length);
  assert.ok(sd / mean > 0.5, `irregular, not a buzz: gap CV ${(sd / mean).toFixed(2)}`);
  assert.ok(
    ticks.every((t) => t.peak <= G.tickPeak(G.GEIGER_RATE_MAX) + 1e-12),
    'each quieter',
  );
  const s = r.geiger.stats();
  assert.ok(s.thinned > 0 && Math.abs(s.hits - 6000) <= 1, JSON.stringify(s));
  assert.equal(s.ticks + s.thinned + s.dropped, s.hits, 'every hit ticked, thinned or dropped');
  const power = (/** @type {any[]} */ t) => t.reduce((a, x) => a + x.peak ** 2, 0) / 2;
  const ref = power(stream(rig(), G.GEIGER_RATE_REF));
  for (const cps of [100, 2000]) {
    const k = power(cps === 2000 ? ticks : stream(rig(), cps)) / ref;
    assert.ok(k > 0.5 && k < 1.5, `${cps} /s: ${k.toFixed(2)}× the power at the reference rate`);
  }
});

test('a muted or zero Geiger_Channel is silent alone; Calm never raises it', () => {
  const { engine } = rig();
  const gain = (/** @type {string} */ n) => lastTarget(engine.bus.channel[n].gain);
  assert.equal(gain('geiger'), CHANNELS.geiger.level);
  engine.setMute(true, 'geiger');
  assert.deepEqual([gain('geiger'), gain('formed'), gain('tool')], [0, 0.7, 0.5], 'it alone');
  engine.setMute(false, 'geiger');
  engine.setLevel('geiger', 0);
  assert.equal(gain('geiger'), 0, 'at zero');
  engine.setLevel('geiger', 9);
  assert.equal(gain('geiger'), 1, 'up to its +6 dB top');
  assert.equal(CALM_CAPS.geiger, Math.round(CALM_SCALE * CHANNELS.geiger.level * 100) / 100);
  for (const v of [0, 0.1, 0.3, 0.45, 0.5, 0.8, 1]) {
    const calm = mixerNext({ ...AUDIO_DEFAULTS, geiger: v }, { preset: true }).geiger;
    assert.equal(calm, Math.min(v, CALM_CAPS.geiger), `Calm from ${v}: never raised`);
  }
});

test('an older record loads geiger at its default; a stored level is kept; idempotent', () => {
  const FOUR = { master: 0.8, ambience: 0.5, events: 0.7, collisions: 0.5, scale: 'pentatonic' };
  const { geiger, arm, ...eight } = AUDIO_DEFAULTS; // the record from before task 3.14
  const { tool, ...seven } = eight; // from before canvas-first-ui task 32.2
  const s = memoryStorage();
  for (const rec of [FOUR, seven, { ...eight, pad: 0.1 }, { ...eight, geiger: 'x' }]) {
    s.setItem('ui.audio', JSON.stringify(rec));
    const got = loadAudioPrefs(s);
    assert.deepEqual([got.geiger, got.tool], [geiger, tool], JSON.stringify(rec));
    assert.deepEqual(sanitizeAudioPrefs(got), got, 'migrating again changes nothing');
  }
  assert.deepEqual([geiger, arm], [0.5, false]);
  assert.equal(sanitizeAudioPrefs({ ...eight, geiger: 0.2 }).geiger, 0.2, 'a stored level is kept');
  assert.equal(sanitizeAudioPrefs({ geiger: 5 }).geiger, 1, 'clamped to its +6 dB top');
  saveAudioPrefs({ ...AUDIO_DEFAULTS, geiger: 0.7 }, s);
  assert.equal(loadAudioPrefs(s).geiger, 0.7, 'persisted like the other levels');
});

test('nothing sends a Command', () => {
  const posted = /** @type {any[]} */ ([]);
  bridge.client = createSimClient({ post: (m) => posted.push(m), on: () => {} }, { shared: false });
  try {
    const r = rig();
    stream(r, 300, 2);
    r.geiger.reset();
  } finally {
    bridge.client = null;
  }
  assert.deepEqual(posted, []);
});
