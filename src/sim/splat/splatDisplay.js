/**
 * Display mapping of the Splat_Renderer's clouds (canvas-first-ui task 23.2,
 * Req 31.7–31.9, 31.11; design §24 "Visible, comparable diffuse clouds"),
 * pure, no imports: the WebGPU tone pass is generated from these numbers
 * (splatShaders.js) and the Canvas fallback calls the same functions
 * (splatGradient.js), so both paths draw one mapping.
 *
 * The task 21.2 tone map 1 − e^(−D^0.7) took the absolute column density D,
 * so a diffuse atom faded out: sodium's 3s peaks at D ≈ 0.024 (opacity 0.07)
 * against fluorine's 4.8 (0.95), though its cloud is 5× larger
 * (`.check/cfui-23.2/densityPeaks.out`). Now each atom's cloud has two
 * channels:
 * - Silhouette (opacity). Its column is normalised to its own peak P
 *   (n = D/P, 1 at the peak; splatPeak.js) and the summed n of overlapping
 *   atoms maps to α(n) = top · T(n) · W(n). T(n) = (1 − e^(−(gain·n)^γ)) /
 *   (1 − e^(−gain^γ)) is the old tone curve at fluorine's peak, so every atom
 *   keeps the profile fluorine had; W(n) = smoothstep(fade, edge, n) ends the
 *   cloud at its own iso level n = `edge`. There, each atom of n* ≥ 2
 *   (C … Ar, Na) reaches 1.465 × its valence ⟨r⟩ and H 1s 1.30 × ⟨r⟩, so the
 *   silhouettes keep the atoms' true size ratio (Na/F 4.97 against ⟨r⟩ 4.96).
 * - Value (brightness). The absolute peak sets the colour's value,
 *   v(P) = floor + (1 − floor) · min(1, asinh(P/knee) / asinh(ref/knee)): a
 *   log-like compression with an exposure floor, so a denser atom reads
 *   brighter (v rises with P) and the most diffuse one keeps `floor`.
 * The intensity drawn over the dark background is v · α (`displayAlpha`).
 * Orbitals_Mode lobes are normalised to their own peak already (task 21.5);
 * their fill takes the same per-atom value (splatLobes.js). The illustrative
 * label's tooltip states the mapping (orbital-label.js `DISPLAY_NOTES`).
 * @module sim/splat/splatDisplay
 */

/** The mapping's tunables, for review at checkpoint 24. */
export const DISPLAY = Object.freeze({
  /** Opacity at an atom's own peak. */
  top: 0.92,
  /** Gain and exponent of the silhouette curve T: the old tone map at fluorine's peak column. */
  gain: 4.8,
  gamma: 0.7,
  /** The iso level of the normalised column where the silhouette ends (W = 1 above it). */
  edge: 0.05,
  /** The level where the edge has faded to nothing (W = 0 below it). */
  fade: 0.02,
  /** Value of the most diffuse atom, the asinh knee and the peak that reaches full value. */
  floor: 0.5,
  knee: 0.2,
  ref: 5,
});

const smooth = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** 1 / (1 − e^(−gain^γ)): T(1) = 1. */
export const T_NORM = 1 / (1 - Math.exp(-(DISPLAY.gain ** DISPLAY.gamma)));

/**
 * Opacity of a summed normalised column `n` (1 at an atom's own peak): the
 * silhouette, non-decreasing in n, 0 at and below `fade`, `top` at n = 1.
 * @param {number} n
 */
export function silhouette(n) {
  const { top, gain, gamma, edge, fade } = DISPLAY;
  if (!(n > fade)) return 0;
  return Math.min(1, top * (1 - Math.exp(-((gain * n) ** gamma))) * T_NORM * smooth(fade, edge, n));
}

/**
 * Value (brightness, 0–1) of an atom of absolute peak column `P` (the
 * exposure-scaled column the records carry): non-decreasing in P, `floor` at
 * P → 0, 1 from `ref` up.
 * @param {number} P
 */
export function cloudValue(P) {
  const { floor, knee, ref } = DISPLAY;
  const t = P > 0 ? Math.min(1, Math.asinh(P / knee) / Math.asinh(ref / knee)) : 0;
  return floor + (1 - floor) * t;
}

/**
 * Intensity drawn over the dark background (value × opacity) where an atom
 * of peak `P` has the column `D`: non-decreasing in D at one P, and at the
 * peak (D = P) non-decreasing in P.
 * @param {number} D @param {number} P
 */
export const displayAlpha = (D, P) => (P > 0 ? cloudValue(P) * silhouette(D / P) : 0);
