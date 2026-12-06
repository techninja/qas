/**
 * A noise grain (design §12, §26): a short grain of band-passed noise under
 * the same ADSR as a tone, with the `startTone` contract (`{ end,
 * fade(now) }`). Since §26 (Req 33.2, 33.8) no default sound uses it: a busy
 * Event_Aggregation bin plays a tonal strum (`audioStrum.js`), and only the
 * optional noise texture (`audioAmbienceBed.js`, behind `setNoise`, default
 * 0) builds grains.
 *
 * The noise is one seeded buffer per context, so a render repeats exactly.
 * @module utils/audioGrain
 */
import { holdAt, makeAdsr, scheduleEnvelope, MIN_RELEASE, STEAL_FADE } from '#utils/audioTone.js';

/** Noise buffer length, s. */
export const NOISE_SECONDS = 1;
/** Seconds between successive grains' read offsets into the buffer. */
const OFFSET_STEP = 0.137;

/** @type {WeakMap<object, AudioBuffer>} */
const buffers = new WeakMap();
let grains = 0;

/** @param {unknown} v @param {number} lo @param {number} hi @param {number} d */
const clamp = (v, lo, hi, d) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, +v)) : d);

/**
 * White noise in [−1, 1) from a seeded mulberry32 generator.
 * @param {Float32Array} out
 * @param {number} [seed]
 */
export function fillNoise(out, seed = 0x9e3779b9) {
  let s = seed | 0;
  for (let i = 0; i < out.length; i++) {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    out[i] = ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1;
  }
  return out;
}

/**
 * The context's noise buffer, made once.
 * @param {BaseAudioContext} ctx
 */
export function noiseBuffer(ctx) {
  let buf = buffers.get(ctx);
  if (!buf) {
    const rate = ctx.sampleRate || 48000;
    buf = ctx.createBuffer(1, Math.round(rate * NOISE_SECONDS), rate);
    fillNoise(buf.getChannelData(0));
    buffers.set(ctx, buf);
  }
  return buf;
}

/**
 * Start one grain into `dest` at `t0`: looping noise through a band-pass at
 * `grain.freq` (Hz) with quality `grain.q`, under the envelope gain.
 * @param {BaseAudioContext} ctx
 * @param {AudioNode} dest
 * @param {{ freq: number, q?: number, peak: number, env?: Partial<import('#utils/audioTone.js').Adsr> }} grain
 * @param {number} [t0]
 */
export function startGrain(ctx, dest, grain, t0 = ctx.currentTime) {
  const env = makeAdsr(grain.env);
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  src.loop = true;
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.setValueAtTime(clamp(grain.freq, 20, 20000, 1000), t0);
  band.Q.setValueAtTime(clamp(grain.q, 0.1, 30, 2), t0);
  const amp = ctx.createGain();
  amp.gain.value = 0;
  const end = scheduleEnvelope(amp.gain, t0, env, clamp(grain.peak, 0, 1, 0));
  src.connect(band);
  band.connect(amp);
  amp.connect(dest);
  src.onended = () => (src.disconnect(), band.disconnect(), amp.disconnect());
  src.start(t0, (grains++ * OFFSET_STEP) % NOISE_SECONDS);
  src.stop(end + MIN_RELEASE);
  return {
    end,
    src,
    amp,
    /** Steal: fade out from `now` over STEAL_FADE and stop. @param {number} now */
    fade(now) {
      holdAt(amp.gain, now);
      amp.gain.linearRampToValueAtTime(0, now + STEAL_FADE);
      src.stop(now + STEAL_FADE + MIN_RELEASE);
    },
  };
}
