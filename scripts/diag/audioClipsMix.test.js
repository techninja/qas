/**
 * The audio clips' per-channel measures (task 26.7): a track's RMS, peak and
 * RMS frequency of known signals (a sine reads its own frequency, white
 * noise a quarter of the rate), the oddity checks, the checkpoint 18
 * baseline (kept once, compared by file name), and the limiter's gain
 * reduction read from the audio (task 26.6 retune).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { trackStats } from './audioClipsTaps.js';
import { oddities, shares } from './audioClipsMix.js';
import { keepBaseline, loadBaseline, versus } from './audioClipsBaseline.js';
import { PRE_DELAY_S, SKIP_S, limiterReduction } from './audioClipsGr.js';

const rate = 48000;
const sine = (f, a, n = rate) =>
  Float32Array.from({ length: n }, (_, i) => a * Math.sin((2 * Math.PI * f * i) / rate));

test('trackStats reads a sine at its frequency and level, and white noise as broadband', () => {
  const s = trackStats([sine(440, 0.5), sine(440, 0.5)], rate);
  assert.equal(s.hz, 440);
  assert.ok(Math.abs(s.rmsDb - 20 * Math.log10(0.5 / Math.SQRT2)) < 0.06, `${s.rmsDb}`);
  assert.ok(Math.abs(s.peakDb - 20 * Math.log10(0.5)) < 0.06 && s.loudDb === s.rmsDb);
  let seed = 7; // xorshift32: deterministic white noise in [−1, 1)
  const rnd = () => ((seed ^= seed << 13), (seed ^= seed >>> 17), (seed ^= seed << 5)) / 2 ** 31;
  const noise = trackStats([Float32Array.from({ length: rate }, rnd)], rate);
  assert.ok(Math.abs(noise.hz - rate / 4) < 500, `white noise reads ${noise.hz} Hz`);
  const quiet = trackStats([new Float32Array(rate)], rate);
  assert.equal(quiet.rmsDb, -Infinity);
});

test('oddities flags a broadband channel, a channel over the bond notes, and an early cue', () => {
  const t = (rmsDb, hz = 300) => ({ rmsDb, loudDb: rmsDb + 3, peakDb: rmsDb + 10, hz });
  const off = { rmsDb: -Infinity, loudDb: -Infinity, peakDb: -Infinity, hz: NaN };
  const mix = { output: t(-30), pad: t(-40), formed: t(-35), broken: off, clicks: t(-32, 2500) };
  Object.assign(mix, { strum: off, cue: off, noise: t(-38, 9000), sum: t(-30) });
  const counts = { notes: 4, clicks: 3, strums: 2, cues: 1 };
  const c = { mix, counts, overCeiling: 0, cuesS: [0.2], perSecond: [], rmsTimeline: {} };
  const odd = oddities(c).join('\n');
  assert.match(odd, /noise reads 9000 Hz: broadband/);
  assert.match(odd, /the noise channel sounds/);
  assert.match(odd, /clicks \(RMS -32\) is louder than the bond notes/);
  assert.match(odd, /2 strums played, channel silent/);
  assert.match(odd, /reaction cue at 0.2 s/);
  assert.doesNotMatch(odd, /pad|bond notes played/);
  const sh = shares(mix);
  assert.ok(Math.abs(Object.values(sh).reduce((a, b) => a + b, 0) - 100) < 1e-9);
  assert.ok(sh.clicks > sh.formed && sh.formed > sh.pad);
});

test('the baseline is copied once, then compared by file name', () => {
  const root = mkdtempSync(join(tmpdir(), 'clips-'));
  const [out, dir] = [join(root, 'out'), join(root, 'cp18')];
  mkdirSync(out);
  const run = { at: 'then', clips: [{ file: 'x/knallgas.wav', peakDb: -7.7, rmsDb: -21.9 }] };
  writeFileSync(join(out, 'clips.json'), JSON.stringify(run));
  writeFileSync(join(out, 'knallgas.wav'), '');
  writeFileSync(join(out, 'notes.txt'), '');
  assert.deepEqual(keepBaseline(out, dir).sort(), ['clips.json', 'knallgas.wav']);
  assert.deepEqual(keepBaseline(out, dir), [], 'an existing baseline is never touched');
  assert.deepEqual(readdirSync(dir).sort(), ['clips.json', 'knallgas.wav']);
  const v = versus({ file: 'y/knallgas.wav', peakDb: -14.5, rmsDb: -29 }, loadBaseline(dir));
  assert.deepEqual([v.peakDb.change, v.rmsDb.change, v.at], [-6.8, -7.1, 'then']);
  assert.equal(versus({ file: 'tour.wav', peakDb: 0, rmsDb: 0 }, loadBaseline(dir)), null);
});
test('limiterReduction reads the output against the sum across the pre-delay', () => {
  const lag = Math.round(PRE_DELAY_S * rate);
  const sum = sine(440, 0.5, 2 * rate);
  const delayed = (/** @type {(i: number) => number} */ g) =>
    Float32Array.from(sum, (_, i) => (i < lag ? 0 : g(i) * sum[i - lag]));
  const idle = limiterReduction([delayed(() => 1)], [sum], rate);
  assert.deepEqual([idle.maxDb, idle.overS, idle.over3S], [0, 0, 0], 'at unity: none');
  assert.ok(Math.abs(idle.soundingS - (2 - SKIP_S)) < 0.02, `${idle.soundingS} s`);
  const held = limiterReduction([delayed((i) => (i < 1.5 * rate ? 1 : 0.5))], [sum], rate);
  assert.ok(Math.abs(held.maxDb - 6) < 0.05, `${held.maxDb} dB`);
  assert.ok(Math.abs(held.overS - 0.5) < 0.02 && Math.abs(held.over3S - 0.5) < 0.02);
  const quiet = limiterReduction([new Float32Array(rate)], [new Float32Array(rate)], rate);
  assert.deepEqual(quiet, { maxDb: 0, overS: 0, over3S: 0, soundingS: 0 }, 'silence counts not');
});
