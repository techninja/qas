/**
 * The Tool_Channel tones (canvas-first-ui task 32.2; design §35; Req 42.9–
 * 42.11), pure: the tone records `audioTool.js` plays. Every sound is a
 * gentle sine, short, on a degree of the current Consonance_Scale in its
 * key, and each peak is at most TOOL_PEAK_MAX, so at the default mix (tool
 * 0.5, the bond notes 0.7) no tool sound is louder than the softest bond
 * "bloop" (NOTE_PEAK.min × 0.7).
 *
 * - Ticks: a grab ticks on the key's fifth over the tool home (G5 in C), a
 *   release a fifth lower on the home (C5): a 3 ms attack and a 35 ms decay.
 * - Tether hum: the key's degree nearest HUM.home + HUM.span·f (C4 to C5 in
 *   C) for the force fraction f = |F|/cap, non-decreasing in f; its level
 *   rises from HUM.rest of HUM.peak at rest to HUM.peak at the cap.
 * - Launch swoop: from the degree nearest G4 up a fourth to an octave (by
 *   the Kick_Energy against SWOOP_E_REF, a typical bond energy), in 0.16 s.
 * - Blips: the element's Element_Note (`audioElement.js`, its isotope's);
 *   an erase glides down two scale degrees from it.
 * @module utils/audioToolTones
 */
import { keyOf, nearestDegree, noteToFreq } from '#utils/audioScale.js';
import { elementMidi, stepDegrees } from '#utils/audioElement.js';

/** @typedef {import('#utils/audioTone.js').Tone} Tone */

/** The highest peak of any tool tone: under the softest bond note at the default mix. */
export const TOOL_PEAK_MAX = 0.05;
/** MIDI of the ticks' home in C (C5); key k sits k semitones up. */
export const TOOL_HOME = 72;
/** Semitones over the home of each tick: a grab on the fifth, a release on the home. */
export const TICK_STEP = Object.freeze({ grab: 7, release: 0 });
export const TICK_PEAK = 0.04;
export const TICK_ENV = Object.freeze({
  attack: 0.003,
  decay: 0.035,
  sustain: 0,
  hold: 0,
  release: 0.015,
});
/** The tether hum: home MIDI in C (C4), span (semitones at the cap), peak, rest level. */
export const HUM = Object.freeze({ home: 60, span: 12, peak: 0.03, rest: 0.3 });
/** The swoop: start MIDI in C (G4), rise (semitones) at no and at full energy, peak. */
export const SWOOP = Object.freeze({ home: 67, rise: [5, 12], peak: 0.05 });
/** Kick_Energy (kJ/mol) at half the swoop's rise and loudness range: a typical bond energy. */
export const SWOOP_E_REF = 400;
export const SWOOP_ENV = Object.freeze({
  attack: 0.012,
  decay: 0.11,
  sustain: 0.4,
  hold: 0.04,
  release: 0.1,
});
export const BLIP_PEAK = 0.05;
/** Scale degrees an erase blip glides down. */
export const ERASE_STEPS = 2;
export const BLIP_ENV = Object.freeze({
  attack: 0.004,
  decay: 0.06,
  sustain: 0.3,
  hold: 0.02,
  release: 0.08,
});

/** `x` in [0, 1]; 0 for NaN. @param {number} x */
const unit = (x) => (x > 0 ? Math.min(1, x) : 0);
/** x/(x + ref) in [0, 1). @param {number} x @param {number} ref */
const sat = (x, ref) => (x === Infinity ? 1 : x > 0 ? x / (x + ref) : 0);
/** The degree nearest MIDI `n` (in C) moved into `key`, in Hz. */
const degreeHz = (
  /** @type {number} */ n,
  /** @type {unknown} */ scale,
  /** @type {unknown} */ key,
) => noteToFreq(nearestDegree(n + keyOf(key), scale, key));

/**
 * A grab or release tick.
 * @param {'grab' | 'release'} kind @param {unknown} [scale] @param {unknown} [key]
 * @returns {Tone}
 */
export const tickTone = (kind, scale, key) => ({
  freq: degreeHz(TOOL_HOME + (TICK_STEP[kind] ?? 0), scale, key),
  type: 'sine',
  peak: TICK_PEAK,
  env: TICK_ENV,
});

/** The tether hum's pitch (Hz) at force fraction `f`. @param {number} f @param {unknown} [scale] @param {unknown} [key] */
export const humPitch = (f, scale, key) => degreeHz(HUM.home + HUM.span * unit(f), scale, key);

/** The tether hum's level at force fraction `f`. @param {number} f */
export const humLevel = (f) => HUM.peak * (HUM.rest + (1 - HUM.rest) * unit(f));

/**
 * The Slingshot swoop for a Kick_Energy `energy` (kJ/mol): a rising glide
 * between two scale degrees, wider and a little louder for a harder kick.
 * @param {number} energy @param {unknown} [scale] @param {unknown} [key]
 * @returns {Tone}
 */
export function swoopTone(energy, scale, key) {
  const s = sat(energy, SWOOP_E_REF);
  const start = nearestDegree(SWOOP.home + keyOf(key), scale, key);
  const [lo, hi] = SWOOP.rise;
  const end = nearestDegree(start + lo + (hi - lo) * s, scale, key);
  return {
    freq: noteToFreq(start),
    type: 'sine',
    glide: noteToFreq(end) / noteToFreq(start),
    peak: SWOOP.peak * (0.6 + 0.4 * s),
    env: SWOOP_ENV,
  };
}

/**
 * A place blip (`down` false) or an erase blip (`down` true) of element
 * `el` (a symbol or a Snapshot element index) at `mass` (u; omitted: its
 * most common isotope); null for an unknown element.
 * @param {string | number} el @param {number | undefined} mass @param {boolean} down
 * @param {unknown} [scale] @param {unknown} [key]
 * @returns {Tone | null}
 */
export function blipTone(el, mass, down, scale, key) {
  const midi = elementMidi(el, mass, scale, key);
  if (!Number.isFinite(midi)) return null;
  const freq = noteToFreq(midi);
  const glide = down ? noteToFreq(stepDegrees(midi, -ERASE_STEPS, scale, key)) / freq : 1;
  return { freq, type: 'sine', glide, peak: BLIP_PEAK, env: BLIP_ENV };
}
