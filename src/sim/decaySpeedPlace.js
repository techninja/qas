/**
 * The nuclide a placement puts in and its Auto_Clock (subatomic-expansion
 * task 15.1, Req 49.1–49.3; design Component 27, OD27), for
 * `decaySpeedState.js::autoForPlacement`. Pure but for the tables it reads.
 *
 * - *Which nuclide (the kernel's rule).* A Z_Placement (`addAtomZ`) of
 *   (Z, N ≥ 0) places that ground state. With N = −1 (Natural_Mode, which
 *   `placementNeutrons` sends for an `abundant` default) it places
 *   `composition::natural_index(Z)`: the most abundant isotope, which is the
 *   `abundant` Placement_Default (task 13.7 takes it by the same rule), else
 *   the longest-lived bound ground state, read here from the
 *   Nuclide_Page_Data in the kernel's row order (the lower N on a tie). An
 *   `addAtom` of a page element at mass m places the Detailed_Tier ground
 *   state with A = round(m) when there is one (³H at 3.016), else the natural
 *   one (`composition::natural_nuclide`).
 * - *Its clock.* From the nuclide's Nuclide_Page_Data row (`nuclideFull.js`):
 *   a Decaying_Nuclide is a bound row with a half-life that is not `STABLE`,
 *   `HL_NONE` or `NO_CHANNEL` (`superheavy_chain.rs` pins `NO_CHANNEL` to
 *   the kernel's `decay::is_decaying`). The half-life is NUBASE2020's text in
 *   seconds (`halfLifeSeconds`); the 60 Detailed_Tier rows give the same
 *   seconds, so the kernel's `decay::half_life_s` agrees.
 * Before the page data is loaded the answer is `undefined` (Req 49.3).
 * @module sim/decaySpeedPlace
 */
import { placeOf } from '#data/elementsAll.js';
import { nuclideRow, halfLifeSeconds } from '#sim/nuclideFormat.js';
import { FULL_FLAG, fullTierEntry } from '#sim/nuclideFull.js';
import { autoClock } from '#sim/decaySpeed.js';

/** Past the largest N of any listed ground state (²⁹⁵Og has 177). */
const N_SCAN = 300;
/** Page data bits of a row the Decay_Engine does not decay. */
const NO_DECAY = FULL_FLAG.STABLE | FULL_FLAG.UNBOUND | FULL_FLAG.HL_NONE | FULL_FLAG.NO_CHANNEL;

/**
 * N of the kernel's Natural_Mode nuclide of Z: the `abundant` default's N,
 * else the longest-lived bound ground state's from the page data
 * (`undefined` until it is loaded); null outside 1–118.
 * @param {number} z
 * @returns {number | null | undefined}
 */
export function naturalNeutrons(z) {
  const p = placeOf(z);
  if (!p) return null;
  if (p.reason === 'abundant') return p.n;
  let [best, bestT] = [/** @type {number | null | undefined} */ (null), -Infinity];
  for (let n = 0; n < N_SCAN; n++) {
    const e = fullTierEntry(z, n, 0);
    if (e === undefined) return undefined;
    const t = e && !(e.flags & FULL_FLAG.UNBOUND) ? halfLifeSeconds(e.halfLife) : NaN;
    if (t > bestT) [best, bestT] = [n, t];
  }
  return best;
}

/**
 * N the kernel gives a Z_Placement of (z, n): n itself, or for −1 the
 * Natural_Mode nuclide's (`naturalNeutrons`).
 * @param {number} z @param {number} n
 */
export const placedNeutrons = (z, n) => (n >= 0 ? n : naturalNeutrons(z));

/**
 * The `n` to pass for an `addAtom` of element `z` at mass `mass` (u): the
 * Detailed_Tier ground state with A = round(mass), else −1, the natural one.
 * @param {number} z @param {number} mass
 */
export function addAtomNeutrons(z, mass) {
  const a = Math.round(mass);
  return a >= z && nuclideRow(z, a - z, 0) ? a - z : -1;
}

/**
 * @typedef {{ z: number, n: number, halfLifeS: number, scale: number }} PlacementClock
 * The placed Decaying_Nuclide, its half-life (s) and its Auto_Clock.
 */
/**
 * The Auto_Clock of a placement of (z, n) (n −1 for Natural_Mode): the
 * nuclide and its clock for a Decaying_Nuclide, null for a stable, an
 * unbound, an unmodelled or an unlisted one, and `undefined` while the
 * page data is not loaded.
 * @param {number} z @param {number} n
 * @returns {PlacementClock | null | undefined}
 */
export function placementClock(z, n) {
  const nn = placedNeutrons(z, n);
  if (nn === null || nn === undefined) return nn;
  const e = fullTierEntry(z, nn, 0);
  if (!e) return e;
  const t = e.flags & NO_DECAY ? NaN : halfLifeSeconds(e.halfLife);
  return t > 0 && Number.isFinite(t) ? { z, n: nn, halfLifeS: t, scale: autoClock(t) } : null;
}
