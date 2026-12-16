/**
 * The Radiation_Texture (subatomic-expansion task 13.12; design Component
 * 21): the per-kind rate average over 0.5 s of audio time with its
 * hysteresis (in at 12 per s, out below 8); the three most frequent
 * quantised pitches of the last 0.5 s, weighted √share; the level law (1.5 dB
 * per doubling above 12 per s, up to +6 dB, so 4.9 dB from 20 to 2000 per s)
 * and the strike rate; and the voice over the fake AudioContext: strikes on
 * the audio clock's grid up to 0.4 s ahead in the kind's timbre, the level
 * and pan glide, the stale release, the release and the fade.
 *
 * **Validates: Requirements 37.2, 37.3, 37.4**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from './audioRadiationTexture.js';
import * as V from './audioRadiationTextureVoice.js';
import { radiationPitch } from './audioRadiationMap.js';
import { peakOfDb } from './audioRadiationVoice.js';
import { STEAL_FADE } from './audioTone.js';
import { fakeAudioContext, nodesOf } from './audioTestKit.js';

const near = (/** @type {number} */ a, /** @type {number} */ b, tol = 1e-9) =>
  assert.ok(Math.abs(a - b) <= tol, `${a} ≈ ${b}`);
/** `n` births of `note` (energy `keV`). */
const of = (/** @type {number} */ n, note = 84, keV = 511) =>
  Array.from({ length: n }, () => ({ note, keV }));

test('the rate: an exponential average over 0.5 s of audio time; in at 12 per s, out below 8', () => {
  const steady = T.createKindRate();
  for (let i = 0; i < 100; i++) steady.add(i * 0.05, of(1)); // 20 per s
  near(steady.rate, 2 / (1 - Math.exp(-0.1)), 1e-3); // 21.0 just after a birth
  const r = T.createKindRate();
  assert.deepEqual([r.add(0, of(5)), r.rate], [false, 10]);
  assert.deepEqual([r.add(0, of(1)), r.rate], [true, 12], 'reaches 12: texture');
  assert.equal(r.add(0.1, []), true, `${r.rate.toFixed(2)} per s: still above 8`);
  near(r.rate, 12 * Math.exp(-0.2));
  assert.equal(r.add(0.25, []), false, `${r.rate.toFixed(2)} per s: below 8, out`);
  assert.equal(r.add(0.25, of(2)), false, `${r.rate.toFixed(2)} per s: under 12, still out`);
  assert.equal(r.add(0.25, of(1)), true, `${r.rate.toFixed(2)} per s: in again`);
  assert.deepEqual([r.add(-1, []), r.rate > 13], [true, true], 'an earlier time does not decay it');
});

test('the partials: the three most frequent quantised notes of the last 0.5 s, weighted √share', () => {
  const r = T.createKindRate();
  r.add(0, [...of(5, 84, 510), ...of(3, 88, 1274.5), ...of(3, 91, 2224.6), ...of(3, 86, 661.7)]);
  r.add(0.2, [...of(1, 79, 196), { note: 84, keV: 511 }]);
  const p = r.partials();
  assert.deepEqual(p.map((x) => [x.note, x.keV]), [[84, 511], [86, 661.7], [88, 1274.5]], 'a tie to the lower note; the newest energy'); // prettier-ignore
  p.forEach((x, i) => near(x.weight, Math.sqrt([6, 3, 3][i] / 12)));
  near(
    p.reduce((s, x) => s + x.weight ** 2, 0),
    1,
  );
  r.add(0.5, of(2, 79, 196));
  assert.deepEqual(r.partials().map((x) => [x.note, x.weight]), [[79, Math.sqrt(3 / 4)], [84, Math.sqrt(1 / 4)]], 'the t = 0 births left'); // prettier-ignore
  r.add(1.1, []);
  assert.deepEqual(r.partials(), [], 'an empty window');
});

test('the level law: +1.5 dB per doubling above 12 per s, up to +6 dB; 4.9 dB from 20 to 2000 per s', () => {
  const dbs = [8, 12, 24, 48, 192, 2000, 0, NaN].map(T.textureDb);
  assert.deepEqual(dbs, [0, 0, 1.5, 3, 6, 6, 0, 0]);
  near(T.textureDb(20), 1.5 * Math.log2(20 / 12));
  near(T.textureDb(2000) - T.textureDb(20), 4.894, 1e-3);
  near(T.textureGain(192), 10 ** (6 / 20));
  assert.deepEqual([8, 12, 16, 2000, 0].map(T.strikeRate), [8, 12, 16, 16, 1]);
});

/** A texture on the fake context, into a gain. */
function rig(kind = 'photon', placed = true) {
  const ctx = /** @type {any} */ (fakeAudioContext());
  const dest = ctx.createGain();
  return { ctx, dest, tex: V.startTexture(ctx, dest, kind, 1, placed) };
}
const TWO = [
  { note: 84, keV: 511, weight: Math.sqrt(2 / 3) },
  { note: 86, keV: 661.657, weight: Math.sqrt(1 / 3) },
];

test('the voice: strikes on the audio-clock grid up to 0.4 s ahead, in the timbre at √share; level, pan and the stale release', () => {
  const { ctx, dest, tex } = rig();
  tex.update(1, { partials: TWO, rate: 100, gain: 0.5, pan: 0.2 });
  const step = 1 / (16 * 2); // each of two partials 16 per s, interleaved
  const t1 = tex.strikes();
  assert.deepEqual(
    t1,
    Array.from({ length: 13 }, (_, i) => (32 + i) * step),
    'from 1 s to 1.4 s',
  );
  const oscs = nodesOf(ctx, 'oscillator');
  const hz = oscs.map((o) => o.frequency.calls[0][1]);
  assert.deepEqual(hz.slice(0, 2), [radiationPitch('photon', 511), radiationPitch('photon', 661.657)]); // prettier-ignore
  assert.ok(oscs.every((o) => o.type === 'sine') && !nodesOf(ctx, 'buffersource').length, 'pings');
  const peaks = oscs.slice(0, 2).map((o) => o.outputs[0].gain.calls.find((c) => c[0] === 'linear')[1]); // prettier-ignore
  peaks.forEach((v, i) => near(v, peakOfDb(-8) * TWO[i].weight, 1e-12));
  const level = T.textureGain(100) * 0.5;
  const [g, stale] = [tex.amp.gain.calls, 1 + V.TEXTURE_STALE + V.TEXTURE_RELEASE];
  assert.deepEqual(g.slice(-4), [['hold', undefined, 1], ['linear', level, 1 + V.TEXTURE_GLIDE], ['set', level, 1 + V.TEXTURE_STALE], ['linear', 0, stale]]); // prettier-ignore
  assert.deepEqual([tex.end, tex.panner.pan.calls.at(-1)], [stale, ['linear', 0.2, 1.05]]);
  assert.deepEqual([tex.amp.outputs, tex.panner.outputs], [[tex.panner], [dest]]);
  tex.update(1.1, { partials: TWO.slice(0, 1), rate: 100, gain: 0.5, pan: 0.2 });
  const t2 = tex.strikes().slice(t1.length);
  assert.deepEqual(t2, [1.4375], 'one partial, 16 per s, from where the last update stopped');
  assert.equal(new Set(tex.strikes()).size, tex.strikes().length, 'no strike twice');
  assert.equal(tex.end, 1.1 + V.TEXTURE_STALE + V.TEXTURE_RELEASE);
  const flat = rig('alpha', false);
  flat.tex.update(1, { partials: [{ note: 50, keV: 5485.56, weight: 1 }], rate: 20, gain: 1, pan: 0.5 }); // prettier-ignore
  assert.deepEqual(
    [flat.tex.panner, flat.tex.amp.outputs],
    [null, [flat.dest]],
    'no view: unpanned',
  );
  assert.equal(nodesOf(flat.ctx, 'oscillator')[0].type, 'triangle', 'the α bow');
});

test('the release fades over 300 ms and cancels the strikes after it; the fade over STEAL_FADE; then nothing more', () => {
  const { tex } = rig();
  tex.update(1, { partials: TWO, rate: 100, gain: 1, pan: 0 });
  tex.release(1.05);
  const end = 1.05 + V.TEXTURE_RELEASE;
  assert.deepEqual([tex.open, tex.end], [false, end]);
  assert.ok(tex.strikes().every((t) => t < end) && tex.strikes().length === 12, 'one cancelled');
  assert.deepEqual(tex.amp.gain.calls.slice(-2), [
    ['hold', undefined, 1.05],
    ['linear', 0, end],
  ]);
  const n = tex.amp.gain.calls.length;
  tex.update(1.1, { partials: TWO, rate: 100, gain: 1, pan: 0 });
  assert.equal(tex.amp.gain.calls.length, n, 'a released texture takes no update');
  const b = rig();
  b.tex.update(1, { partials: TWO, rate: 100, gain: 1, pan: 0 });
  b.tex.fade(1.2);
  assert.deepEqual([b.tex.end, b.tex.strikes().every((t) => t < 1.2 + STEAL_FADE)], [1.2 + STEAL_FADE, true]); // prettier-ignore
  b.tex.dispose();
  assert.deepEqual([b.tex.amp.outputs, b.tex.panner.outputs], [[], []]);
});
