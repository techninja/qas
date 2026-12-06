/**
 * Element_Note timbres (design §26, Req 33.13): the sustained source of one
 * Element_Note voice in its block's timbre, for the Element_Chord pad (the
 * per-species voices folded in, task 26.2) and the strum built on it. A
 * source has no envelope of its own: it feeds the caller's gain, which
 * shapes it.
 *
 * - `sine` (s-block): one sine oscillator.
 * - `triangle` (p-block): a triangle through a Butterworth low-pass at
 *   LOWPASS_RATIO × the note, which keeps the lowest overtones only.
 * - `bell` (d-block): a soft two-operator FM bell. A sine modulator at a
 *   whole-number ratio of the note swings the sine carrier's frequency by an
 *   index that strikes high and settles low, so the onset rings and the held
 *   tone stays near a sine with harmonic, consonant partials.
 * - `softBell` (f-block): the same at a lower ratio and index.
 *
 * An unknown timbre plays as a sine.
 * @module utils/audioTimbre
 */

/** @typedef {'sine' | 'triangle' | 'bell' | 'softBell'} Timbre */
/**
 * An FM bell: the modulator at `ratio` × the note; the modulation index (peak
 * deviation over the modulator frequency) starts at `strike` and settles to
 * `sustain` with time constant `settle` s.
 * @typedef {{ ratio: number, strike: number, sustain: number, settle: number }} Bell
 */

/** The triangle's low-pass cutoff as a multiple of the note, and its ceiling (Hz). */
export const LOWPASS_RATIO = 3;
export const LOWPASS_MAX = 6000;
/**
 * Butterworth Q (no resonant peak at the cutoff) as a Web Audio lowpass reads
 * it: in dB, so 20·log10(√½) ≈ −3.01 dB is the linear Q of √½.
 */
export const LOWPASS_Q = 20 * Math.log10(Math.SQRT1_2);
/** @type {Readonly<Record<'bell' | 'softBell', Readonly<Bell>>>} */
export const BELLS = Object.freeze({
  bell: Object.freeze({ ratio: 3, strike: 1.2, sustain: 0.3, settle: 0.25 }),
  softBell: Object.freeze({ ratio: 2, strike: 0.6, sustain: 0.15, settle: 0.4 }),
});

/** The low-pass cutoff (Hz) of a triangle at `f` Hz. @param {number} f */
export const cutoffOf = (f) => Math.min(LOWPASS_MAX, LOWPASS_RATIO * f);

/**
 * A sustained source in `timbre` at `freq` Hz into `dest`, started at `t0`.
 * `setFreq` glides it (and its filter or modulator) to a new note; `stop`
 * ends it; once it has ended it disconnects its nodes and calls `onended`.
 * @param {BaseAudioContext} ctx
 * @param {AudioNode} dest
 * @param {Timbre | string | undefined} timbre
 * @param {number} freq
 * @param {number} t0
 */
export function startTimbre(ctx, dest, timbre, freq, t0) {
  const osc = ctx.createOscillator();
  osc.type = timbre === 'triangle' ? 'triangle' : 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  /** @type {AudioNode[]} */
  const nodes = [osc];
  const oscs = [osc];
  /** @type {((f: number, now: number, tau: number) => void)[]} */
  const follow = [(f, now, tau) => osc.frequency.setTargetAtTime(f, now, tau)];
  /** @type {AudioNode} */
  let out = osc;
  if (timbre === 'triangle') {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.setValueAtTime(LOWPASS_Q, t0);
    lp.frequency.setValueAtTime(cutoffOf(freq), t0);
    follow.push((f, now, tau) => lp.frequency.setTargetAtTime(cutoffOf(f), now, tau));
    osc.connect(lp);
    nodes.push((out = lp));
  }
  const bell = timbre === 'bell' || timbre === 'softBell' ? BELLS[timbre] : null;
  if (bell) {
    const mod = ctx.createOscillator();
    const depth = ctx.createGain();
    /** Peak deviation (Hz) at index `i` for a note at `f` Hz. */
    const dev = (/** @type {number} */ f, /** @type {number} */ i) => i * bell.ratio * f;
    mod.frequency.setValueAtTime(bell.ratio * freq, t0);
    depth.gain.setValueAtTime(dev(freq, bell.strike), t0);
    depth.gain.setTargetAtTime(dev(freq, bell.sustain), t0, bell.settle);
    mod.connect(depth);
    depth.connect(osc.frequency);
    follow.push((f, now, tau) => {
      mod.frequency.setTargetAtTime(bell.ratio * f, now, tau);
      depth.gain.setTargetAtTime(dev(f, bell.sustain), now, tau);
    });
    nodes.push(mod, depth);
    oscs.push(mod);
  }
  out.connect(dest);
  const voice = {
    /** Called once the source has ended and disconnected. @type {(() => void) | null} */
    onended: null,
    /** Glide to `f` Hz from `now`, time constant `tau` s. @param {number} f @param {number} now @param {number} tau */
    setFreq(f, now, tau) {
      for (const fn of follow) fn(f, now, tau);
    },
    /** Stop every oscillator at `when`. @param {number} when */
    stop(when) {
      for (const o of oscs) o.stop(when);
    },
  };
  osc.onended = () => {
    for (const n of nodes) n.disconnect();
    voice.onended?.();
  };
  for (const o of oscs) o.start(t0);
  return voice;
}
