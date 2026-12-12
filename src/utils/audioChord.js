/**
 * The Element_Chord (design §26, Req 33.3–33.5, 33.16, 33.30): the notes of
 * the tonal Ambient_Bed pad and its temperature shape, as pure functions.
 *
 * The chord is the Element_Notes of the CHORD_MAX most abundant elements in a
 * Snapshot (the `speciesCensus` summed per element), each in its block
 * timbre and weighted CHORD_PEAK·√share, so the summed weight stays at most
 * CHORD_PEAK·√CHORD_MAX. Each note sounds the element's most populous
 * isotope, so a D₂O scene sits a scale degree under H₂O (Req 23.2, 33.16).
 * The per-species voices are folded into it (Req 33.30). Ties rank by
 * element index and then by the lighter mass, so the chord does not depend on
 * the order the atoms were counted.
 *
 * The heat h in [0, 1] (`audioAmbience.js` `heat`, the unchanged
 * Temperature_Coupling curve) sets the brightness, a low-pass cutoff
 * CHORD_CUTOFF.lo·(hi/lo)^h over the chord, and the movement, a slow
 * arpeggio at CHORD_MOVE.lo·(hi/lo)^h Hz: each note's gain sways by up to
 * CHORD_SWAY on a raised cosine, the notes 1/n of a cycle apart from the
 * lowest to the highest. While event voices sound the pad ducks by
 * CHORD_DUCK dB (`audioChordBed.js`).
 * @module utils/audioChord
 */
import { elementVoice } from '#utils/audioElement.js';
import { elementOrder } from '#utils/audioPeriodic.js';

/** Most notes in the chord. */
export const CHORD_MAX = 4;
/**
 * Weight of a chord note whose element holds every atom: on the ambience
 * submix (0.5) about 9 dB under a typical bond note's peak (0.10 on the
 * events submix, 0.7), and 15 dB under it while ducked.
 */
export const CHORD_PEAK = 0.05;
/** Pad low-pass cutoff (Hz) at heat 0 and at heat 1: dark when cold, open (never hissy) when hot. */
export const CHORD_CUTOFF = Object.freeze({ lo: 400, hi: 2400 });
/** Arpeggio rate (Hz, sway cycles per second per note) at heat 0 and at heat 1. */
export const CHORD_MOVE = Object.freeze({ lo: 0.15, hi: 1.2 });
/** Deepest sway of a note's gain, as a fraction of its weight. */
export const CHORD_SWAY = 0.4;
/** Element_Chord duck depth (dB) while event voices sound. */
export const CHORD_DUCK = 6;

/** The pad gain while ducked by `db` dB. @param {number} [db] */
export const duckGain = (db = CHORD_DUCK) => 10 ** (-db / 20);

/** Heat clamped to [0, 1]; NaN is 0. @param {number} h */
const unit = (h) => (h > 0 ? Math.min(1, h) : 0);
/** @param {{ lo: number, hi: number }} r @param {number} h */
const span = ({ lo, hi }, h) => lo * (hi / lo) ** unit(h);

/** The pad's low-pass cutoff (Hz) at heat `h`. @param {number} h */
export const chordCutoff = (h) => span(CHORD_CUTOFF, h);
/** The pad's arpeggio rate (Hz) at heat `h`. @param {number} h */
export const chordRate = (h) => span(CHORD_MOVE, h);

/**
 * @typedef {{ el: number | string, mass: number, count: number }} ElementCount
 * @typedef {ElementCount & { freq: number, timbre: import('#utils/audioTimbre.js').Timbre,
 *   gain: number }} ChordNote
 */

/**
 * The elements of a species census, most abundant first (ties by element,
 * `elementOrder`), each with its most populous isotope's mass (the lighter on a tie).
 * @param {readonly { el: number | string, mass: number, count: number }[]} census
 * @returns {ElementCount[]}
 */
export function elementCensus(census) {
  /** @type {Map<number | string, ElementCount & { top: number }>} */
  const map = new Map();
  for (const { el, mass, count } of census) {
    const e = map.get(el);
    if (!e) map.set(el, { el, mass, count, top: count });
    else {
      e.count += count;
      if (count > e.top || (count === e.top && mass < e.mass)) [e.mass, e.top] = [mass, count];
    }
  }
  return [...map.values()]
    .map(({ el, mass, count }) => ({ el, mass, count }))
    .sort((a, b) => b.count - a.count || elementOrder(a.el) - elementOrder(b.el));
}

/**
 * The Element_Chord of a species census on `scale` in `key`: the `max` most
 * abundant elements with a note, most abundant first, each at its
 * Element_Note and block timbre and weighted CHORD_PEAK·√share of all atoms.
 * @param {readonly { el: number | string, mass: number, count: number }[]} census
 * @param {unknown} [scale]
 * @param {unknown} [key]
 * @param {number} [max]
 * @returns {ChordNote[]}
 */
export function elementChord(census, scale, key, max = CHORD_MAX) {
  const total = census.reduce((s, c) => s + c.count, 0);
  /** @type {ChordNote[]} */
  const notes = [];
  for (const e of elementCensus(census)) {
    if (notes.length >= max) break;
    const v = elementVoice(e.el, e.mass, scale, key);
    if (v && v.freq > 0) notes.push({ ...e, ...v, gain: CHORD_PEAK * Math.sqrt(e.count / total) });
  }
  return notes;
}

/**
 * The sway factor of note `k` of `n` (ranked from the lowest pitch) at
 * arpeggio phase `phase` (cycles): 1 at the note's crest, 1 − `depth` at its
 * trough, the crests 1/n of a cycle apart; one note alone is a tremolo.
 * @param {number} phase
 * @param {number} k
 * @param {number} n
 * @param {number} [depth]
 */
export function chordSway(phase, k, n, depth = CHORD_SWAY) {
  const c = Math.cos(2 * Math.PI * (phase - k / Math.max(1, n)));
  return 1 - depth * (0.5 - 0.5 * c);
}
