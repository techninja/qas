/**
 * The Radiation_Timbres and the Bell_Pair (subatomic-expansion task 13.10;
 * Req 36.3, 36.4, 36.6; design Component 21, D22): the Web Audio voice of
 * one Particle_Birth, its timbre naming the kind and its pitch the energy
 * (`audioRadiationMap.js`).
 *
 * | kind | timbre | envelope | peak vs a Bond_Note |
 * | α | bowed: a triangle and its octave at 0.35, low-passed from 500 Hz (2 MeV) to 1500 Hz (20 MeV) | 15 ms attack, 160 ms decay | −6 dB |
 * | e⁻, e⁺ | chirp: a sine gliding up two scale degrees over 30 ms | 2 ms, 50 ms | −10 dB |
 * | γ, X | ping: a pure sine | 3 ms, 300 ms exponential | −8 dB |
 * | n | soft: a sine low-passed at 800 Hz | 25 ms attack, 150 ms release | −24 dB |
 * | p | pluck: a triangle low-passed at 1200 Hz | 4 ms, 120 ms | −9 dB |
 * | Bell_Pair | two FM bells (1 : 3.5, index 1.2) at the 511 keV ping pitch, 70 ms apart | 3 ms, 400 ms exponential each | −12 dB each |
 *
 * "Peak vs a Bond_Note" is the voice's peak at the channel's 0.5 default
 * against a D_e = 400 kJ/mol Bond_Note's 0.07 at its channel, so a tone's
 * peak is RAD_REF_PEAK·10^(dB/20). Every voice is oscillators, filters and
 * gains, with no buffer source and no noise (Req 36.6). Each start keeps the
 * `startTone` contract (`{ end, osc, fade(now) }`), so the panner of
 * `audioPanNode.js` and the Radiation_Budget of task 13.12 hold one like
 * any voice.
 * @module utils/audioRadiationVoice
 */
import { ME_C2_KEV, bandOf, radiationNote } from '#utils/audioRadiationMap.js';
import { stepDegrees } from '#utils/audioIsotope.js';
import { noteToFreq } from '#utils/audioScale.js';
import { holdAt, MIN_RELEASE, STEAL_FADE } from '#utils/audioTone.js';
import { pannedStart } from '#utils/audioPanNode.js';

/** The tone peak at which a voice on the 0.5 channel default matches a Bond_Note's 0.07. */
export const RAD_REF_PEAK = 0.14;
/** The tone peak `db` dB from the Bond_Note reference. @param {number} db */
export const peakOfDb = (db) => RAD_REF_PEAK * 10 ** (db / 20);
/** An exponential decay's end, relative to the peak (−60 dB). */
export const EXP_FLOOR = 1e-3;

/**
 * One timbre: its `voice` shape, peak (dB from the Bond_Note), attack and
 * decay (s), and whether the decay is exponential.
 * @typedef {{ voice: 'bowed' | 'chirp' | 'ping' | 'soft' | 'pluck' | 'bell', db: number,
 *   attack: number, decay: number, exp?: boolean }} Timbre
 */
const CHIRP = Object.freeze({ voice: 'chirp', db: -10, attack: 0.002, decay: 0.05 });
/** The Radiation_Timbres by `PARTICLE_KINDS` name. @type {Readonly<Record<string, Readonly<Timbre>>>} */
export const TIMBRES = Object.freeze({
  alpha: Object.freeze({ voice: 'bowed', db: -6, attack: 0.015, decay: 0.16 }),
  electron: CHIRP,
  positron: CHIRP,
  photon: Object.freeze({ voice: 'ping', db: -8, attack: 0.003, decay: 0.3, exp: true }),
  neutron: Object.freeze({ voice: 'soft', db: -24, attack: 0.025, decay: 0.15 }),
  proton: Object.freeze({ voice: 'pluck', db: -9, attack: 0.004, decay: 0.12 }),
});
/** The Bell_Pair: two FM bells, `gap` s apart. */
export const BELL_PAIR = Object.freeze({
  ...{ voice: 'bell', db: -12, attack: 0.003, decay: 0.4, exp: true },
  ...{ ratio: 3.5, index: 1.2, gap: 0.07 },
});
/** The α's octave partial; the chirp's rise (scale degrees, s); the filters (Hz). */
export const BOW_OCTAVE = 0.35;
export const CHIRP_RISE = Object.freeze({ degrees: 2, s: 0.03 });
export const BOW_CUTOFF = Object.freeze({ lo: 500, hi: 1500 });
export const SOFT_CUTOFF = 800;
export const PLUCK_CUTOFF = 1200;

/** The α's low-pass at `keV`: 500 Hz at 2 MeV to 1500 Hz at 20 MeV, log in energy, clamped. */
export function bowCutoff(/** @type {number} */ keV) {
  const b = /** @type {import('#utils/audioRadiationMap.js').Band} */ (bandOf('alpha'));
  const u = keV > 0 ? Math.log10(keV / b.e0) / Math.log10(b.e1 / b.e0) : 0;
  return BOW_CUTOFF.lo * (BOW_CUTOFF.hi / BOW_CUTOFF.lo) ** Math.min(1, Math.max(0, u));
}

/**
 * One Radiation_Voice's tone: the timbre, the pitch (Hz), the peak, and the
 * chirp's top or the α's cutoff. Null for an unknown kind.
 * @typedef {{ kind: string, timbre: Readonly<Timbre>, freq: number, peak: number, to?: number,
 *   cutoff?: number }} RadiationTone
 * @param {string} kind @param {number} keV @param {unknown} [scale] @param {unknown} [key]
 * @returns {RadiationTone | null}
 */
export function radiationTone(kind, keV, scale, key) {
  const timbre = Object.hasOwn(TIMBRES, kind) ? TIMBRES[kind] : null;
  if (!timbre) return null;
  const note = radiationNote(kind, keV, scale, key);
  const tone = { kind, timbre, freq: noteToFreq(note), peak: peakOfDb(timbre.db) };
  if (timbre.voice === 'chirp')
    return { ...tone, to: noteToFreq(stepDegrees(note, CHIRP_RISE.degrees, scale, key)) };
  return timbre.voice === 'bowed' ? { ...tone, cutoff: bowCutoff(keV) } : tone;
}

/** The Bell_Pair's tone: a bell at the photon ping pitch of m_e c². @param {unknown} [scale] @param {unknown} [key] */
export const bellTone = (scale, key) => ({
  kind: 'bell',
  timbre: BELL_PAIR,
  freq: noteToFreq(radiationNote('photon', ME_C2_KEV, scale, key)),
  peak: peakOfDb(BELL_PAIR.db),
});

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
