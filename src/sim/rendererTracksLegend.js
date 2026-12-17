/**
 * The Cloud_Chamber_View's legend (subatomic-expansion task 3.28; Req 34.7,
 * 23.1; design Component 19 "Colour"): the stated energy scale of the
 * Ionisation_Tracks, a viridis bar from 1 keV to 10 MeV on a log scale, and
 * the Range_Scale the kernel shortens every charged range by, marked
 * illustrative (task 3.27's hand-over). Drawn in the bottom-right corner of
 * #simCanvas while the view is on, under the tool overlays; the normal view
 * keeps its canvas clear. The Range_Scale is read once per epoch
 * (`setLegendRangeScale`, from the worker's `trackInfo`).
 * @module sim/rendererTracksLegend
 */
import { viridis } from '#sim/trackStyle.js';

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
let rangeScale = NaN;
/** The Range_Scale of the loaded scene (NaN until read). @param {number} r */
export const setLegendRangeScale = (r) => void (rangeScale = Number(r));
/** The Range_Scale last read (NaN before), which the track details state too (task 13.22). */
export const legendRangeScale = () => rangeScale;

/** `r` as "7.25×10⁷" (or "10⁷"). @param {number} r */
export function sciText(r) {
  const e = Math.floor(Math.log10(r));
  const m = Math.round((r / 10 ** e) * 100) / 100;
  const pow = `10${String(e)
    .replace('-', '⁻')
    .replace(/\d/g, (d) => SUP[+d])}`;
  return m === 1 ? pow : `${m}×${pow}`;
}

/** The legend's lines: its title and, when known and not 1, the Range_Scale note. */
export function legendText() {
  const note =
    Number.isFinite(rangeScale) && rangeScale > 0 && rangeScale !== 1
      ? `ranges ÷ ${sciText(rangeScale)} · illustrative`
      : '';
  return { title: 'track colour: kinetic energy (log)', lo: '1 keV', hi: '10 MeV', note };
}

/**
 * Draw the legend on a `w` × `h` canvas.
 * @param {CanvasRenderingContext2D} ctx @param {number} w @param {number} h
 */
export function drawTrackLegend(ctx, w, h) {
  const t = legendText();
  const [bw, bh] = [132, 6];
  const [x, y] = [w - bw - 16, h - (t.note ? 84 : 70)]; // above the sim HUD in the corner
  const g = ctx.createLinearGradient(x, 0, x + bw, 0);
  for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, `rgb(${viridis(i / 8).join(' ')})`);
  ctx.save();
  ctx.fillStyle = g;
  ctx.fillRect(x, y, bw, bh);
  ctx.font = '10px ui-sans-serif, system-ui, sans-serif';
  ctx.fillStyle = 'rgb(203 213 225 / 85%)';
  ctx.textBaseline = 'bottom';
  ctx.textAlign = 'right';
  ctx.fillText(t.title, x + bw, y - 3);
  ctx.textBaseline = 'top';
  ctx.fillText(t.hi, x + bw, y + bh + 3);
  if (t.note) ctx.fillText(t.note, x + bw, y + bh + 16);
  ctx.textAlign = 'left';
  ctx.fillText(t.lo, x, y + bh + 3);
  ctx.restore();
}
