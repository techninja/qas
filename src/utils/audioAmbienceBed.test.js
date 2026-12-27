/**
 * The optional noise texture (task 17.3's Ambient_Bed, off by default since
 * task 26.2 and built only behind the noise Mixer_Channel, task 26.6) over
 * the fake AudioContext: a grain's band centre (brightness) and the
 * texture's grain rate (density) rise with the heat, a dense texture's
 * grains are quieter each, a cold one starts nothing, a long frame gap does
 * not burst, the jitter repeats, and `stop` fades every grain. That the
 * default graph builds none is `audioAmbiencePad.test.js` and
 * `audioChannels.test.js`.
 *
 * **Validates: Requirements 23.15, 33.31**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BED_BAND,
  BED_JITTER,
  BED_PEAK,
  BED_RATE,
  GRAIN_SECONDS,
  MAX_PER_FRAME,
  bedGrain,
  createAmbientBed,
} from './audioAmbienceBed.js';
import { fakeAudioContext, nodesOf } from './audioTestKit.js';

/** A bed into a gain on a fresh fake context. */
function rig() {
  const ctx = /** @type {any} */ (fakeAudioContext());
  const dest = ctx.createGain();
  return { ctx, dest, bed: createAmbientBed(ctx, dest) };
}
/** Run the bed at heat `h` for `n` frames 1/60 s apart; returns the grains started. */
function run(/** @type {ReturnType<typeof rig>} */ r, /** @type {number} */ h, n = 60) {
  let started = 0;
  for (let i = 0; i < n; i++) {
    r.ctx.currentTime += 1 / 60;
    started += r.bed.update(h, r.ctx.currentTime, 1 / 60);
  }
  return started;
}
/** Band centres (Hz) of the bed's grains so far. */
const bands = (/** @type {any} */ ctx) =>
  nodesOf(ctx, 'biquad').map((b) => b.frequency.calls[0][1]);

test('a grain is brighter and, in a denser bed, quieter as the heat rises', () => {
  const [cold, warm, hot] = [0, 0.5, 1].map((h) => bedGrain(h));
  assert.deepEqual([cold.freq, cold.peak], [BED_BAND.lo, BED_PEAK]);
  assert.ok(Math.abs(hot.freq - BED_BAND.hi) < 1e-9);
  assert.ok(Math.abs(hot.peak - BED_PEAK / Math.sqrt(BED_RATE * GRAIN_SECONDS)) < 1e-12);
  assert.ok(cold.freq < warm.freq && warm.freq < hot.freq);
  for (let h = 0.01; h <= 1; h += 0.01) {
    const [a, b] = [bedGrain(h - 0.01), bedGrain(h)];
    assert.ok(b.freq >= a.freq && b.peak <= a.peak && b.peak > 0, `heat ${h}`);
  }
  assert.deepEqual(bedGrain(NaN), cold, 'NaN heat is cold');
  assert.deepEqual(bedGrain(-1), cold);
  assert.deepEqual(bedGrain(5), hot);
  const up = bedGrain(0.5, 1).freq / warm.freq;
  assert.ok(Math.abs(up - 2 ** BED_JITTER) < 1e-9, 'jitter moves the band in octaves');
});

test('a cold bed starts nothing; the grain rate follows the heat', () => {
  const r = rig();
  assert.equal(run(r, 0, 120), 0);
  assert.equal(r.ctx.nodes.length, 1, 'only the destination gain');
  const warm = run(rig(), 0.5);
  const hot = run(rig(), 1);
  assert.ok(Math.abs(warm - BED_RATE / 2) <= 1, `${warm} grains/s at heat 0.5`);
  assert.ok(Math.abs(hot - BED_RATE) <= 1, `${hot} grains/s at heat 1`);
});

test('grains go to the destination, start within the frame, and a long gap does not burst', () => {
  const r = rig();
  const now = 1;
  r.ctx.currentTime = now;
  assert.equal(r.bed.update(1, now, 10), MAX_PER_FRAME, 'capped per frame');
  for (const src of nodesOf(r.ctx, 'buffersource')) {
    assert.equal(src.outputs[0].outputs[0].outputs[0], r.dest);
    assert.ok(src.started >= now && src.started < now + 10);
  }
  assert.equal(r.bed.size, MAX_PER_FRAME);
});

test('the jitter repeats from bed to bed, so a render repeats', () => {
  const [a, b] = [rig(), rig()];
  run(a, 0.7);
  run(b, 0.7);
  assert.deepEqual(bands(a.ctx), bands(b.ctx));
  assert.ok(new Set(bands(a.ctx)).size > 1, 'the band moves grain to grain');
});

test('with no frames the bed ends within a grain; stop fades every live grain', () => {
  const r = rig();
  run(r, 1, 30);
  const last = r.ctx.currentTime;
  const srcs = nodesOf(r.ctx, 'buffersource');
  const ends = srcs.map((s) => s.stops[0]);
  assert.ok(Math.max(...ends) <= last + 1 / 60 + GRAIN_SECONDS + 0.01, 'quiet within one grain');
  r.ctx.currentTime = last + 0.05;
  const live = r.bed.size;
  assert.ok(live > 0 && live < srcs.length, 'ended grains were pruned');
  r.bed.update(0, r.ctx.currentTime, 0.05);
  const sounding = r.bed.size;
  r.bed.stop(r.ctx.currentTime);
  assert.equal(r.bed.size, 0);
  assert.equal(srcs.filter((s) => s.stops.length === 2).length, sounding, 'each live grain fades');
});
