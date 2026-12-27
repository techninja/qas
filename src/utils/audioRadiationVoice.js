/**
 * The Web Audio voice of one Particle_Birth and the Bell_Pair
 * (subatomic-expansion task 13.10; Req 36.3, 36.4, 36.6; design Component 21,
 * D22). The timbres and the tone of a birth are the pure
 * `audioRadiationTone.js`, which this module re-exports, so its importers read
 * both from here.
 *
 * Every voice is oscillators, filters and gains, with no buffer source and no
 * noise (Req 36.6). Each start keeps the `startTone` contract
 * (`{ end, osc, fade(now) }`), so the panner of `audioPanNode.js` and the
 * Radiation_Budget of task 13.12 hold one like any voice.
 * @module utils/audioRadiationVoice
 */
import {
  BELL_PAIR,
  BOW_OCTAVE,
  CHIRP_RISE,
  EXP_FLOOR,
  PLUCK_CUTOFF,
  SOFT_CUTOFF,
} from '#utils/audioRadiationTone.js';
import { holdAt, MIN_RELEASE, STEAL_FADE } from '#utils/audioTone.js';
import { pannedStart } from '#utils/audioPanNode.js';

export * from '#utils/audioRadiationTone.js';

/** @typedef {import('#utils/audioRadiationTone.js').Timbre} Timbre */
/** @typedef {import('#utils/audioRadiationTone.js').RadiationTone} RadiationTone */

/** A low-pass at `hz` from `t0`. @param {BaseAudioContext} ctx @param {number} hz @param {number} t0 */
function lowpass(ctx, hz, t0) {
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(hz, t0);
  return lp;
}
/** An oscillator of `type` at `hz` from `t0`. @param {BaseAudioContext} ctx @param {OscillatorType} type @param {number} hz @param {number} t0 */
function osc(ctx, type, hz, t0) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(hz, t0);
  return o;
}

/** The envelope on `param` from `t0`; returns its end. @param {AudioParam} param @param {Timbre} t @param {number} peak @param {number} t0 */
function envelope(param, t, peak, t0) {
  const top = t0 + t.attack;
  param.cancelScheduledValues(t0);
  param.setValueAtTime(0, t0);
  param.linearRampToValueAtTime(peak, top);
  if (t.exp) param.exponentialRampToValueAtTime(Math.max(1e-9, peak * EXP_FLOOR), top + t.decay);
  else param.linearRampToValueAtTime(0, top + t.decay);
  param.linearRampToValueAtTime(0, top + t.decay + MIN_RELEASE);
  return top + t.decay + MIN_RELEASE;
}

/**
 * Start one Radiation_Voice (or one bell of a Bell_Pair) into `dest` at `t0`.
 * @param {BaseAudioContext} ctx @param {AudioNode} dest @param {RadiationTone} tone @param {number} [t0]
 */
export function startRadiation(ctx, dest, tone, t0 = ctx.currentTime) {
  const { timbre: t, freq: f } = tone;
  const amp = ctx.createGain();
  amp.gain.value = 0;
  const end = envelope(amp.gain, t, Math.min(1, Math.max(0, tone.peak || 0)), t0);
  const type = t.voice === 'bowed' || t.voice === 'pluck' ? 'triangle' : 'sine';
  const main = osc(ctx, type, f, t0);
  /** @type {AudioNode[]} */
  const nodes = [main, amp];
  const oscs = [main];
  /** @type {AudioNode} */
  let into = amp;
  const filter = { bowed: tone.cutoff, soft: SOFT_CUTOFF, pluck: PLUCK_CUTOFF }[t.voice];
  if (filter) nodes.push((into = lowpass(ctx, filter, t0)));
  if (t.voice === 'bowed') {
    const [octave, share] = [osc(ctx, 'triangle', 2 * f, t0), ctx.createGain()];
    share.gain.value = BOW_OCTAVE / (1 + BOW_OCTAVE);
    const lead = ctx.createGain();
    lead.gain.value = 1 / (1 + BOW_OCTAVE);
    octave.connect(share).connect(into);
    main.connect(lead).connect(into);
    nodes.push(octave, share, lead);
    oscs.push(octave);
  } else main.connect(into);
  if (t.voice === 'chirp' && tone.to)
    main.frequency.exponentialRampToValueAtTime(tone.to, t0 + CHIRP_RISE.s);
  if (t.voice === 'bell') {
    const [mod, depth] = [osc(ctx, 'sine', BELL_PAIR.ratio * f, t0), ctx.createGain()];
    depth.gain.setValueAtTime(BELL_PAIR.index * BELL_PAIR.ratio * f, t0);
    mod.connect(depth).connect(main.frequency);
    nodes.push(mod, depth);
    oscs.push(mod);
  }
  if (into !== amp) into.connect(amp);
  amp.connect(dest);
  main.onended = () => nodes.forEach((n) => n.disconnect());
  for (const o of oscs) {
    o.start(t0);
    o.stop(end + MIN_RELEASE);
  }
  return {
    end,
    osc: main,
    amp,
    /** Steal: fade out from `now` over STEAL_FADE and stop. @param {number} now */
    fade(now) {
      holdAt(amp.gain, now);
      amp.gain.linearRampToValueAtTime(0, now + STEAL_FADE);
      for (const o of oscs) o.stop(now + STEAL_FADE + MIN_RELEASE);
    },
  };
}

/**
 * Start a Bell_Pair into `dest` at `t0`: the bell `tone` twice, BELL_PAIR.gap
 * apart, each through its own panner at `pans[k]` (unpanned with no pans).
 * One voice: `fade` stops both, and `osc` is the second, which ends last.
 * @param {BaseAudioContext} ctx @param {AudioNode} dest @param {RadiationTone} tone
 * @param {number} t0 @param {readonly number[] | null} [pans]
 */
export function startBellPair(ctx, dest, tone, t0, pans = null) {
  const bells = [0, 1].map((k) => {
    const start = pans ? pannedStart(startRadiation, pans[k]) : startRadiation;
    return start(ctx, dest, tone, t0 + k * BELL_PAIR.gap);
  });
  return {
    end: bells[1].end,
    osc: bells[1].osc,
    bells,
    /** Steal: fade both bells from `now`. @param {number} now */
    fade: (now) => bells.forEach((b) => b.fade(now)),
  };
}
