/**
 * How a placed atom of element Z gets its nuclide (subatomic-expansion task
 * 13.7, Req 43.1, 43.2; design Components 23 and 25): the Placement_Default
 * record `PLACE` of `#data/elementsAll.js` is the one source, and this
 * module says what a Z_Placement sends and why that nuclide.
 *
 * - `placementNeutrons(z)` is the `neutrons` of `addAtomZ` (worker,
 *   `wasmAddAtomZ`): −1, the kernel's Natural_Mode, for an `abundant`
 *   default, and the record's N otherwise. Natural_Mode resolves to the
 *   same nuclide for every `abundant` element (the most abundant isotope is
 *   `natural_index`'s first rule), and for a kernel element it keeps the
 *   standard atomic weight, as `addAtom` does. For a `measured` default the
 *   N must be sent: Natural_Mode would give the longest-lived isotope with
 *   estimates included, which differs for 10 elements (²⁹⁵Og against ²⁹⁴Og).
 * - `placementWhy(z)` is the reason the Inspector's nuclide tooltip gives:
 *   "the longest-lived oganesson isotope with a measured half-life and
 *   decay energy".
 * Pure.
 * @module data/elementPlacement
 */
import { COL, ELEMENTS_ALL, placeOf } from '#data/elementsAll.js';

/** The kernel's Natural_Mode N (`N_NATURAL`). */
export const NATURAL_N = -1;

/** The `neutrons` a Z_Placement of element `z` sends (null outside 1–118). @param {number} z */
export function placementNeutrons(z) {
  const p = placeOf(z);
  if (!p) return null;
  return p.reason === 'abundant' ? NATURAL_N : p.n;
}

/** Each rule's reason, from the lower-case element name. */
const WHY = /** @type {Record<string, (name: string) => string>} */ ({
  abundant: (name) => `the most abundant ${name} isotope in nature`,
  measured: (name) =>
    `the longest-lived ${name} isotope with a measured half-life and decay energy`,
  natural: (name) =>
    `the longest-lived ${name} isotope NUBASE2020 lists (none has a measured half-life and ` +
    'decay energy)',
});

/** Why element `z`'s Placement_Default is that nuclide, or '' outside 1–118. @param {number} z */
export function placementWhy(z) {
  const p = placeOf(z);
  const name = String(ELEMENTS_ALL[z - 1]?.[COL.NAME] ?? '').toLowerCase();
  return p && name ? WHY[p.reason](name) : '';
}

/** Whether (z, n) is element z's Placement_Default nuclide. @param {number} z @param {number} n */
export const isPlacementDefault = (z, n) => placeOf(z)?.n === n;
