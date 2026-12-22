/**
 * The Radiation_Budget and the texture routing of the delivery reader
 * (subatomic-expansion task 13.12; design Component 21) over the fake
 * AudioContext: at most six voices and textures at once, outside the
 * Voice_Budget; the priority log₁₀(E / 1 keV)/5 plus the proximity, ties by
 * id; a higher candidate steals the lowest sounding voice and a lower one is
 * dropped; a kind at 2000 births per s is one texture whose births start no
 * voice (a Bell_Pair of a photon texture too), released below 8 per s; and
 * a reset fades everything and forgets the rates.
 *
 * **Validates: Requirements 37.1, 37.2, 37.3**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAudioEngine } from './audioEngine.js';
import { fakeAudioContext } from './audioTestKit.js';
import { STEAL_FADE } from './audioTone.js';
import * as B from './audioRadiationBudget.js';
import { createRadiationAudio } from './audioRadiation.js';
import { HC_KEV_NM, radiationPitch } from './audioRadiationMap.js';

/** Kernel kind codes (`particles::Kind`). */
const K = { photon: 0, electron: 1, positron: 2, alpha: 3, neutron: 4, proton: 5 };
const ME = 510.99895;
/** A Radiation_Delivery of `births` ([id, kind, keV]) at (1000, 600, 0) unless given. */
const delivery = (/** @type {number[][]} */ births) => ({
  births: Float64Array.from(births.flatMap(([id, k, e, x = 1000]) => [id, k, e, x, 600, 0])),
  nBirths: births.length,
});

/** The reader over an enabled engine on the fake context; `at(t, births)` delivers at time t. */
function rig() {
  const ctx = /** @type {any} */ (fakeAudioContext());
  const engine = createAudioEngine({ createContext: () => ctx, softStart: 0 });
  engine.enable();
  const audio = createRadiationAudio(engine);
  let most = 0;
  const at = (/** @type {number} */ t, /** @type {number[][]} */ births) => {
    ctx.currentTime = t;
    const played = /** @type {any[]} */ (audio.deliver(delivery(births)));
    most = Math.max(most, audio.state().sounding);
    return played;
  };
  return { ctx, engine, audio, at, most: () => most };
}
const ids = (/** @type {any[]} */ played) => played.map((p) => p.candidate.id);

test('the budget: the top six by priority, ties by the lower id; a steal takes the lowest', () => {
  assert.deepEqual([B.RAD_VOICES, B.radiationPriority(1), B.radiationPriority(1e5, { proximity: 0.5 })], [6, 0, 1.5]); // prettier-ignore
  assert.equal(B.radiationPriority(0), Math.log10(B.MIN_KEV) / 5, 'a non-positive energy');
  const b = B.createVoiceBudget(2);
  const s = (/** @type {number} */ priority, /** @type {number} */ id) => ({ priority, id });
  const [x, y, z] = [s(0.5, 1), s(0.7, 2), s(0.1, 3)];
  const first = b.choose([x, y, z], 0);
  assert.deepEqual([first.admitted, first.dropped, first.stolen], [[x, y], [z], []]);
  const held = [b.hold({ ...x, end: 1 }), b.hold({ ...y, end: 2 })];
  const next = b.choose([s(0.6, 4), s(0.5, 0), s(0.5, 5)], 0.5);
  assert.deepEqual([ids(next.admitted.map((c) => ({ candidate: c }))), next.stolen], [[4], [held[0]]]); // prettier-ignore
  assert.deepEqual([b.count(1.5), b.count(2), B.outranks(s(1, 2), s(1, 3)), B.outranks(s(NaN, 0), s(-9, 9))], [1, 0, true, false]); // prettier-ignore
  const strum = s(Infinity, -1); // task 13.16: the transmutation strum takes a full budget's last voice
  b.hold({ ...s(9, 6), end: 3 });
  assert.deepEqual([b.choose([strum], 1.5).admitted, B.outranks(strum, s(9, 0))], [[strum], true]); // prettier-ignore
});

test('at most six at once, outside the Voice_Budget: the lowest candidates dropped; a higher one steals the lowest sounding', () => {
  const r = rig();
  const first = r.at(0, [
    ...[[1, K.alpha, 5000], [2, K.electron, 100], [3, K.positron, 200], [4, K.photon, 661.657]],
    ...[[5, K.neutron, 4000], [6, K.proton, 2000], [7, K.electron, 10], [8, K.photon, 1e4]],
  ]); // prettier-ignore
  assert.deepEqual(ids(first), [1, 3, 4, 5, 6, 8], 'priorities 0.74 0.46 0.56 0.72 0.66 0.8; 0.4 and 0.2 dropped'); // prettier-ignore
  const positron = first[1].voice;
  const second = r.at(0.01, [
    [9, K.alpha, 20000],
    [10, K.electron, 1],
  ]);
  assert.deepEqual(ids(second), [9], 'the 20 MeV α steals; the 1 keV electron is dropped');
  assert.deepEqual(positron.amp.gain.calls.slice(-2), [['hold', undefined, 0.01], ['linear', 0, 0.01 + STEAL_FADE]]); // prettier-ignore
  assert.deepEqual(
    r.at(0.02, [[11, K.photon, 661.657]]),
    [],
    'a tie with photon 4: the lower id stays',
  );
  const st = r.audio.stats();
  assert.deepEqual([st.voices, st.dropped, st.stolen, st.most, r.engine.pool.count()], [7, 4, 1, 6, 0]); // prettier-ignore
  assert.equal(r.at(0.5, [[12, K.electron, 1]]).length, 1, 'room again once they end');
});

test('a kind at 2000 per s is one texture: its births start no voice, at most six sound, and it leaves below 8 per s', () => {
  const r = rig();
  let id = 1;
  const burst = (/** @type {number} */ n, kind = K.photon, keV = 661.657) =>
    Array.from({ length: n }, () => [id++, kind, keV]);
  const played = [];
  for (let f = 0; f < 60; f++) {
    const alpha = f % 30 === 0 ? burst(1, K.alpha, 5485.56) : []; // 2 per s: single voices
    played.push(...r.at(f / 60, [...burst(33), ...alpha, ...(f === 30 ? [[id++, K.photon, ME], [id++, K.photon, ME]] : [])])); // prettier-ignore
  }
  const kinds = played.map((p) => p.candidate.kind);
  assert.deepEqual(kinds, ['alpha', 'texture', 'alpha'], 'two α voices and one photon texture');
  const tex = played[1].voice;
  const st = r.audio.stats();
  assert.deepEqual([st.textures, st.voices, st.bells, st.absorbed, r.most()], [1, 2, 0, 33 * 60 + 2, 2]); // prettier-ignore
  const { textures, rate } = r.audio.state();
  assert.deepEqual([textures, rate.photon > 1500], [['photon'], true], `${rate.photon} per s`);
  const hz = new Set(r.ctx.nodes.filter((n) => n.kind === 'oscillator').map((o) => o.frequency.calls[0][1])); // prettier-ignore
  assert.ok(hz.has(radiationPitch('photon', 661.657)) && hz.has(radiationPitch('photon', ME)), 'the 662 and 511 keV partials'); // prettier-ignore
  // The births stop: the texture releases once its 0.5 s window is empty; the kind stays a texture.
  let f = 59;
  while (r.audio.state().textures.length && f < 600) r.at(++f / 60, []);
  const t = f / 60;
  assert.ok(Math.abs(t - (59 / 60 + 0.5 + 1 / 120)) < 0.01, `released at ${t.toFixed(3)} s`);
  assert.deepEqual([tex.open, tex.end, r.audio.state().sounding], [false, t + 0.3, 1], 'over 300 ms, counted'); // prettier-ignore
  assert.equal(tex.amp.outputs.length, 1, 'connected while it releases');
  assert.deepEqual(r.at(++f / 60, [[id++, K.photon, 661.657]]).map((p) => p.candidate.kind), ['texture'], 'still above 8 per s'); // prettier-ignore
  while (r.audio.state().rate.photon >= 8 && f < 600) r.at(++f / 60, []);
  const out = 59 / 60 + 0.5 * Math.log(rate.photon / 8);
  assert.ok(Math.abs(f / 60 - out) < 0.03, `out below 8 per s at ${(f / 60).toFixed(3)} s (${out.toFixed(3)})`); // prettier-ignore
  assert.deepEqual([r.audio.state().textures, r.at(++f / 60, [[id++, K.photon, 661.657]]).map((p) => p.candidate.kind)], [[], ['photon']], 'then a single ping'); // prettier-ignore
  assert.deepEqual(tex.amp.outputs, [], 'its nodes let go once the clock passed its end');
});

test('deliveries ahead of the clock (an offline render) never let a texture go before its end', () => {
  const r = rig(); // the context's clock stays at 0, as before an offline render
  const photons = Array.from({ length: 20 }, (_, i) => [i + 1, K.photon, 661.657]);
  const [tex] = /** @type {any[]} */ (r.audio.deliver(delivery(photons), 0)).map((p) => p.voice);
  for (let f = 1; f <= 180; f++) r.audio.deliver(delivery([]), f / 60);
  assert.deepEqual([tex.open, tex.amp.outputs], [false, [r.engine.bus.channel.radiation]]);
});

test('visible and ultraviolet photon lines use the same texture and six-voice budget', () => {
  const r = rig();
  const line = (/** @type {number} */ nm) => HC_KEV_NM / nm;
  const births = Array.from({ length: 20 }, (_, i) => [
    i + 1,
    K.photon,
    line(i % 2 ? 588.995 : 121.568449),
  ]);
  const played = r.at(0, births);
  assert.deepEqual(
    played.map((p) => p.candidate.kind),
    ['texture'],
  );
  assert.deepEqual(
    [r.audio.state().sounding, r.audio.stats().absorbed, r.audio.stats().most],
    [1, 20, 1],
  );
  const hz = new Set(
    r.ctx.nodes.filter((n) => n.kind === 'oscillator').map((o) => o.frequency.calls[0][1]),
  );
  assert.ok(hz.has(radiationPitch('photon', line(588.995))), 'the sodium D partial');
  assert.ok(hz.has(radiationPitch('photon', line(121.568449))), 'the Lyman-alpha partial');
});

test('a reset fades every voice and texture and forgets the rates', () => {
  const r = rig();
  let id = 1;
  const many = (/** @type {number} */ k) =>
    Array.from({ length: 20 }, () => [id++, k, 1000, 200 + 80 * (id % 20)]);
  const first = r.at(0, [...many(K.photon), [id++, K.alpha, 5485.56]]);
  assert.deepEqual(
    first.map((p) => p.candidate.kind),
    ['alpha', 'texture'],
  );
  r.ctx.currentTime = 0.1;
  r.audio.reset();
  assert.deepEqual([first[1].voice.open, first[1].voice.end], [false, 0.1 + STEAL_FADE]);
  assert.deepEqual(first[0].voice.amp.gain.calls.at(-1), ['linear', 0, 0.1 + STEAL_FADE]);
  assert.deepEqual(r.audio.state(), { sounding: 0, textures: [], rate: {} });
  assert.deepEqual(
    r.at(0.2, [[id++, K.photon, 1000]]).map((p) => p.candidate.kind),
    ['photon'],
  );
});
