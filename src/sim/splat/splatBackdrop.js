/**
 * The Combined_Mode backdrop (canvas-first-ui task 23.5, Req 31.20; design
 * §24 "Combined view and the default"), pure: the Density_Mode promolecule
 * (the same records, splatInstances.js with `display`, and the same per-atom
 * display mapping, splatDisplay.js) drawn under the Orbitals_Mode lobes,
 * subordinate to them:
 * - its opacity is `BACKDROP.alpha` × the Density_Mode silhouette
 *   (`backdropAlpha`), at most `alpha`, below the lobe body's `fill`
 *   (splatLobeStyle.js), so the lobes' fills cover it;
 * - its colour moves `desat` of the way to its grey (`desaturate`, the
 *   Rec. 709 luma of the encoded channels, as both paths blend them), so
 *   the phase colours on top stay the saturated ones;
 * - every lobe edge keeps ≥ 3:1 against the brightest backdrop pixel, every
 *   element at full value, both phases, under the four vision types of
 *   splatPalette.js (`splatBackdrop.test.js`). The sweep is in
 *   `.check/cfui-23.5/backdropSweep.out`: the worst pair is the − phase's rim
 *   over a sulfur backdrop under deuteranopia, 3.54:1 at `alpha` 0.2 and
 *   3.13:1 at 0.25, so `alpha` is 0.22.
 * WebGPU draws it with BACKDROP_TONE_WGSL (the Density_Mode tone at
 * `alpha`) under the lobes already on the canvas; the Canvas fallback draws
 * its cloud buffer at `alpha` with `destination-over` (splatGpu.js,
 * splatCanvas.js). Both take the records' colours desaturated here
 * (`backdropRecords`): the tone's colour is the density-weighted mean of the
 * records', and the desaturation is linear, so they agree.
 * @module sim/splat/splatBackdrop
 */
import { silhouette } from '#sim/splat/splatDisplay.js';
import { INST_FLOATS } from '#sim/splat/splatProject.js';
import { toneWgsl } from '#sim/splat/splatShaders.js';

/** The backdrop's tunables, for review at checkpoint 24. */
export const BACKDROP = Object.freeze({
  /** Opacity of the backdrop at the Density_Mode silhouette's full opacity. */
  alpha: 0.22,
  /** How far its colour moves toward its grey (0: none, 1: grey). */
  desat: 0.6,
});

/** Luma weights of the encoded channels (Rec. 709). */
const LUMA = [0.2126, 0.7152, 0.0722];

/**
 * A colour (any scale) `t` of the way to its grey.
 * @param {ArrayLike<number>} rgb @param {number} [t] @returns {number[]}
 */
export function desaturate(rgb, t = BACKDROP.desat) {
  const g = LUMA[0] * rgb[0] + LUMA[1] * rgb[1] + LUMA[2] * rgb[2];
  return [0, 1, 2].map((i) => rgb[i] + (g - rgb[i]) * t);
}

/** Backdrop opacity of a summed normalised column `n` (splatDisplay.js `silhouette`). @param {number} n */
export const backdropAlpha = (n) => BACKDROP.alpha * silhouette(n);

/**
 * Desaturate the colours (record floats 8–10, splatProject.js) of the first `count` instance
 * records in `data`, in place.
 * @param {Float32Array} data @param {number} count @param {number} [t]
 */
export function backdropRecords(data, count, t = BACKDROP.desat) {
  for (let i = 0, b = 8; i < count; i++, b += INST_FLOATS) {
    const g = LUMA[0] * data[b] + LUMA[1] * data[b + 1] + LUMA[2] * data[b + 2];
    for (let c = 0; c < 3; c++) data[b + c] += (g - data[b + c]) * t;
  }
}

/** The WebGPU tone pass of the backdrop: the Density_Mode tone at `BACKDROP.alpha`. */
export const BACKDROP_TONE_WGSL = toneWgsl(BACKDROP.alpha);
