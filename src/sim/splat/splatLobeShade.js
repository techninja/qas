/**
 * Surface shading of the Orbitals_Mode lobes (canvas-first-ui task 23.1,
 * Req 31.3; design §24 "Teardrop lobe silhouettes"), pure: the tunables of
 * the light in one place for the maintainer's review, and the pseudo-normal
 * and shade both draw paths share (the WebGPU lobe shaders are generated
 * from these numbers, splatLobeShaders.js; the Canvas fallback builds its
 * gradient stops from the same functions, splatCanvasLobeShape.js).
 *
 * A lobe draws its normalised column density n (1 at its + peak). Inside
 * its iso line it is shaded as a height field H = h·√t, t = (n − iso) /
 * (1 − iso), h the lobe's minor screen σ (px) × `relief`: H rises like a
 * sphere's rim from the iso line (vertical there) to a dome at the peak, so
 * the pseudo-normal is N ∝ (−h·∇n / (2(1 − iso)), √t), outward and in the
 * screen plane on the silhouette and toward the viewer at the peak. ∇n is
 * the analytic gradient of the lobe's summed Gaussians (splatLobeGauss.js).
 * It is lit by one soft key light (wrapped Lambert, `wrap`) over an
 * `ambient` floor, plus a Fresnel-like rim light toward white where N turns
 * away from the viewer. Outside the iso line (the faint halo) the shade is
 * the flat `haloShade`.
 * @module sim/splat/splatLobeShade
 */
import { LOBE_STYLE } from '#sim/splat/splatLobeStyle.js';

const k = [-0.5, -0.65, 0.57];
const kl = Math.hypot(...k);

/** The tunables. Directions are in screen space (x right, y down, z toward the viewer). */
export const LOBE_LIGHT = Object.freeze({
  /** Unit direction toward the key light: upper left, in front. */
  key: Object.freeze(k.map((c) => c / kl)),
  /** Height of the lobe's dome over its minor screen σ. */
  relief: 1,
  /** Shade with the key light behind the surface, and the key light's gain. */
  ambient: 0.5,
  diffuse: 0.62,
  /** Wrapped Lambert: light reaches `wrap` past the terminator. */
  wrap: 0.3,
  /** Rim light: its mix toward white where N is in the screen plane, and its falloff. */
  fresnel: 0.28,
  fresnelPow: 3,
  /** Shade of the halo outside the iso line. */
  haloShade: 0.8,
  /**
   * Sharpness of the per-pixel blend of the lobes' shading: each lobe weighs 2^(sharp·(n − 1)),
   * so where two lobes overlap the one of larger n gives the shade (4:1 at Δn = 0.1).
   */
  sharp: 20,
});

/**
 * Pseudo-normal [x, y, z] (unit) at normalised density `n` with the analytic
 * gradient (gx, gy) of n per px, for a lobe of height scale `h` px.
 * @param {number} gx @param {number} gy @param {number} n @param {number} h
 * @param {typeof LOBE_LIGHT} [s]
 * @returns {[number, number, number]}
 */
export function lobeNormal(gx, gy, n, h, s = LOBE_LIGHT) {
  const iso = LOBE_STYLE.iso;
  const t = Math.min(1, Math.max(0, (n - iso) / (1 - iso)));
  const f = (s.relief * h) / (2 * (1 - iso));
  const v = [-gx * f, -gy * f, Math.sqrt(t)];
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 1];
}

/**
 * Shade (× the colour) and glint (the mix toward white) of a surface normal,
 * `inside` the iso level (1) or in the halo (0), blended between.
 * @param {ArrayLike<number>} N @param {number} [inside] @param {typeof LOBE_LIGHT} [s]
 */
export function lobeShade(N, inside = 1, s = LOBE_LIGHT) {
  const d = N[0] * s.key[0] + N[1] * s.key[1] + N[2] * s.key[2];
  const diff = Math.min(1, Math.max(0, (d + s.wrap) / (1 + s.wrap)));
  const lit = s.ambient + s.diffuse * diff;
  return {
    shade: s.haloShade + (lit - s.haloShade) * inside,
    glint: inside * s.fresnel * Math.max(0, 1 - N[2]) ** s.fresnelPow,
  };
}

/**
 * The shaded colour (0–1) of base colour `c`.
 * @param {ArrayLike<number>} c @param {number} shade @param {number} glint
 */
export const shadeColour = (c, shade, glint) =>
  [0, 1, 2].map((i) => Math.min(1, Math.max(0, c[i] * shade * (1 - glint) + glint)));

/** Weight of a lobe's shading in the per-pixel blend. @param {number} n @param {number} keep */
export const shadeWeight = (n, keep = 1) => keep * 2 ** (LOBE_LIGHT.sharp * (n - 1));
