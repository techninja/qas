/**
 * The audio feedback clips' WAV encoding and level statistics (task 17.6):
 * the 16-bit PCM header and sample mapping, the peak and RMS in dBFS of
 * known signals, and the page's base64 channel round trip.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countOver, encodeWav, float32FromBase64, levels, rmsTimeline } from './audioClipsWav.js';

const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);

test('encodeWav writes a 16-bit stereo PCM RIFF with clamped, interleaved samples', () => {
  const left = Float32Array.from([0, 1, -1, 0.5]);
  const right = Float32Array.from([2, -2, NaN, -0.5]);
  const wav = encodeWav([left, right], 48000);
  assert.equal(wav.length, 44 + 4 * 2 * 2);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.readUInt32LE(4), wav.length - 8);
  assert.equal(wav.toString('ascii', 8, 16), 'WAVEfmt ');
  const [u16, u32] = [(o) => wav.readUInt16LE(o), (o) => wav.readUInt32LE(o)];
  // fmt size, PCM, channels, rate, byte rate, block align, bits per sample
  const fmt = [u32(16), u16(20), u16(22), u32(24), u32(28), u16(32), u16(34)];
  assert.deepEqual(fmt, [16, 1, 2, 48000, 48000 * 4, 4, 16]);
  assert.equal(wav.toString('ascii', 36, 40), 'data');
  assert.equal(wav.readUInt32LE(40), 16);
  const samples = Array.from({ length: 8 }, (_, i) => wav.readInt16LE(44 + i * 2));
  assert.deepEqual(samples, [0, 32767, 32767, -32768, -32768, 0, 16384, -16384]);
});

test('levels and the RMS timeline give the dBFS of known signals', () => {
  const rate = 1000;
  const sine = Float32Array.from(
    { length: rate },
    (_, i) => 0.5 * Math.sin((2 * Math.PI * i) / 50),
  );
  const L = levels([sine, sine]);
  close(L.peak, 0.5, 1e-3);
  close(L.rmsDb, 20 * Math.log10(0.5 / Math.SQRT2), 1e-3); // −9.03 dBFS
  const silent = new Float32Array(rate);
  assert.equal(levels([silent]).rmsDb, -Infinity);
  const half = Float32Array.from({ length: rate }, (_, i) => (i < rate / 2 ? 0 : 1));
  assert.deepEqual(rmsTimeline([half], rate, 0.5), [-Infinity, 0]);
  assert.equal(countOver([half, sine], 0.9), rate / 2);
});

test('float32FromBase64 restores the page channel bytes exactly', () => {
  const ch = Float32Array.from([0, 0.25, -1, 3.5e-8, Math.PI]);
  const b64 = Buffer.from(ch.buffer).toString('base64');
  assert.deepEqual(float32FromBase64(b64), ch);
});
