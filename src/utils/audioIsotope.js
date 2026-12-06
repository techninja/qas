/**
 * Isotope_Step (design §26, Req 33.15, 33.16): a heavier isotope of an
 * element sounds at least one Consonance_Scale degree lower than a lighter
 * one, so the heavier-isotope-lower behaviour of Req 23.2 survives the scale
 * snap (¹²C and ¹³C, half a semitone apart on the old reference spring,
 * would otherwise land on one degree).
 *
 * A mass is ranked by its nearest isotope in the element's ascending
 * isotope list (`elements.js`), counted from the element's most common
 * isotope (its default mass), so the most common isotope, or no mass at
 * all, has step 0 and sounds the design table's note; each rank up is one
 * degree down and each rank down one degree up. A Snapshot's natural
 * atomic weight (H 1.008, Cl 35.45, Ar 39.948) ranks as the most common
 * isotope, and an exact isotope mass (D 2.014) or a mass number (2) ranks
 * as that isotope.
 * @module utils/audioIsotope
 */
import { ELEMENTS } from '#data/elements.js';
import { keyOf, nearestDegree, scaleOf } from '#utils/audioScale.js';
import { symbolOf } from '#utils/audioPeriodic.js';

/** @type {Record<string, { isotopes: number[], defaultMass: number }>} */
const RECORDS = /** @type {any} */ (ELEMENTS);

/** The listed mass number nearest `m`, the lower on a tie. @param {number[]} list @param {number} m */
const nearestIn = (list, m) => list.reduce((b, a) => (Math.abs(a - m) < Math.abs(b - m) ? a : b));

/**
 * The Isotope_Step of `mass` for `el`, in scale degrees down: the rank of its
 * nearest listed isotope less the rank of the most common isotope. 0 with no
 * mass, or for an element without an isotope list (outside the kernel
 * Element_Table, such as the tour's He, Li, Ne, Al, Si).
 * @param {string | number} el  a symbol or a Snapshot element index
 * @param {number} [mass]  u
 */
export function isotopeStep(el, mass) {
  const sym = symbolOf(el);
  const rec = sym && Object.hasOwn(RECORDS, sym) ? RECORDS[sym] : null;
  if (!rec?.isotopes?.length || !(mass > 0 && mass < Infinity)) return 0;
  const list = [...rec.isotopes].sort((a, b) => a - b);
  return list.indexOf(nearestIn(list, mass)) - list.indexOf(nearestIn(list, rec.defaultMass));
}

/**
 * The scale degree `steps` degrees above the degree nearest `note` (below for
 * negative `steps`), as a MIDI note on `scale` in `key`.
 * @param {number} note  MIDI
 * @param {number} steps
 * @param {unknown} [scale]
 * @param {unknown} [key]
 */
export function stepDegrees(note, steps, scale, key) {
  const degrees = scaleOf(scale);
  const [n, k] = [degrees.length, keyOf(key)];
  const rel = nearestDegree(note, scale, key) - k;
  const oct = Math.floor(rel / 12);
  const g = oct * n + degrees.indexOf(rel - 12 * oct) + Math.trunc(steps);
  return k + 12 * Math.floor(g / n) + degrees[((g % n) + n) % n];
}
