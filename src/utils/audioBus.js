/**
 * Master_Bus (design §12, §26, Req 23.5, 23.13, 23.14, 33.24, 33.29–33.35):
 * the Mixer_Channel gains (`audioChannelBus.js`) into the submix gains
 * (ambience, events, collisions), a master gain, the fixed output gain, a
 * DynamicsCompressorNode set as a limiter, the makeup trim, a ceiling stage,
 * and the Soft_Start fade, then the destination.
 *
 *   channels ─▶ submixes ─▶ master ─▶ output ─▶ limiter ─▶ trim ─▶ ceiling ─▶ fade ─▶ destination
 *
 * Each channel gain is its fader level (0 while muted); the events and
 * collisions submixes apply the base/√N loudness law across their voices and
 * the ambience submix stays at unity; the master is the master fader times
 * the Temperature_Coupling level; the output is OUTPUT_GAIN, fixed, so the
 * balance does not move. The limiter (maximum ratio, hard knee, fast
 * attack) holds the spikes down and the trim cancels its automatic makeup
 * gain (`audioLimiter.js`), so a signal under the threshold passes at unity.
 * The ceiling is a WaveShaper whose curve never leaves ±CEILING, so the peak
 * output stays under it for every input, including the limiter's attack
 * overshoot; a GainNode can only scale, so it cannot give that guarantee.
 * The fade (`audioSoftStart.js`) stays in [0, 1], so it keeps that bound,
 * and it scales the limited output, so the limiter does not bend the
 * fade-in. A meter is tapped off each channel and off the output.
 * @module utils/audioBus
 */
import { SOFT_START_S, createSoftStart } from '#utils/audioSoftStart.js';
import { LIMITER, OUTPUT_GAIN, ceilingCurve, makeupTrim } from '#utils/audioLimiter.js';
import { channelGains } from '#utils/audioChannels.js';
import { buildChannels } from '#utils/audioChannelBus.js';
import { tapMeter } from '#utils/audioMeter.js';

export {
  CEILING,
  CEILING_DB,
  CEILING_KNEE,
  LIMITER,
  OUTPUT_DB,
  OUTPUT_GAIN,
  ceilingCurve,
  makeupDb,
  makeupTrim,
} from '#utils/audioLimiter.js';

/** The submixes, in graph order. */
export const SUBMIXES = Object.freeze(['ambience', 'events', 'collisions']);
/** Time constant (s) of every bus gain change: smooth, no zipper noise. */
export const GAIN_SMOOTH = 0.015;

/**
 * Per-voice gain of an event submix with `n` sounding voices: base/√n, so the
 * summed loudness of n voices grows as √n (−3 dB per doubling) rather than n.
 * Fewer than one voice counts as one.
 * @param {number} n
 * @param {number} [base]
 */
export const eventGain = (n, base = 1) => base / Math.sqrt(n > 1 ? n : 1);

/**
 * @typedef {{ master: number, ambience: number, events: number, collisions: number,
 *   channels: Record<string, number> }} BusGains
 */

/**
 * Target gain of every bus node. The master is the master level times the
 * Temperature_Coupling factor `coupling` (1 when uncoupled) while enabled and
 * not muted (`muted`, or `mutes.master`), else 0; each event submix is
 * eventGain of its sounding voices, the ambience 1; each channel is its level,
 * or 0 while `mutes` mutes it.
 * @param {{ levels: Record<string, number>, enabled: boolean, muted?: boolean,
 *   mutes?: Record<string, boolean>, coupling?: number,
 *   counts?: { events?: number, collisions?: number } }} s
 * @returns {BusGains}
 */
export function busGains({ levels, enabled, muted, mutes = {}, coupling = 1, counts = {} }) {
  const on = enabled && !muted && !mutes.master;
  return {
    master: on ? levels.master * coupling : 0,
    ambience: 1,
    events: eventGain(counts.events ?? 0),
    collisions: eventGain(counts.collisions ?? 0),
    channels: channelGains(levels, mutes),
  };
}

/**
 * Build the Master_Bus on `ctx`, every gain starting at 0 (silent).
 * @param {BaseAudioContext} ctx
 * @param {number} [softStart]  the Soft_Start fade-in (s; 0 starts at once)
 */
export function buildMasterBus(ctx, softStart = SOFT_START_S) {
  const master = ctx.createGain();
  master.gain.value = 0;
  const output = ctx.createGain();
  output.gain.value = OUTPUT_GAIN;
  const limiter = ctx.createDynamicsCompressor();
  for (const [k, v] of Object.entries(LIMITER)) limiter[k].value = v;
  const trim = ctx.createGain();
  trim.gain.value = makeupTrim();
  const ceiling = ctx.createWaveShaper();
  ceiling.curve = ceilingCurve();
  const fade = ctx.createGain();
  fade.gain.value = 0;
  const soft = createSoftStart(fade.gain, { duration: softStart, fall: GAIN_SMOOTH });
  master.connect(output);
  output.connect(limiter);
  limiter.connect(trim);
  trim.connect(ceiling);
  ceiling.connect(fade);
  fade.connect(ctx.destination);
  /** @type {Record<string, GainNode>} */
  const submix = {};
  for (const name of SUBMIXES) {
    const g = ctx.createGain();
    g.gain.value = 0;
    g.connect(master);
    submix[name] = g;
  }
  const channels = buildChannels(ctx, submix, GAIN_SMOOTH);
  return {
    master,
    output,
    limiter,
    trim,
    ceiling,
    fade,
    submix,
    /** Each Mixer_Channel's gain, by name. */
    channel: channels.gain,
    /** The channel a source feeds (`audioChannelBus.js` `input`). */
    input: channels.input,
    /** The activity meters: each channel's, and the output's (`master`, after the fade). */
    meter: { master: tapMeter(ctx, fade), ...channels.meter },
    /** The Soft_Start window (s): the fade-in, and the reaction cue's hold after a fresh start. */
    softStart: soft.duration,
    /**
     * Glide every bus gain toward its target from `now`.
     * @param {BusGains} gains
     * @param {number} now
     */
    apply(gains, now) {
      master.gain.setTargetAtTime(gains.master, now, GAIN_SMOOTH);
      for (const name of SUBMIXES) submix[name].gain.setTargetAtTime(gains[name], now, GAIN_SMOOTH);
      channels.apply(gains.channels ?? {}, now);
    },
    /** Soft_Start (each enable): fade the output in from its current level. */
    fadeIn: soft.up,
    /** Each disable: cancel the fade-in and glide the output to 0. */
    fadeOut: soft.down,
  };
}
