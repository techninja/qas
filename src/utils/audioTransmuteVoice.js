/**
 * The transmutation gesture's Web Audio voice (subatomic-expansion task
 * 13.13; Req 38.2, 38.3, 39.1–39.4; design Component 22): one Plan
 * (`audioTransmutePlan.js`) into `dest` from `t0`, as one voice.
 *
 * - Each plan note (a motif onset, a heavy onset's sub-octave sine, a grace,
 *   an IT strike, a grace's note) is a gain envelope (a linear attack to its
 *   level × the peak, linear to 0 at its length) over a sustained source in
 *   its block timbre (`audioTimbre.js` `startTimbre`).
 * - The glide is one envelope over a low-pass over two sources, the old and
 *   the new block timbre (one when they agree), crossfading linearly over
 *   the glide. From f₀ it holds, then each source approaches f₁ with time
 *   constant glide/GLIDE_TAUS (within 0.7 % of the distance by the glide's
 *   end), then steps to the Lift or Settle note, where the envelope drops to
 *   the tail level and falls to 0 while the low-pass sweeps (opening for a
 *   Lift, closing for a Settle) over the tail.
 * - A strum plan plays through `audioStrumVoice.js`.
 *
 * Oscillators, filters and gains only, with no buffer source (Req 36.6).
 * The handle keeps the `startTone` contract (`{ end, src, fade(now) }`), so
 * `audioPanNode.js` pans it and the budget steals it as one voice: `fade`
 * stops every part, and `src.onended` fires once every source has ended.
 * @module utils/audioTransmuteVoice
 */
import { startTimbre } from '#utils/audioTimbre.js';
import { noteToFreq } from '#utils/audioScale.js';
import { holdAt, MIN_RELEASE, STEAL_FADE } from '#utils/audioTone.js';
import { startStrum } from '#utils/audioStrumVoice.js';

/** The glide's time constants per glide length: e^−5, 0.7 % of the distance left at its end. */
export const GLIDE_TAUS = 5;
/** The step to the tail note: its time constant, and the envelope's drop to the tail level (s). */
export const TAIL_TAU = 0.004;
export const TAIL_DROP = 0.005;

/** @param {unknown} v */
const unit = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, +v)) : 0);

/**
 * Start plan `plan` into `dest` at `t0`.
 * @param {BaseAudioContext} ctx @param {AudioNode} dest
 * @param {import('#utils/audioTransmutePlan.js').Plan | ReturnType<typeof import('#utils/audioTransmutePlan.js').strumPlan>} plan
 * @param {number} [t0]
 */
export function startGesture(ctx, dest, plan, t0 = ctx.currentTime) {
  if (plan.kind === 'strum') return startStrum(ctx, dest, /** @type {any} */ (plan), t0);
  const p = /** @type {import('#utils/audioTransmutePlan.js').Plan} */ (plan);
  const peak = unit(p.peak);
  /** Fires once every source has ended. @type {{ onended: ((ev?: Event) => void) | null }} */
  const src = { onended: null };
  /** @type {{ amp: GainNode, voices: ReturnType<typeof startTimbre>[] }[]} */
  const parts = [];
  let left = 0;
  /** Start `timbre` at `hz` into `into` at `at` until `stop`; counts it. */
  const source = (
    /** @type {AudioNode} */ into,
    /** @type {string} */ timbre,
    /** @type {number} */ hz,
    /** @type {number} */ at,
    /** @type {number} */ stop,
    /** @type {() => void} */ ended,
  ) => {
    // prettier-ignore
    const v = startTimbre(ctx, into, timbre, hz, at);
    v.stop(stop);
    left++;
    v.onended = () => {
      ended();
      if (--left === 0) src.onended?.();
    };
    return v;
  };
  for (const n of p.notes) {
    const [at, amp] = [t0 + n.at, ctx.createGain()];
    amp.gain.value = 0;
    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(peak * unit(n.level), at + n.attack);
    amp.gain.linearRampToValueAtTime(0, at + n.dur);
    amp.connect(dest);
    const end = at + n.dur + MIN_RELEASE;
    parts.push({ amp, voices: [source(amp, n.timbre, noteToFreq(n.midi), at, end, () => amp.disconnect())] }); // prettier-ignore
  }
  if (p.glide) parts.push(startGlide(ctx, dest, p.glide, peak, t0, source));
  return {
    end: t0 + p.end,
    src,
    parts,
    /** Steal: fade every part from `now` over STEAL_FADE and stop it. @param {number} now */
    fade(now) {
      for (const { amp, voices } of parts) {
        holdAt(amp.gain, now);
        amp.gain.linearRampToValueAtTime(0, now + STEAL_FADE);
        for (const v of voices) v.stop(now + STEAL_FADE + MIN_RELEASE);
      }
    },
  };
}

/**
 * The glide body: the envelope, the low-pass and the crossfading sources.
 * @param {BaseAudioContext} ctx @param {AudioNode} dest
 * @param {import('#utils/audioTransmutePlan.js').PlanGlide} g @param {number} peak @param {number} t0
 * @param {(into: AudioNode, timbre: string, hz: number, at: number, stop: number, ended: () => void) => ReturnType<typeof startTimbre>} source
 */
function startGlide(ctx, dest, g, peak, t0, source) {
  const at = t0 + g.at;
  const [glideAt, tailAt] = [at + g.hold, at + g.hold + g.glide];
  const end = tailAt + g.tail.dur;
  const [top, amp, lp] = [peak * unit(g.level), ctx.createGain(), ctx.createBiquadFilter()];
  amp.gain.value = 0;
  amp.gain.setValueAtTime(0, at);
  amp.gain.linearRampToValueAtTime(top, at + g.attack);
  amp.gain.linearRampToValueAtTime(top, tailAt);
  amp.gain.linearRampToValueAtTime(top * unit(g.tail.level), tailAt + TAIL_DROP);
  amp.gain.linearRampToValueAtTime(0, end);
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(g.lp[0], at);
  lp.frequency.setValueAtTime(g.lp[0], tailAt);
  lp.frequency.exponentialRampToValueAtTime(g.lp[1], end);
  lp.connect(amp);
  amp.connect(dest);
  const timbres = g.timbres[0] === g.timbres[1] ? [g.timbres[0]] : g.timbres;
  const [f1, tail] = [noteToFreq(g.to), noteToFreq(g.tail.midi)];
  let open = timbres.length;
  const voices = timbres.map((timbre, k) => {
    const mix = ctx.createGain();
    if (timbres.length > 1) {
      mix.gain.setValueAtTime(k ? 0 : 1, glideAt);
      mix.gain.linearRampToValueAtTime(k ? 1 : 0, tailAt);
    }
    mix.connect(lp);
    const done = () => {
      mix.disconnect();
      if (--open === 0) [lp, amp].forEach((n) => n.disconnect());
    };
    const v = source(mix, timbre, noteToFreq(g.from), at, end + MIN_RELEASE, done);
    v.setFreq(f1, glideAt, g.glide / GLIDE_TAUS);
    v.setFreq(tail, tailAt, TAIL_TAU);
    return v;
  });
  return { amp, voices };
}
