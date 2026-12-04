/**
 * Opacity profiles of the Canvas fallback (splatCanvas.js), pure: one atom's
 * records (splatProject.js layout) turned into radial-gradient stops.
 *
 * The 2D canvas cannot accumulate signed density and tone-map the sum, so
 * the fallback approximates per atom:
 * - An atom's radial Gaussians (concentric and isotropic: the Density_Mode
 *   fits and the s shells, the only fits with negative weights, see
 *   `.check/cfui-21.2/negWeights.mjs`) merge into one circular profile
 *   sampled from their exact signed sum, clamped at 0: a positive-only
 *   screen-space fit of the signed mixture.
 * - Its other Gaussians (the p, d and hybrid lobes, all positive) are each an
 *   elliptical sprite of the kernel's profile; any negative one is dropped.
 * - An atom of radial Gaussians only (Density_Mode) is mapped exactly,
 *   T(D) of its own column through the display mapping (splatDisplay.js
 *   `silhouette`: the records carry each atom's column over its own peak and
 *   its value in the colour, task 23.2). A Density_Mode bond term (kind ±3,
 *   splatDensity.js) draws its increment over the atoms' column B at its
 *   centre, T(B + D) − T(B), as WebGPU does. Otherwise one linear scale per atom,
 *   T(D₀)/D₀ at its centre column D₀, maps density to opacity, so the
 *   isolated atom's centre matches the WebGPU path and its lobes add up
 *   linearly; the faint tails come out dimmer than on WebGPU.
 * Overlapping atoms combine with `lighten` compositing (splatCanvas.js,
 * task 23.3), not through one mapping of their summed density.
 * @module sim/splat/splatGradient
 */
import { INST_FLOATS } from '#sim/splat/splatProject.js';
import { KERNEL_EDGE, KERNEL_NORM, KERNEL_R, kernel } from '#sim/splat/splatShaders.js';
import { silhouette as toneAlpha } from '#sim/splat/splatDisplay.js';

/** Stops of a radial group's profile. */
export const RADIAL_STOPS = 16;

/** @typedef {{ x: number, y: number, reach: number, alphas: number[] }} RadialDraw */
/** @typedef {{ at: number, peak: number, reach: number }} EllipseDraw  record offset, centre opacity, drawn radius (σ) */

/** Squared Mahalanobis distance of (x, y) from the record at offset `b`. @param {ArrayLike<number>} d @param {number} b @param {number} x @param {number} y */
export function mahalanobis2(d, b, x, y) {
  const [dx, dy] = [x - d[b], y - d[b + 1]];
  const a2 = d[b + 2] ** 2 + d[b + 3] ** 2,
    b2 = d[b + 4] ** 2 + d[b + 5] ** 2;
  const pa = dx * d[b + 2] + dy * d[b + 3],
    pb = dx * d[b + 4] + dy * d[b + 5];
  return (pa * pa) / (a2 * a2) + (pb * pb) / (b2 * b2);
}

/**
 * Column density (exposure-scaled) the atoms' records [0, count) of `d` draw
 * at screen (x, y): every record but the bond terms (|kind| > 2.5).
 * @param {ArrayLike<number>} d @param {number} count @param {number} x @param {number} y
 */
export function atomColumn(d, count, x, y) {
  let t = 0;
  for (let b = 0; b < count * INST_FLOATS; b += INST_FLOATS)
    if (Math.abs(d[b + 11]) < 2.5) t += d[b + 6] * kernel(mahalanobis2(d, b, x, y));
  return t;
}

/**
 * Draw plan of one atom (or bond term): records [from, to) of `d`, of the
 * `count` it holds (a bond term's background column).
 * @param {ArrayLike<number>} d @param {number} from @param {number} to @param {number} [count]
 * @returns {{ radial: RadialDraw | null, ellipses: EllipseDraw[] }}
 */
export function atomPlan(d, from, to, count = to) {
  const rad = [],
    ell = [];
  for (let i = from; i < to; i++)
    (Math.abs(d[i * INST_FLOATS + 11]) > 1.5 ? rad : ell).push(i * INST_FLOATS);
  const sig = (/** @type {number} */ b) =>
    Math.sqrt(Math.hypot(d[b + 2], d[b + 3]) * Math.hypot(d[b + 4], d[b + 5]));
  let x = 0,
    y = 0,
    wsum = 0;
  if (rad.length) [x, y] = [d[rad[0]], d[rad[0] + 1]];
  else {
    for (const b of ell)
      [x, y, wsum] = [x + d[b] * d[b + 6], y + d[b + 1] * d[b + 6], wsum + d[b + 6]];
    [x, y] = wsum > 0 ? [x / wsum, y / wsum] : [d[from * INST_FLOATS], d[from * INST_FLOATS + 1]];
  }
  let d0 = 0;
  for (const b of rad) d0 += d[b + 6] * kernel(0);
  for (const b of ell) if (d[b + 6] > 0) d0 += d[b + 6] * kernel(mahalanobis2(d, b, x, y));
  if (!(d0 > 0)) return { radial: null, ellipses: [] };
  const exact = !ell.length;
  const scale = toneAlpha(d0) / d0;
  const B =
    Math.abs(d[from * INST_FLOATS + 11]) > 2.5 ? Math.max(0, atomColumn(d, count, x, y)) : 0;
  const opacity = (/** @type {number} */ D) =>
    exact ? toneAlpha(B + D) - toneAlpha(B) : Math.min(1, scale * Math.max(0, D));
  let radial = null;
  if (rad.length) {
    const sigmas = rad.map(sig);
    const D = (/** @type {number} */ r) =>
      rad.reduce((t, b, m) => t + d[b + 6] * kernel((r / sigmas[m]) ** 2), 0);
    // Stop where the profile fades below half a level: less fill for the faint tail.
    const full = KERNEL_R * Math.max(...sigmas);
    let reach = full;
    while (reach > full / 8 && opacity(D(reach * 0.9)) < FADE) reach *= 0.9;
    const alphas = Array.from({ length: RADIAL_STOPS }, (_, s) =>
      opacity(D((reach * s) / (RADIAL_STOPS - 1))),
    );
    radial = { x, y, reach, alphas };
  }
  const ellipses = ell
    .filter((b) => d[b + 6] > 0)
    .map((b) => ({ at: b, peak: scale * d[b + 6], reach: ellipseReach(scale * d[b + 6]) }))
    .filter((e) => e.reach > 0);
  return { radial, ellipses };
}

/** Opacity below which a profile is not drawn: half an 8-bit level. */
export const FADE = 0.5 / 255;

/**
 * Radius (σ) inside which an elliptical Gaussian of centre opacity `peak`
 * is at least FADE opaque; 0 when it never is.
 * @param {number} peak
 */
export function ellipseReach(peak) {
  const a = FADE / peak;
  if (!(a < kernel(0))) return 0;
  const e = a * (1 - KERNEL_EDGE) * KERNEL_NORM + KERNEL_EDGE;
  return Math.min(KERNEL_R, Math.sqrt(-2 * Math.log(e)));
}

/** The windowed kernel's centre value: an ellipse of peak p is drawn at opacity p·ELLIPSE_GAIN·profile. */
export const ELLIPSE_GAIN = kernel(0);
/**
 * Opacity profile of one elliptical Gaussian, 1 at the centre, at ρ = r / (KERNEL_R σ).
 * @param {number} rho
 */
export const ellipseProfile = (rho) => kernel((KERNEL_R * rho) ** 2) / ELLIPSE_GAIN;
