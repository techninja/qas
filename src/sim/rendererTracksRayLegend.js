/**
 * The Photon_Ray legend on the canvas (subatomic-expansion task 3.29; Req
 * 18.2, 35.3, 35.5; design Component 19 "Labels"): a small key in the
 * bottom-right corner of #simCanvas, the corner the Cloud_Chamber_View's
 * energy legend uses (the two never show together), above the sim HUD.
 * Shown in the normal view while the ray toggle is on and a ray was born
 * within `LEGEND_HOLD_S` of the fade clock, so it does not blink between
 * flashes. One bar from low to high energy, each band named under it: IR
 * dashed, the visible spectrum, UV dashed, X and γ double; then "IR, UV, X,
 * γ: stand-in colours", and with the squiggle on "wave: not to scale". The
 * full legend with the ranges is in the source palette
 * (sandboxFieldRadiationRays.js). Painted directly each frame, as the
 * chamber's legend is; the stress case then kept its rays-off frame rate on
 * the Reference_Device (`.check/subatomic-3.29/bench-direct.out`).
 * @module sim/rendererTracksRayLegend
 */
import { BANDS, binEnergy, photonCss, rgbCss, spectralRgb } from '#sim/particlePalette.js';

/** s of the fade clock the legend stays after the newest ray. */
export const LEGEND_HOLD_S = 3;
/** Size (px, without and with the squiggle line), band widths and gap of the bar. */
const [W, H, H_WAVE] = [184, 50, 62];
const SEG_W = [20, 62, 26, 30, 30];
const GAP = 4;
/** Its bottom edge sits this far above the canvas bottom, clear of the sim HUD. */
const BOTTOM = 60;
const TEXT = 'rgb(203 213 225 / 90%)';

/** The legend's text: title, band names, the stand-in note, the squiggle note. @param {boolean} squiggle */
export const rayLegendText = (squiggle) => ({
  title: 'photon colour: energy = wavelength',
  labels: BANDS.map((b) => b.short),
  note: 'IR, UV, X, γ: stand-in colours',
  wave: squiggle ? 'wave: not to scale' : '',
});

/** Paint the legend with its top-left corner at (x, y). */
function paint(/** @type {any} */ ctx, /** @type {number} */ x, y, squiggle) {
  const t = rayLegendText(squiggle);
  const h = squiggle ? H_WAVE : H;
  ctx.fillStyle = 'rgb(2 6 23 / 72%)';
  ctx.fillRect(x - 6, y - 5, W + 12, h + 8);
  ctx.font = '10px ui-sans-serif, system-ui, sans-serif';
  [ctx.textBaseline, ctx.textAlign, ctx.fillStyle] = ['top', 'left', TEXT];
  ctx.fillText(t.title, x, y);
  const by = y + 18;
  let sx = x;
  BANDS.forEach((b, i) => {
    const w = SEG_W[i];
    if (b.style === 'solid') {
      const g = ctx.createLinearGradient(sx, 0, sx + w, 0);
      for (let k = 0; k <= 8; k++) g.addColorStop(k / 8, rgbCss(spectralRgb(750 - (370 * k) / 8)));
      ctx.fillStyle = g;
      ctx.fillRect(sx, by - 3, w, 6);
    } else {
      ctx.strokeStyle = photonCss(binEnergy(b.first + (b.bins >> 1)));
      ctx.lineWidth = 1.5;
      ctx.setLineDash(b.style === 'dash' ? [4, 3] : []);
      for (const d of b.style === 'double' ? [-2, 2] : [0]) {
        ctx.beginPath();
        ctx.moveTo(sx, by + d);
        ctx.lineTo(sx + w, by + d);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    [ctx.fillStyle, ctx.textAlign] = [TEXT, 'center'];
    ctx.fillText(t.labels[i], sx + w / 2, by + 6);
    sx += w + GAP;
  });
  ctx.textAlign = 'left';
  ctx.fillText(t.note, x, by + 20);
  if (t.wave) ctx.fillText(t.wave, x, by + 32);
}

/**
 * Draw the legend on a `w` × `h` canvas.
 * @param {CanvasRenderingContext2D} ctx @param {number} w @param {number} h @param {boolean} squiggle
 */
export function drawRayLegend(ctx, w, h, squiggle) {
  ctx.save();
  ctx.globalAlpha = 1;
  paint(ctx, w - W - 16, h - BOTTOM - (squiggle ? H_WAVE : H), squiggle);
  ctx.restore();
}
