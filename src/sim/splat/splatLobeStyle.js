/**
 * Look of the Orbitals_Mode lobes (canvas-first-ui task 21.5, design §23
 * "Orbitals_Mode lobe contrast"), pure: the tunables in one place, for the
 * maintainer's visual review, and the opacity profile both draw paths share
 * (the WebGPU lobe shaders are generated from these numbers,
 * splatLobeShaders.js; the Canvas fallback paints its sprites and rims from
 * the same functions, splatCanvasLobes.js).
 *
 * Each lobe draws its normalised density n = D / P (P its orbital's +
 * peak, so n = 1 at the + peak; splatLobes.js). The union of the lobes is
 * the per-pixel max of their opacities (a WebGPU `max` blend; the Canvas
 * `lighten`), so a lobe keeps its own shape where it overlaps another:
 * - fill: 0 outside the iso level, `fill` just inside it, rising to `core`
 *   at the peak (a little shading toward the lobe's centre); a faint `glow`
 *   down to `glowIso` keeps the low tails, and a hybrid's small − back lobe
 *   (n ≈ 0.21 side on), in view;
 * - rim: a thin line of `rim` extra opacity, `rimPx` px either side of the
 *   iso level, its colour `rimLight` of the way to white, so every lobe
 *   keeps its outline inside the union;
 * - the Focal_Slab: an out-of-focus lobe's opacity is × its keep (1 − dim),
 *   its iso edge widens by `blurSoft` × blur and its rim fades with the blur.
 * @module sim/splat/splatLobeStyle
 */
import { KERNEL_EDGE } from '#sim/splat/splatShaders.js';

/** The tunables. Levels are in n (a lobe's peak is 1); opacities are 0–1. */
export const LOBE_STYLE = Object.freeze({
  /** Iso level of a lobe's outline. */
  iso: 0.5,
  /** Half-width of the iso edge, in n (screen anti-aliasing comes on top). */
  soft: 0.04,
  /** Opacity just inside the iso level. */
  fill: 0.5,
  /** Opacity at the lobe's peak. */
  core: 0.78,
  /** Faint halo: its level and opacity. */
  glowIso: 0.18,
  glow: 0.12,
  /** Rim: extra opacity, half-width in px, and the mix of its colour toward white. */
  rim: 0.55,
  rimPx: 0.9,
  rimLight: 0.45,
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
  const halo = s.glow * smoothstep(s.glowIso - eg, s.glowIso + eg, n);
  return keep * Math.max(inside * body, halo);
}

/**
 * Rim opacity at `px` screen pixels from a lobe's iso line.
 * @param {number} px @param {number} [keep] @param {number} [blur] @param {typeof LOBE_STYLE} [s]
 */
export const lobeRim = (px, keep = 1, blur = 0, s = LOBE_STYLE) =>
  keep * (1 - blur) * s.rim * (1 - smoothstep(s.rimPx - 0.5, s.rimPx + 0.5, Math.abs(px)));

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
