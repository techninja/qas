/**
 * The optional noise texture (design §12, §26, Req 23.15, 33.2, 33.31): the
 * filtered-noise bed that was the default Ambient_Bed until task 26.2, now
 * built only behind the non-default noise Mixer_Channel (`audioAmbience.js`
 * `setNoise`, default 0, so the default graph has no noise source). It is a
 * granular texture of soft, band-passed noise grains (`audioGrain.js`
 * `startGrain` over its seeded noise buffer) into the noise channel's gain,
 * outside the Voice_Budget. Its heat h in [0, 1] (the fixed NOISE_HEAT of
 * `audioAmbience.js`, so no temperature drives it, Req 33.4) sets
 *  - the density: BED_RATE·h grains per second, sparse soft puffs at a low
 *    heat and an overlapping wash at a high one, and
 *  - the brightness: the band centre BED_BAND.lo·(hi/lo)^h, 220 Hz to 2.2 kHz.
 * Each grain's peak is BED_PEAK/√overlap (the expected number of grains
 * sounding at once, at least 1), so a denser texture is smoother, not
 * louder: the level comes from the noise channel's fader, the master and
 * the Temperature_Coupling.
 *
 * Grains start only from a Snapshot frame, so with no Snapshot (a paused sim)
 * the texture is quiet once its last grain ends; `stop` fades every grain at
 * once. The start times and the band jitter come from a seeded table, so a
 * render repeats.
 * @module utils/audioAmbienceBed
 */
import { fillNoise, startGrain } from '#utils/audioGrain.js';

/** Grains per second at full heat. */
export const BED_RATE = 24;
/** Band centre (Hz) at heat 0 and at heat 1. */
export const BED_BAND = Object.freeze({ lo: 220, hi: 2200 });
/** Band-pass quality: broad, a soft wash rather than a whistle. */
export const BED_Q = 0.8;
/** Peak gain of a lone grain. */
export const BED_PEAK = 0.6;
/** Band jitter per grain, ± octaves. */
export const BED_JITTER = 0.25;
/** A soft grain: a slow attack and release, so no clicks. */
export const BED_ENV = Object.freeze({
  attack: 0.08,
  decay: 0,
  sustain: 1,
  hold: 0.06,
  release: 0.14,
});
/** Seconds one grain sounds (0.28). */
export const GRAIN_SECONDS = BED_ENV.attack + BED_ENV.decay + BED_ENV.hold + BED_ENV.release;
/** Most grains started in one frame, so a long gap between frames does not burst. */
export const MAX_PER_FRAME = 4;
/** Frame interval (s) assumed when the caller has none (the first frame). */
const FRAME_DT = 1 / 60;
/** Seeded jitter in [−1, 1). */
const JITTER = fillNoise(new Float32Array(97), 0x2545f491);

/** Heat clamped to [0, 1]; NaN is 0. @param {number} h */
const unit = (h) => (h > 0 ? Math.min(1, h) : 0);

/**
 * One bed grain at heat `h`, its band moved by `j` (in [−1, 1]) times
 * BED_JITTER octaves.
 * @param {number} h
 * @param {number} [j]
 * @returns {{ freq: number, q: number, peak: number, env: import('#utils/audioTone.js').Adsr }}
 */
export function bedGrain(h, j = 0) {
  const u = unit(h);
  const overlap = BED_RATE * u * GRAIN_SECONDS;
  return {
    freq: BED_BAND.lo * (BED_BAND.hi / BED_BAND.lo) ** u * 2 ** (BED_JITTER * j),
    q: BED_Q,
    peak: BED_PEAK / Math.sqrt(Math.max(1, overlap)),
    env: BED_ENV,
  };
}

/**
 * A bed into `dest`; call `update` once per Snapshot frame.
 * @param {BaseAudioContext} ctx
 * @param {AudioNode} dest
 */
export function createAmbientBed(ctx, dest) {
  /** @type {ReturnType<typeof startGrain>[]} */
  let live = [];
  let due = 0.5;
  let k = 0;
  const rand = () => JITTER[k++ % JITTER.length];
  return {
    /** Grains sounding or scheduled. */
    get size() {
      return live.length;
    },
    /**
     * Start this frame's grains at heat `h`, spread over the next `dt` s.
     * @param {number} h
     * @param {number} now - audio clock, s
     * @param {number} [dt] - time since the last frame, s
     * @returns {number} grains started
     */
    update(h, now, dt) {
      const step = dt > 0 ? dt : FRAME_DT;
      const u = unit(h);
      live = live.filter((g) => g.end > now);
      due = Math.min(MAX_PER_FRAME, due + BED_RATE * u * step);
      let n = 0;
      for (; due >= 1; due--, n++) {
        const t0 = now + (step * (1 + rand())) / 2;
        live.push(startGrain(ctx, dest, bedGrain(u, rand()), t0));
      }
      return n;
    },
    /** Fade every grain from `now` and start afresh (audio toggled off). @param {number} now */
    stop(now) {
      for (const g of live) g.fade(now);
      live = [];
      due = 0.5;
    },
  };
}
