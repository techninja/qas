/**
 * The annihilation flash (subatomic-expansion task 3.28, Req 34.6; split from
 * rendererTracks.js): where a positron stops and annihilates, a soft radial
 * glow, warm white fading through pink, for `FLASH_S`; it blooms from 8 to
 * 22 px as it fades, and under Reduced_Motion it holds at 14 px and only
 * fades. Like the tracks it runs on the fade clock, so a pause freezes it.
 * Its two back-to-back 511 keV photons are Photon_Rays like any other, drawn
 * in the photon palette by rendererTracksRays.js (task 3.29), and not in the
 * Cloud_Chamber_View, as a real chamber shows none.
 * @module sim/rendererTracksFlash
 */
import { reducedMotion } from '#sim/rendererTrapDraw.js';
import { FLASH_CAPACITY, FLASH_STRIDE } from '#sim/trackBuffer.js';

/** The flash's life, s of the fade clock. */
export const FLASH_S = 0.3;
/** The flash's peak opacity (gentle) and its radius, px: blooming R0 → R1, or held at R_STILL. */
const FLASH_ALPHA = 0.75;
const [R0, R1, R_STILL] = [8, 22, 14];

/**
 * Draw the live annihilation flashes of `b`.
 * @param {CanvasRenderingContext2D} ctx @param {import('#sim/trackBuffer.js').TrackBuffer} b
 * @param {any} f  the projection (rendererTracksView.js) @param {number} now
 * @returns {number} the flashes drawn
 */
export function drawFlashes(ctx, b, f, now) {
  let flashes = 0;
  const still = reducedMotion();
  for (let i = 0; b.flashes && i < Math.min(b.nFlash, FLASH_CAPACITY); i++) {
    const o = i * FLASH_STRIDE;
    const age = now - b.flashes[o + 3];
    const p = age >= 0 && age < FLASH_S ? f.point(b.flashes, o) : null;
    if (!p) continue;
    const u = age / FLASH_S;
    const r = still ? R_STILL : R0 + (R1 - R0) * Math.sqrt(u);
    const g = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], r);
    g.addColorStop(0, 'rgb(255 247 237 / 85%)');
    g.addColorStop(0.35, 'rgb(244 114 182 / 45%)');
    g.addColorStop(1, 'rgb(244 114 182 / 0%)');
    ctx.globalAlpha = FLASH_ALPHA * (1 - u);
    ctx.fillStyle = g;
    ctx.fillRect(p[0] - r, p[1] - r, 2 * r, 2 * r);
    flashes++;
  }
  return flashes;
}
