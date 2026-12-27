/**
 * Look of the Orbitals_Mode lobes (canvas-first-ui tasks 21.5 and 23.1,
 * design §23, §24), pure: the tunables in one place, for the maintainer's
 * visual review, and the opacity profile both draw paths share (the WebGPU
 * lobe shaders are generated from these numbers, splatLobeShaders.js; the
 * Canvas fallback draws its silhouettes and rims from the same levels,
 * splatCanvasLobes.js).
 *
 * Each lobe draws its normalised column density n = D / P, the sum of its
 * full fitted mixture (P its orbital's + peak, so n = 1 at the + peak;
 * splatLobes.js), so its silhouette at `iso` is the true lobe's. The union
 * of the lobes is the per-pixel max of their opacities (a WebGPU `max`
 * blend; the Canvas `lighten`), so a lobe keeps its own shape where it
 * overlaps another. The surface shading inside the iso line (the
 * pseudo-normal, key light and rim light) is splatLobeShade.js.
 * - fill: 0 outside the iso level, `fill` just inside it, rising to `core`
 *   at the peak; a faint halo, `glow` × n / iso down to `glowIso`, keeps the
 *   low tails and a hybrid's small − back lobe (n ≈ 0.19–0.22 side on) in
 *   view, and where two halos overlap the larger n wins the max;
 * - rim: a thin line of `rim` extra opacity, `rimPx` px either side of the
 *   iso level, in its own phase's colour `rimLight` of the way to white, so
 *   every lobe keeps its outline inside the union; the edge holds ≥ 3:1
 *   against the background (`edgeColour`, task 23.3, Req 31.14). The −
 *   phase's second cue (Req 31.13) is a double rim: a second line `rimGap`
 *   px inside the iso line (at most `rimGapFrac` of the part's minor σ);
 * - the phase-tie rule (task 23.3): inside the iso line of a − part of keep
 *   ≥ `ownKeep` only the − phase draws (its fill, shade and double rim; a +
 *   rim there is hidden), so both phases of a p orbital read even over a
 *   denser s shell; elsewhere the phase of the larger fill draws;
 * - the Focal_Slab: an out-of-focus lobe's opacity is × its keep (1 − dim),
 *   its iso edge widens by `blurSoft` × blur and its rim fades with the blur.
 * The Lobe_Style (task 25.1, Req 32.1, 32.2): `faithful` |ψ|² eggs or the
 * `textbook` teardrops of the second fit set (orbitalTextbookFits.js).
 * @module sim/splat/splatLobeStyle
 */
import { KERNEL_EDGE } from '#sim/splat/splatShaders.js';
import { BACKGROUND, over } from '#sim/splat/splatPalette.js';

/** @typedef {'faithful' | 'textbook'} LobeStyle */
/** The Lobe_Styles, in the order the drawer's switch lists them. */
export const LOBE_STYLES = Object.freeze(['faithful', 'textbook']);
/** Lobe_Style drawn when none is given or the stored one is unknown (Req 32.2, 32.12). */
export const DEFAULT_LOBE_STYLE = 'faithful';
/** A known Lobe_Style, or the default for anything else. @param {unknown} style @returns {LobeStyle} */
export const lobeStyleOf = (style) =>
  /** @type {LobeStyle} */ (
    typeof style === 'string' && LOBE_STYLES.includes(style) ? style : DEFAULT_LOBE_STYLE
  );

/** The tunables. Levels are in n (a lobe's peak is 1); opacities are 0–1. */
export const LOBE_STYLE = Object.freeze({
  /** Iso level of a lobe's outline. */
  iso: 0.5,
  /** Half-width of the iso edge, in n (screen anti-aliasing comes on top). */
  soft: 0.04,
  /** Opacity just inside the iso level. */
  fill: 0.6,
  /** Opacity at the lobe's peak. */
  core: 0.82,
  /** Faint halo: its level and opacity. */
  glowIso: 0.18,
  glow: 0.12,
  /** Rim: extra opacity, half-width in px, and the mix of its colour toward white. */
  rim: 0.65,
  rimPx: 0.9,
  rimLight: 0.45,
  /** The − phase's inner rim line: its distance inside the iso line (px) and its cap (× the minor σ). */
  rimGap: 3.5,
  rimGapFrac: 0.3,
  /** Keep from which a − part owns the pixels inside its iso line (the phase-tie rule). */
  ownKeep: 0.5,
  /** Iso edge widening, in n, at slab blur 1. */
  blurSoft: 0.25,
  /**
   * A part whose centroid lies 50 pm or more behind its atom draws at (1 − depthTie) of its
   * peak, so of two parts seen one behind the other (a p orbital end on) the front one wins
   * the max, as if it hid the back one.
   */
  depthTie: 0.04,
});

/** @param {number} a @param {number} b @param {number} x */
export const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Fill opacity of a lobe at normalised density `n`.
 * @param {number} n @param {number} [keep]  1 − the slab dim
 * @param {number} [blur]  slab blur, 0–1 @param {number} [fw]  n per screen px (0: none)
 * @param {typeof LOBE_STYLE} [s]
 */
export function lobeFill(n, keep = 1, blur = 0, fw = 0, s = LOBE_STYLE) {
  const e = Math.max(s.soft + s.blurSoft * blur, fw);
  const inside = smoothstep(s.iso - e, s.iso + e, n);
  const body = s.fill + (s.core - s.fill) * smoothstep(s.iso, 1, n);
  const eg = Math.max(s.soft, fw);
  const halo = s.glow * smoothstep(s.glowIso - eg, s.glowIso + eg, n) * Math.min(1, n / s.iso);
  return keep * Math.max(inside * body, halo);
}

/**
 * Rim opacity at `px` screen pixels from a lobe's iso line.
 * @param {number} px @param {number} [keep] @param {number} [blur] @param {typeof LOBE_STYLE} [s]
 */
export const lobeRim = (px, keep = 1, blur = 0, s = LOBE_STYLE) =>
  keep * (1 - blur) * s.rim * (1 - smoothstep(s.rimPx - 0.5, s.rimPx + 0.5, Math.abs(px)));

/** Inner rim distance (px) of a − part of minor screen σ `h` px. @param {number} h @param {typeof LOBE_STYLE} [s] */
export const rimGapPx = (h, s = LOBE_STYLE) => Math.min(s.rimGap, s.rimGapFrac * h);
/**
 * Double rim of a − part at signed distance `px` (> 0 inside) from its iso line: the outer line
 * and the inner one `gap` px inside. @param {number} px @param {number} gap @param {number} [keep]
 * @param {number} [blur] @param {typeof LOBE_STYLE} [s]
 */
export const lobeRimMinus = (px, gap, keep = 1, blur = 0, s = LOBE_STYLE) =>
  Math.max(lobeRim(px, keep, blur, s), lobeRim(px - gap, keep, blur, s));

/** Whether a part of phase sign `sign` and keep `keep` owns the pixels inside its iso line. @param {number} sign @param {number} keep */
export const ownsBody = (sign, keep) => sign < 0 && keep >= LOBE_STYLE.ownKeep;

/**
 * The drawn edge of a lobe of phase colour `rgb` (sRGB 0–255) at its rim's peak with nothing under
 * it, the faintest edge either path draws (the Canvas stroke's outer half, the WebGPU rim just
 * outside the fill): the colour `rimLight` of the way to white at `rim` opacity over the
 * background. @param {ArrayLike<number>} rgb @param {typeof LOBE_STYLE} [s] @returns {number[]}
 */
export const edgeColour = (rgb, s = LOBE_STYLE) =>
  over(lighten([0, 1, 2].map((i) => rgb[i] / 255), s.rimLight).map((v) => 255 * v), s.rim, BACKGROUND); // prettier-ignore

/**
 * The lobe kernel's profile, 1 at the centre and 0 at the KERNEL_R σ rim
 * (the windowed Gaussian of the splat shaders).
 * @param {number} r2  squared Mahalanobis radius
 */
export const lobeProfile = (r2) =>
  Math.max(0, (Math.exp(-0.5 * r2) - KERNEL_EDGE) / (1 - KERNEL_EDGE));

/**
 * Mahalanobis radius (σ) where a lobe of peak `n0` crosses `level`; 0 when it never does.
 * @param {number} n0 @param {number} [level]
 */
export function isoRadius(n0, level = LOBE_STYLE.iso) {
  if (!(n0 > level)) return 0;
  return Math.sqrt(-2 * Math.log((level / n0) * (1 - KERNEL_EDGE) + KERNEL_EDGE));
}

/** sRGB 0–1 colour `c` mixed `t` of the way to white. @param {ArrayLike<number>} c @param {number} t */
export const lighten = (c, t) => [0, 1, 2].map((i) => c[i] + (1 - c[i]) * t);
