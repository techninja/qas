/**
 * Element_Note (design §26, Req 33.10–33.16): each element's note from its
 * place in the periodic table, with the Isotope_Step (`audioIsotope.js`)
 * and the block timbre (`audioTimbre.js` builds it). Pure, and independent
 * of which elements the kernel simulates, so the periodic-table tour can
 * sound any element.
 *
 * The chromatic target is `REG(period) + COL(column)` semitones from the
 * key's home note, MIDI HOME_NOTE + key (C5 in C). The register drops a
 * fourth per period (`REG = −5·(period − 1)`, Req 33.11); the column rises
 * left to right to the noble gas on 0, the register's home (Req 33.12); a
 * d- or f-block element takes the d/f column, between group 2 and group 13,
 * so the note never falls left to right across a whole period (Req 33.14).
 * The target snaps to the nearest Consonance_Scale degree, the lower
 * on a tie (`nearestDegree`, which is `quantise` without the Hz round trip),
 * and the Isotope_Step then moves it down one scale degree per isotope rank
 * above the most common isotope (Req 33.15).
 *
 * An element is a symbol ('O') or a Snapshot element index (a number, the
 * kernel's `EL_SYMBOLS` order). An unknown element has no note (NaN, or a
 * null voice). `elementVoice('O')` → `{ freq: 329.6…, timbre: 'triangle' }`.
 * @module utils/audioElement
 */
import { keyOf, nearestDegree, noteToFreq } from '#utils/audioScale.js';
import { positionOf } from '#utils/audioPeriodic.js';
import { isotopeStep, stepDegrees } from '#utils/audioIsotope.js';

export {
  SYMBOLS,
  atomicNumber,
  elementPosition,
  positionOf,
  symbolOf,
} from '#utils/audioPeriodic.js';
export { isotopeStep, stepDegrees } from '#utils/audioIsotope.js';

/** @typedef {import('#utils/audioPeriodic.js').Position} Position */
/** @typedef {import('#utils/audioTimbre.js').Timbre} Timbre */

/** MIDI note of the key's home degree in C (C5, 523 Hz); key k sits k semitones up. */
export const HOME_NOTE = 72;
/** Semitones the register drops per period (a perfect fourth). */
export const REG_STEP = 5;
/** The column of the d and f blocks (Req 33.14). */
export const DF_COLUMN = 'df';
/** Semitones from the register home by column: the main groups, and the d/f column between 2 and 13. */
export const COL = Object.freeze({
  1: -12,
  2: -10,
  [DF_COLUMN]: -9,
  13: -8,
  14: -7,
  15: -5,
  16: -3,
  17: -2,
  18: 0,
});
/** The timbre of each block (Req 33.13). */
export const BLOCK_TIMBRE = Object.freeze(
  /** @type {const} */ ({ s: 'sine', p: 'triangle', d: 'bell', f: 'softBell' }),
);

/** The `COL` column of a position: its group, DF_COLUMN for d and f. @param {Position} p */
export const noteColumn = ({ group, block }) =>
  block === 'd' || block === 'f' || group === null ? DF_COLUMN : group;

/**
 * The chromatic target (semitones from the home note) of `el`, before the
 * scale snap and the Isotope_Step; NaN for an unknown element.
 * @param {string | number} el
 */
export function elementSemis(el) {
  const p = positionOf(el);
  if (!p) return NaN;
  return -REG_STEP * (p.period - 1) + COL[/** @type {keyof typeof COL} */ (noteColumn(p))];
}

/**
 * The Element_Note of `el` at `mass` as a MIDI note on `scale` in `key`
 * (pentatonic C by default); NaN for an unknown element.
 * @param {string | number} el
 * @param {number} [mass]  u; omitted for the most common isotope
 * @param {unknown} [scale]
 * @param {unknown} [key]
 */
export function elementMidi(el, mass, scale, key) {
  const semis = elementSemis(el);
  if (Number.isNaN(semis)) return NaN;
  const home = nearestDegree(HOME_NOTE + keyOf(key) + semis, scale, key);
  return stepDegrees(home, -isotopeStep(el, mass), scale, key);
}

/**
 * The Element_Note (Hz) of `el` at `mass` on `scale` in `key` (pentatonic C
 * by default); NaN for an unknown element.
 * @param {string | number} el
 * @param {number} [mass]  u; omitted for the most common isotope
 * @param {unknown} [scale]
 * @param {unknown} [key]
 */
export const elementNote = (el, mass, scale, key) => noteToFreq(elementMidi(el, mass, scale, key));

/** The block timbre of `el`, undefined for an unknown element. @param {string | number} el */
export const elementTimbre = (el) => {
  const p = positionOf(el);
  return p ? BLOCK_TIMBRE[p.block] : undefined;
};

/**
 * The voice of `el`: its Element_Note (Hz) and block timbre, or null for an
 * unknown element.
 * @param {string | number} el
 * @param {number} [mass]  u; omitted for the most common isotope
 * @param {unknown} [scale]
 * @param {unknown} [key]
 * @returns {{ freq: number, timbre: Timbre } | null}
 */
export function elementVoice(el, mass, scale, key) {
  const p = positionOf(el);
  return p ? { freq: elementNote(el, mass, scale, key), timbre: BLOCK_TIMBRE[p.block] } : null;
}
