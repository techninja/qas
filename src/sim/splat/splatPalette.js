/**
 * Colour checks of the Orbitals_Mode phase palette (canvas-first-ui task
 * 23.3, Req 31.12, 31.14; design §24 "Contrast and colour for attention"),
 * pure, no imports: sRGB colours as 0–255 triples.
 *
 * - Relative luminance and contrast ratio as WCAG 2.1 defines them (SC
 *   1.4.11, non-text contrast: ≥ 3:1 for the parts of a graphic needed to
 *   understand it): L = 0.2126 R + 0.7152 G + 0.0722 B of the linearised
 *   channels, and (L₁ + 0.05) / (L₂ + 0.05).
 * - Colour-vision deficiency: the Machado–Oliveira–Fernandes simulation
 *   (IEEE TVCG 15(6), 1291–1298, 2009) at severity 1, the 3×3 matrices of
 *   protanopia, deuteranopia and tritanopia applied to linear RGB.
 * - CIELAB (D65) and the CIE76 colour difference ΔE*ab, the Euclidean
 *   distance in L*a*b*.
 * @module sim/splat/splatPalette
 */

/** The canvas background behind the clouds (`#050811`, src/index.html `#appShell`). */
export const BACKGROUND = Object.freeze([5, 8, 17]);

/** One sRGB channel (0–255) in linear light (0–1). @param {number} c */
export const toLinear = (c) => {
  const s = Math.min(1, Math.max(0, c / 255));
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
/** One linear channel (0–1) as sRGB 0–255. @param {number} l */
export const toSrgb = (l) => {
  const x = Math.min(1, Math.max(0, l));
  return 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
};

/** WCAG 2.1 relative luminance of an sRGB colour. @param {ArrayLike<number>} rgb */
export const luminance = (rgb) =>
  0.2126 * toLinear(rgb[0]) + 0.7152 * toLinear(rgb[1]) + 0.0722 * toLinear(rgb[2]);

/** WCAG 2.1 contrast ratio of two sRGB colours, ≥ 1. @param {ArrayLike<number>} a @param {ArrayLike<number>} b */
export function contrast(a, b) {
  const [la, lb] = [luminance(a), luminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Machado et al. (2009) simulation matrices at severity 1, on linear RGB (rows R, G, B). */
export const CVD = Object.freeze({
  protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998], // prettier-ignore
  deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881], // prettier-ignore
  tritanopia: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039], // prettier-ignore
});

/**
 * An sRGB colour as seen under a colour-vision deficiency (`'normal'`: unchanged).
 * @param {ArrayLike<number>} rgb @param {'normal' | keyof typeof CVD} kind @returns {number[]}
 */
export function simulate(rgb, kind) {
  const m = kind === 'normal' ? null : CVD[kind];
  if (!m) return [rgb[0], rgb[1], rgb[2]];
  const l = [0, 1, 2].map((i) => toLinear(rgb[i]));
  return [0, 1, 2].map((r) => toSrgb(m[3 * r] * l[0] + m[3 * r + 1] * l[1] + m[3 * r + 2] * l[2]));
}

/** CIELAB (D65) of an sRGB colour. @param {ArrayLike<number>} rgb @returns {number[]} */
export function toLab(rgb) {
  const [r, g, b] = [0, 1, 2].map((i) => toLinear(rgb[i]));
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (/** @type {number} */ t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116); // prettier-ignore
  const [fx, fy, fz] = [f(X), f(Y), f(Z)];
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** CIE76 colour difference ΔE*ab of two sRGB colours. @param {ArrayLike<number>} a @param {ArrayLike<number>} b */
export function deltaE(a, b) {
  const [p, q] = [toLab(a), toLab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/**
 * `top` composited over `under` at opacity `a`, in sRGB as the canvas blends (both paths blend
 * non-linearly encoded values). @param {ArrayLike<number>} top @param {number} a
 * @param {ArrayLike<number>} under @returns {number[]}
 */
export const over = (top, a, under) => [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a));

/**
 * `rgb` moved to the relative luminance of `ref`, its hue kept: mixed toward white in linear light
 * when darker, scaled down when lighter. @param {ArrayLike<number>} rgb @param {ArrayLike<number>} ref
 * @returns {number[]}
 */
export function matchLuminance(rgb, ref) {
  const [L, Lt] = [luminance(ref), luminance(rgb)];
  const lin = [0, 1, 2].map((i) => toLinear(rgb[i]));
  const s = Lt < L ? (L - Lt) / (1 - Lt) : 0;
  return lin.map((v) => toSrgb(Lt < L ? v + (1 - v) * s : (v * L) / Lt));
}
