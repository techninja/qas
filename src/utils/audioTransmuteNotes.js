/**
 * The transmutation gesture's notes (subatomic-expansion task 13.13; Req
 * 38.2, 39.1–39.4; design Component 22): the Transmutation_Band and its
 * fold, each composition's folded Element_Note, the gesture's times and
 * levels, and the motif onsets laid on the timeline. Pure; the plan is
 * `audioTransmutePlan.js`.
 *
 * - Notes: the Element_Note of the symbol of Z at mass number Z + N
 *   (`elementMidi`, so with the Isotope_Step where the page knows the
 *   isotopes), quantised, then folded by octaves until it is at least C3
 *   (MIDI 48, 130.81 Hz) and lowered while above C6 (84, 1046.5 Hz). An
 *   octave keeps the pitch class, so a folded note stays on the scale.
 * - Onsets (`layOnsets`, `audioDecayMotif.js` ONSET) on the old note r: a
 *   heavy onset's sine an octave below for 60 ms, and its 20 ms attack as
 *   the body's (or a 60 ms strike when another onset follows); a flick's
 *   15 ms note one degree below (up) or above (down) r; the swell's 60 ms
 *   rise at −3 dB as the body's attack and level (or its own note when
 *   another follows); a grace's 40 ms note one degree below r, 12 dB under a
 *   Bond_Note. Chained onsets are `span` apart.
 * @module utils/audioTransmuteNotes
 */
import { SYMBOLS, elementMidi, elementTimbre, stepDegrees } from '#utils/audioElement.js';
import { MIN_ATTACK, MIN_RELEASE } from '#utils/audioTone.js';
import { peakOfDb } from '#utils/audioRadiationVoice.js';
import { ONSET } from '#utils/audioDecayMotif.js';

/** The Transmutation_Band (MIDI): C3 (130.81 Hz) to C6 (1046.5 Hz). */
export const TRANSMUTE_BAND = Object.freeze({ lo: 48, hi: 84 });
/** The glide body's times (s), its Lift and Settle, and its peak (dB from a Bond_Note). */
export const GESTURE = Object.freeze({
  ...{ hold: 0.02, glide1: 0.12, glide2: 0.18, attack: 0.005, db: -6 },
  lift: Object.freeze({ degrees: 1, dur: 0.06, level: 0.5, lp: Object.freeze([600, 2400]) }),
  settle: Object.freeze({ degrees: -1, dur: 0.08, level: 0.4, lp: Object.freeze([2400, 600]) }),
});
/** The Isotope_Grace_Note's note after the grace (s), its attack and its peak (dB). */
export const GRACE = Object.freeze({ note: 0.12, attack: 0.003, db: -12 });
export const GLIDE_PEAK = peakOfDb(GESTURE.db);
export const GRACE_PEAK = peakOfDb(GRACE.db);

/** A note folded by octaves into TRANSMUTE_BAND (NaN stays NaN). @param {number} midi */
export function foldNote(midi) {
  if (!Number.isFinite(midi)) return NaN;
  let f = midi;
  while (f < TRANSMUTE_BAND.lo) f += 12;
  while (f > TRANSMUTE_BAND.hi) f -= 12;
  return f;
}
/** The folded Element_Note of (z, n); NaN outside Z 1–118. @param {number} z @param {number} n @param {unknown} [scale] @param {unknown} [key] */
export const transmuteNote = (z, n, scale, key) =>
  foldNote(elementMidi(SYMBOLS[z - 1] ?? '', z + n, scale, key));
/** The block timbre of Z (a sine outside 1–118). @param {number} z */
export const timbreOfZ = (z) => elementTimbre(SYMBOLS[z - 1] ?? '') ?? 'sine';

/**
 * One note of a plan: from `at`, a linear `attack` to `level` × the peak,
 * then linear to 0 at `at + dur`.
 * @typedef {{ at: number, midi: number, timbre: string, attack: number, dur: number,
 *   level: number }} PlanNote
 * @param {number} at @param {number} midi @param {number} attack @param {number} dur
 * @param {number} level @param {string} [timbre] @returns {PlanNote}
 */
export const planNote = (at, midi, attack, dur, level, timbre = 'sine') => ({
  ...{ at, midi, timbre, attack, dur, level },
});
/** The end (s) of the notes and the glide. @param {PlanNote[]} notes @param {number} [last] */
export const endOf = (notes, last = 0) =>
  Math.max(last, ...notes.map((n) => n.at + n.dur)) + MIN_RELEASE;

/**
 * Lay `onsets` from 0 on reference note `r`: their notes, and the body's
 * start, attack and level (of the gesture's `peak`).
 * @param {string[]} onsets @param {number} r @param {string} timbre @param {number} peak
 * @param {unknown} scale @param {unknown} key
 */
export function layOnsets(onsets, r, timbre, peak, scale, key) {
  /** @type {PlanNote[]} */
  const notes = [];
  let [at, attack, level] = [0, GESTURE.attack, 1];
  onsets.forEach((name, i) => {
    const last = i === onsets.length - 1;
    if (name === 'heavy') {
      const h = ONSET.heavy;
      notes.push(planNote(at, r - 12, h.attack, h.sub, h.level));
      if (last) attack = h.attack;
      else notes.push(planNote(at, r, h.attack, h.span, 1, timbre));
      at += last ? 0 : h.span;
    } else if (name === 'flickUp' || name === 'flickDown') {
      const f = ONSET[name];
      notes.push(planNote(at, stepDegrees(r, f.degrees, scale, key), MIN_ATTACK, f.dur, 1, timbre));
      at += last ? f.dur : f.span;
    } else if (name === 'swell') {
      const [s, lv] = [ONSET.swell, 10 ** (ONSET.swell.db / 20)];
      if (last) [attack, level] = [s.rise, lv];
      else notes.push(planNote(at, r, s.rise, s.span, lv, timbre));
      at += last ? 0 : s.span;
    } else if (name === 'grace') {
      const below = stepDegrees(r, -1, scale, key);
      notes.push(planNote(at, below, GRACE.attack, ONSET.grace.dur, GRACE_PEAK / peak, timbre));
      at += ONSET.grace.span;
    }
  });
  return { notes, at, attack, level };
}
