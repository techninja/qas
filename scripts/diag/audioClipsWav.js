/**
 * WAV encoding and level statistics of the audio feedback clips
 * (`audioClips.js`, canvas-first-ui task 17.6): 16-bit PCM WAV from Float32
 * channels, the peak and RMS in dBFS, the per-window RMS timeline, and the
 * count of samples at or over a level (the Master_Bus ceiling).
 * @module scripts/diag/audioClipsWav
 */

/** dBFS of a linear amplitude: 0 dBFS at 1, −Infinity at 0. @param {number} x */
export const dbfs = (x) => 20 * Math.log10(x);

/**
 * Peak and RMS over every sample of every channel.
 * @param {Float32Array[]} channels
 * @returns {{ peak: number, rms: number, peakDb: number, rmsDb: number }}
 */
export function levels(channels) {
  let [peak, sum, n] = [0, 0, 0];
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) {
      const v = ch[i];
      if (Math.abs(v) > peak) peak = Math.abs(v);
      sum += v * v;
    }
    n += ch.length;
  }
  const rms = n ? Math.sqrt(sum / n) : 0;
  return { peak, rms, peakDb: dbfs(peak), rmsDb: dbfs(rms) };
}

/**
 * RMS (dBFS, rounded to 0.1 dB) of each `win`-second window, both channels together.
 * @param {Float32Array[]} channels @param {number} rate @param {number} [win]
 */
export function rmsTimeline(channels, rate, win = 0.5) {
  const step = Math.max(1, Math.round(win * rate));
  const out = [];
  for (let s = 0; s < channels[0].length; s += step) {
    const { rmsDb } = levels(channels.map((c) => c.subarray(s, s + step)));
    out.push(Math.round(rmsDb * 10) / 10);
  }
  return out;
}

/**
 * Samples whose magnitude is at or above `limit`.
 * @param {Float32Array[]} channels @param {number} limit
 */
export const countOver = (channels, limit) =>
  channels.reduce((n, ch) => n + ch.filter((v) => Math.abs(v) >= limit).length, 0);

/**
 * A 16-bit PCM WAV (RIFF, little-endian, interleaved) of `channels` at
 * `rate` Hz; samples are clamped to [−1, 1].
 * @param {Float32Array[]} channels  equal lengths
 * @param {number} rate
 * @returns {Buffer}
 */
export function encodeWav(channels, rate) {
  const nCh = channels.length;
  const len = channels[0]?.length ?? 0;
  const block = nCh * 2;
  const data = len * block;
  const buf = Buffer.alloc(44 + data);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + data, 4);
  buf.write('WAVEfmt ', 8, 'ascii');
  buf.writeUInt32LE(16, 16); // fmt chunk size
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(nCh, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * block, 28);
  buf.writeUInt16LE(block, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(data, 40);
  let o = 44;
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < nCh; c++) {
      const v = Math.max(-1, Math.min(1, channels[c][i] || 0));
      buf.writeInt16LE(Math.round(v < 0 ? v * 0x8000 : v * 0x7fff), o);
      o += 2;
    }
  }
  return buf;
}

/** A Float32Array from the base64 of its bytes (the page's rendered channel). @param {string} b64 */
export function float32FromBase64(b64) {
  const b = Buffer.from(b64, 'base64');
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
}
