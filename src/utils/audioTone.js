/**
 * Audio_Engine voices (design §12): an ADSR envelope, as pure math and as the
 * matching AudioParam schedule, over one simple oscillator.
 *
 * The envelope is piecewise linear (attack ramp, decay ramp to the sustain
 * level, a sustain hold, release ramp), so `envelopeAt` and the scheduled
 * `linearRampToValueAtTime` points describe the same curve.
 * @module utils/audioTone
 */

/**
 * Seconds per stage; `sustain` is a fraction of the peak, held for `hold` s.
 * @typedef {{ attack: number, decay: number, sustain: number, hold: number, release: number }} Adsr
 */

/**
 * One event voice: the oscillator's start frequency (Hz) and wave, an optional
 * exponential glide to `freq·glide` over the sounding part, the peak gain, and
 * the envelope.
 * @typedef {{ freq: number, type?: OscillatorType, glide?: number, peak: number, env: Adsr }} Tone
 */

/** Shortest attack and release (s): a zero-length ramp clicks. */
export const MIN_ATTACK = 0.002;
export const MIN_RELEASE = 0.005;
/** Fade (s) of a stolen voice: quick, but long enough not to click. */
export const STEAL_FADE = 0.012;

/** A short percussive pluck: the default event envelope. */
export const DEFAULT_ADSR = Object.freeze({
  attack: 0.004,
  decay: 0.08,
  sustain: 0.35,
  hold: 0.04,
  release: 0.12,
});

/** @param {unknown} v @param {number} lo @param {number} hi @param {number} d */
const clamp = (v, lo, hi, d) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, +v)) : d);

/**
 * A safe envelope: every stage finite and ≥ 0 (at most 10 s), attack and
 * release at least their minimum, sustain in [0, 1]; missing stages default.
 * @param {Partial<Adsr>} [env]
 * @returns {Adsr}
 */
export function makeAdsr(env = {}) {
  const d = DEFAULT_ADSR;
  return {
    attack: clamp(env.attack, MIN_ATTACK, 10, d.attack),
    decay: clamp(env.decay, 0, 10, d.decay),
    sustain: clamp(env.sustain, 0, 1, d.sustain),
    hold: clamp(env.hold, 0, 10, d.hold),
    release: clamp(env.release, MIN_RELEASE, 10, d.release),
  };
}

/** @param {Adsr} env @returns {number} total length in seconds */
export const envelopeLength = (env) => env.attack + env.decay + env.hold + env.release;

/**
 * Envelope gain `t` seconds after its start: 0 before the start and after the
 * release, never above `peak`.
 * @param {number} t
 * @param {Adsr} env
 * @param {number} [peak]
 */
export function envelopeAt(t, env, peak = 1) {
  const { attack: a, decay: d, sustain: s, hold: h, release: r } = env;
  if (!(t > 0)) return 0;
  if (t < a) return (peak * t) / a;
  if ((t -= a) < d) return peak * (1 - ((1 - s) * t) / d);
  if ((t -= d) < h) return peak * s;
  if ((t -= h) < r) return peak * s * (1 - t / r);
  return 0;
}

/**
 * Schedule the envelope on a gain AudioParam from `t0`; returns the end time.
 * @param {AudioParam} param
 * @param {number} t0
 * @param {Adsr} env
 * @param {number} peak
 */
export function scheduleEnvelope(param, t0, env, peak) {
  const { attack: a, decay: d, sustain: s, hold: h, release: r } = env;
  param.cancelScheduledValues(t0);
  param.setValueAtTime(0, t0);
  param.linearRampToValueAtTime(peak, t0 + a);
  param.linearRampToValueAtTime(peak * s, t0 + a + d);
  param.setValueAtTime(peak * s, t0 + a + d + h);
  param.linearRampToValueAtTime(0, t0 + a + d + h + r);
  return t0 + a + d + h + r;
}

/**
 * Freeze a param at its current value from `now` (cancelAndHoldAtTime where
 * the browser has it), so a following ramp starts without a jump.
 * @param {AudioParam} param
 * @param {number} now
 */
export function holdAt(param, now) {
  if (typeof param.cancelAndHoldAtTime === 'function') return void param.cancelAndHoldAtTime(now);
  const v = param.value;
  param.cancelScheduledValues(now);
  param.setValueAtTime(v, now);
}

/**
 * Start one voice into `dest` at `t0`: an oscillator through its envelope gain.
 * @param {BaseAudioContext} ctx
 * @param {AudioNode} dest
 * @param {Tone} tone
 * @param {number} [t0]
 */
export function startTone(ctx, dest, tone, t0 = ctx.currentTime) {
  const env = makeAdsr(tone.env);
  const freq = clamp(tone.freq, 20, 20000, 440);
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = tone.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  const glide = clamp(tone.glide, 0.05, 20, 1);
  const sounding = env.attack + env.decay + env.hold;
  if (glide !== 1) osc.frequency.exponentialRampToValueAtTime(freq * glide, t0 + sounding);
  amp.gain.value = 0;
  const end = scheduleEnvelope(amp.gain, t0, env, clamp(tone.peak, 0, 1, 0));
  osc.connect(amp);
  amp.connect(dest);
  osc.onended = () => (osc.disconnect(), amp.disconnect());
  osc.start(t0);
  osc.stop(end + MIN_RELEASE);
  return {
    end,
    osc,
    amp,
    /** Steal: fade out from `now` over STEAL_FADE and stop. @param {number} now */
    fade(now) {
      holdAt(amp.gain, now);
      amp.gain.linearRampToValueAtTime(0, now + STEAL_FADE);
      osc.stop(now + STEAL_FADE + MIN_RELEASE);
    },
  };
}
