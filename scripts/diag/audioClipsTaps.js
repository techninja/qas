/**
 * The per-Mixer_Channel recorder of the audio feedback clips (`audioClips.js`,
 * canvas-first-ui task 26.7), run in the clip page (`audioClipsPage.js`
 * serves this file at `/__diag/`). An AnalyserNode sees about 21 ms at a
 * time, so it cannot meter a whole offline render; instead the
 * OfflineAudioContext renders one stereo pair per track (TRACKS): the
 * engine's output, then each Mixer_Channel's share of it, then the
 * pre-limiter sum (the master gain's output).
 *
 *   channel gain ─▶ submix copy ─▶ master × output copy ─▶ splitter ─▶ merger (its pair)
 *   output gain  ─────────────────▶ stereo              ─▶ splitter ─▶ merger (last pair)
 *
 * Each copy repeats its submix's and the master's setTargetAtTime calls
 * (`bus.apply` is wrapped) times the fixed output gain, so a channel's
 * track is what it adds to the output before the limiter, the makeup trim,
 * the ceiling and the Soft_Start fade; the channel tracks sum to the `sum`
 * track (the output gain's output), and the output equals it wherever the
 * limiter is idle (under its threshold the trim cancels the makeup gain).
 * `trackStats` is pure and runs in node too.
 * @module scripts/diag/audioClipsTaps
 */
import { CHANNELS, CHANNEL_NAMES } from '#utils/audioChannels.js';
import { GAIN_SMOOTH } from '#utils/audioBus.js';

/** The rendered tracks, one stereo pair each, in channel order. */
export const TRACKS = Object.freeze(['output', ...CHANNEL_NAMES, 'sum']);
/** The OfflineAudioContext channel count the recorder needs. */
export const TAP_CHANNELS = 2 * TRACKS.length;
/** The window (s) of a track's loudest-stretch RMS. */
export const LOUD_WIN = 0.5;

const db = (/** @type {number} */ x) => Math.round(20 * Math.log10(x) * 10) / 10;

/**
 * A track's levels over both channels: RMS, the loudest LOUD_WIN window's
 * RMS, and the peak (dBFS, −Infinity when silent), and the RMS frequency:
 * the frequency of the sine with the same RMS slope-to-level ratio, exact
 * for a pure tone (Hz, NaN when silent; white noise reads a quarter of the
 * rate, 12 kHz at 48 kHz).
 * @param {Float32Array[]} chans
 * @param {number} rate
 */
export function trackStats(chans, rate) {
  const win = Math.max(1, Math.round(LOUD_WIN * rate));
  let [sum, slope, peak, n, loud] = [0, 0, 0, 0, 0];
  const wins = new Float64Array(Math.ceil((chans[0]?.length ?? 0) / win));
  for (const ch of chans) {
    for (let i = 0; i < ch.length; i++) {
      const v = ch[i];
      sum += v * v;
      wins[(i / win) | 0] += v * v;
      if (Math.abs(v) > peak) peak = Math.abs(v);
      if (i) slope += (v - ch[i - 1]) ** 2;
    }
    n += ch.length;
  }
  for (let w = 0; w < wins.length; w++) {
    const len = Math.min(win, (chans[0]?.length ?? 0) - w * win) * chans.length;
    loud = Math.max(loud, wins[w] / len);
  }
  const ratio = Math.sqrt(slope / sum);
  const hz = sum > 0 ? (rate / Math.PI) * Math.asin(Math.min(1, ratio / 2)) : NaN;
  return {
    rmsDb: db(n ? Math.sqrt(sum / n) : 0),
    loudDb: db(Math.sqrt(loud)),
    peakDb: db(peak),
    hz: Math.round(hz),
  };
}

/** A GainNode that up-mixes to stereo as the destination does (a mono source to both sides). */
function stereoGain(/** @type {BaseAudioContext} */ ctx) {
  const g = ctx.createGain();
  Object.assign(g, { channelCount: 2, channelCountMode: 'explicit' });
  g.channelInterpretation = 'speakers';
  return g;
}

/**
 * Record every track of `engine` (enabled, so its Master_Bus exists) on
 * `ctx`, an OfflineAudioContext of TAP_CHANNELS channels. Call right after
 * `enable()`: it re-applies the enable's gain targets to the copies too.
 * @param {OfflineAudioContext} ctx
 * @param {ReturnType<typeof import('#utils/audioEngine.js').createAudioEngine>} engine
 */
export function tapChannels(ctx, engine) {
  const bus = engine.bus;
  const merger = ctx.createChannelMerger(TAP_CHANNELS);
  merger.connect(ctx.destination); // the output itself fills channels 0–1
  const into = (/** @type {AudioNode} */ node, /** @type {number} */ track) => {
    const split = ctx.createChannelSplitter(2);
    node.connect(split);
    split.connect(merger, 0, 2 * track);
    split.connect(merger, 1, 2 * track + 1);
  };
  const copies = CHANNEL_NAMES.map((name, i) => {
    const [sub, master] = [ctx.createGain(), stereoGain(ctx)];
    sub.gain.value = master.gain.value = 0;
    bus.channel[name].connect(sub);
    sub.connect(master);
    into(master, i + 1);
    return { submix: CHANNELS[name].submix, sub, master };
  });
  const sum = stereoGain(ctx);
  const output = bus.output ?? bus.master; // the fixed output gain, when the bus has one
  const gain = bus.output ? bus.output.gain.value : 1;
  output.connect(sum);
  into(sum, TRACKS.length - 1);
  const apply = bus.apply;
  bus.apply = (gains, now) => {
    apply(gains, now);
    for (const c of copies) {
      c.sub.gain.setTargetAtTime(gains[c.submix], now, GAIN_SMOOTH);
      c.master.gain.setTargetAtTime(gains.master * gain, now, GAIN_SMOOTH);
    }
  };
  engine.update();
}

/**
 * Every track's `trackStats` of a recorder render.
 * @param {AudioBuffer} out
 * @returns {Record<string, ReturnType<typeof trackStats>>}
 */
export function mixStats(out) {
  const pair = (/** @type {number} */ t) => [2 * t, 2 * t + 1].map((c) => out.getChannelData(c));
  return Object.fromEntries(TRACKS.map((name, t) => [name, trackStats(pair(t), out.sampleRate)]));
}

/** The base64 of a Float32Array's bytes (the page hands node the output this way). */
export function toBase64(/** @type {Float32Array} */ f32) {
  const u8 = new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength);
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000)
    s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
