/**
 * Consonance_Scale (design §12, Req 23.11, 23.12): every event pitch is
 * snapped to the nearest degree of the chosen scale in the chosen key, so
 * simultaneous notes harmonise instead of beating. Equal temperament on
 * A4 = 440 Hz; pitches are handled as fractional MIDI note numbers.
 *
 * `quantise(freq, scale, key)` is pure, idempotent (an in-scale pitch comes
 * back unchanged) and non-decreasing in `freq` (Property 28): it is a
 * nearest-point map onto a sorted set, the lower degree winning a tie.
 * @module utils/audioScale
 */

/** Scale degrees in semitones above the key, one octave, ascending from 0. */
export const SCALES = Object.freeze({
  pentatonic: Object.freeze([0, 2, 4, 7, 9]),
  minorPentatonic: Object.freeze([0, 3, 5, 7, 10]),
  major: Object.freeze([0, 2, 4, 5, 7, 9, 11]),
  minor: Object.freeze([0, 2, 3, 5, 7, 8, 10]),
  dorian: Object.freeze([0, 2, 3, 5, 7, 9, 10]),
  lydian: Object.freeze([0, 2, 4, 6, 7, 9, 11]),
});
/** The default Consonance_Scale: major pentatonic, which has no semitone clashes. */
export const DEFAULT_SCALE = 'pentatonic';
/** Key names, index = pitch class (C = 0). */
export const KEYS = Object.freeze([
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
]);
export const DEFAULT_KEY = 'C';
/** Tuning reference, Hz, at MIDI note 69. */
export const A4 = 440;

/** A known scale name. @param {unknown} name @returns {name is keyof typeof SCALES} */
export const isScale = (name) => typeof name === 'string' && Object.hasOwn(SCALES, name);
/** A known key name. @param {unknown} key */
export const isKey = (key) => typeof key === 'string' && KEYS.includes(key);
/** The degrees of `name`, the default scale for an unknown name. @param {unknown} name */
export const scaleOf = (name) => SCALES[isScale(name) ? name : DEFAULT_SCALE];
/** The pitch class of `key` (0–11), C for an unknown key. @param {unknown} key */
export const keyOf = (key) => (isKey(key) ? KEYS.indexOf(/** @type {string} */ (key)) : 0);

/** Fractional MIDI note of a frequency (Hz). @param {number} f */
export const freqToNote = (f) => 69 + 12 * Math.log2(f / A4);
/** Frequency (Hz) of a (fractional) MIDI note. @param {number} n */
export const noteToFreq = (n) => A4 * 2 ** ((n - 69) / 12);

/**
 * The scale degree (an integer MIDI note) nearest `note`, the lower one on a
 * tie. Candidates run in ascending order, so the first strict minimum is the
 * lowest nearest degree.
 * @param {number} note
 * @param {unknown} [scale]
 * @param {unknown} [key]
 */
export function nearestDegree(note, scale = DEFAULT_SCALE, key = DEFAULT_KEY) {
  const degrees = scaleOf(scale);
  const k = keyOf(key);
  const tonic = Math.floor((note - k) / 12) * 12 + k; // the key's tonic at or below `note`
  let best = NaN;
  let bestD = Infinity;
  for (let o = -12; o <= 12; o += 12) {
    for (const d of degrees) {
      const s = tonic + o + d;
      const dist = Math.abs(s - note);
      if (dist < bestD) [best, bestD] = [s, dist];
    }
  }
  return best;
}

/**
 * Snap a frequency (Hz) to the nearest degree of `scale` in `key`. A
 * frequency that is not finite and positive gives NaN.
 * @param {number} freq
 * @param {unknown} [scale]
 * @param {unknown} [key]
 * @returns {number}
 */
export function quantise(freq, scale = DEFAULT_SCALE, key = DEFAULT_KEY) {
  if (!(freq > 0) || freq === Infinity) return NaN;
  return noteToFreq(nearestDegree(freqToNote(freq), scale, key));
}

/**
 * Whether `freq` is (within 1e-9 semitone of) a degree of `scale` in `key`.
 * @param {number} freq
 * @param {unknown} [scale]
 * @param {unknown} [key]
 */
export function isInScale(freq, scale = DEFAULT_SCALE, key = DEFAULT_KEY) {
  if (!(freq > 0) || freq === Infinity) return false;
  const note = freqToNote(freq);
  const s = Math.round(note);
  const pc = (((s - keyOf(key)) % 12) + 12) % 12;
  return Math.abs(note - s) < 1e-9 && scaleOf(scale).includes(pc);
}
