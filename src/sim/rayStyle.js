/**
 * The Photon_Ray styles (subatomic-expansion task 3.29; Req 35.2, 35.4, 35.5;
 * design Component 19 "Photon_Rays"; beside trackStyle.js). Pure: the fade,
 * the intensity levels and their looks, the colour of each (bin, level), and
 * the squiggle's period.
 *
 * - Fade: a ray of age t weighs exp(−t/τ), τ = 0.1 s of the fade clock, and
 *   is gone at t ≥ t_max = 0.4 s (where it weighs exp(−4) ≈ 0.018).
 * - Intensity (Req 35.4): rays along one path add their weights to W; the
 *   path's level is ⌊2·log₂ W⌋ + 12 (one fresh ray is level 12), clamped to
 *   0 … LEVELS − 1, and level k draws at the opacity 1 − exp(−g·Wₖ), Wₖ its
 *   middle weight and g = ln 2.5 (W = 1 gives 0.6; one fresh ray draws at
 *   0.66), mixed 0.12 per level above 12 toward white, up to 0.6; four
 *   coincident fresh rays draw at 0.99, 0.48 white. So more photons draw
 *   brighter and whiter; one ray's level falls with its age, and its opacity
 *   never rises.
 * - Squiggle (Req 35.5): its screen period is 4 px at 10 MeV to 24 px at
 *   1 eV, linear in log λ (λ = hc/E), held outside; `AMP` px high.
 * - Path (`rayPath`): one ray's line, its double line for X and γ, or its sine.
 * @module sim/rayStyle
 */
import { BIN_COUNT, binEnergy, photonColour, rgbCss, wavelengthNm } from '#sim/particlePalette.js';

/** The rays' fade, s of the fade clock: τ and t_max. */
export const RAY_TAU_S = 0.1;
export const RAY_MAX_S = 0.4;
/** Intensity levels, the level of W = 1, and the gain g. */
export const LEVELS = 18;
export const LEVEL_ONE = 12;
const GAIN = Math.log(2.5);
/** The squiggle's height, px. */
export const AMP = 2;

/** A ray's weight at age `t` s: exp(−t/τ), 0 at and after t_max. @param {number} t */
export const rayWeight = (t) => (t >= RAY_MAX_S ? 0 : Math.exp(-Math.max(0, t) / RAY_TAU_S));
/** The level of a path of weight `w` (0 … LEVELS − 1). @param {number} w */
export const rayLevel = (w) =>
  Math.min(LEVELS - 1, Math.max(0, Math.floor(2 * Math.log2(w)) + LEVEL_ONE));
/** Level `k`'s opacity and its mix toward white. @param {number} k */
export function levelLook(k) {
  const w = 2 ** ((k - LEVEL_ONE + 0.5) / 2);
  const white = Math.min(0.6, Math.max(0, 0.12 * (k - LEVEL_ONE)));
  return { alpha: 1 - Math.exp(-GAIN * w), white };
}
/** The looks by level. */
export const LOOKS = Object.freeze(Array.from({ length: LEVELS }, (_, k) => levelLook(k)));

/** @type {string[] | null} the CSS colour per (bin, level), made on first use */
let colours = null;
/** The CSS colour of colour bin `bin` at level `k`. @param {number} bin @param {number} k */
export const rayColour = (bin, k) =>
  (colours ??= Array.from({ length: BIN_COUNT * LEVELS }, (_, i) =>
    rgbCss(photonColour(binEnergy(Math.floor(i / LEVELS))), LOOKS[i % LEVELS].white),
  ))[bin * LEVELS + k];

const LOG_L = [Math.log10(wavelengthNm(1e7)), Math.log10(wavelengthNm(1))];
/** The squiggle's screen period (px) for a photon of `eV`. @param {number} eV */
export function squigglePeriod(eV) {
  const t = (Math.log10(wavelengthNm(eV)) - LOG_L[0]) / (LOG_L[1] - LOG_L[0]);
  return 4 + 20 * Math.min(1, Math.max(0, t));
}
/** The points of a squiggle `len` px long of period `per` px: 6 a period. */
export const squigglePoints = (/** @type {number} */ len, /** @type {number} */ per) =>
  Math.ceil((6 * len) / per);

/** The normal offsets (px) of a ray's lines: a double line 2.5 px apart, or one. */
const [DOUBLE, SINGLE, NONE] = [[-1.25, 1.25], [0], []];
/**
 * Add the ray `P[o … o+3]` (x0, y0, x1, y1, canvas px) to `path`: a sine of
 * period `per` px when `per` > 0, else its line (two for a `double` style).
 * Nothing for a ray seen end on (under 0.5 px). Returns the sine's points.
 * @param {{ moveTo: Function, lineTo: Function }} path @param {ArrayLike<number>} P
 * @param {number} o @param {string} style @param {number} per
 */
export function rayPath(path, P, o, style, per) {
  const [x0, y0] = [P[o], P[o + 1]];
  const len = Math.hypot(P[o + 2] - x0, P[o + 3] - y0);
  if (len < 0.5) return 0;
  const [ux, uy] = [(P[o + 2] - x0) / len, (P[o + 3] - y0) / len];
  const n = per > 0 ? squigglePoints(len, per) : 0;
  if (n) path.moveTo(x0, y0);
  for (let i = 1; i <= n; i++) {
    const d = (i / n) * len;
    const a = AMP * Math.sin((2 * Math.PI * d) / per);
    path.lineTo(x0 + ux * d - uy * a, y0 + uy * d + ux * a);
  }
  const offs = n ? NONE : style === 'double' ? DOUBLE : SINGLE;
  for (let i = 0; i < offs.length; i++) {
    path.moveTo(x0 - uy * offs[i], y0 + ux * offs[i]);
    path.lineTo(x0 + ux * len - uy * offs[i], y0 + uy * len + ux * offs[i]);
  }
  return n;
}
