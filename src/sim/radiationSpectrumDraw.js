/**
 * Spectrum mode canvas: photon intensity against log wavelength, emitted
 * and absorbed as separate patterned series, with the true visible-colour
 * strip (subatomic-expansion task 5.10; Req 14.5, 48.1, 48.3).
 * @module sim/radiationSpectrumDraw
 */
import { binHigh, binLow } from '#sim/radiationHistogram.js';
import { countScale } from '#sim/radiationHistogramAxes.js';
import { HC_EV_NM, rgbCss, spectralRgb } from '#sim/particlePalette.js';
import {
  VISIBLE_NM,
  photonCount,
  wavelengthRange,
  wavelengthSeries,
} from '#sim/radiationSpectrum.js';

export const SPECTRUM_STYLE = Object.freeze({
  emitted: '#facc15',
  absorbed: '#67e8f9',
  bg: '#0b1220',
});
const PLOT = Object.freeze({ left: 30, right: 8, top: 25, bottom: 18 });
const FONT = '10px system-ui, sans-serif';

const wavelengthText = (d) =>
  d < 0
    ? `${10 ** (d + 3)} pm`
    : d < 3
      ? `${10 ** d} nm`
      : `${10 ** (d - 3)} µm`;

/** Draw the visible-colour strip at the top of the axis. */
function drawVisible(ctx, xOf) {
  const [a, b] = VISIBLE_NM;
  const x0 = Math.round(xOf(a));
  const x1 = Math.round(xOf(b));
  for (let x = x0; x <= x1; x++) {
    const t = (x - x0) / Math.max(1, x1 - x0);
    const nm = 10 ** (Math.log10(a) + t * Math.log10(b / a));
    ctx.fillStyle = rgbCss(spectralRgb(nm));
    ctx.fillRect(x, 3, 1, 8);
  }
  ctx.fillStyle = 'rgb(203 213 225)';
  ctx.textAlign = 'center';
  ctx.fillText('visible', (x0 + x1) / 2, 20);
}

/** Draw one histogram series as narrow wavelength steps. */
function drawSeries(ctx, points, xOf, yOf, y0, color, dash) {
  [ctx.strokeStyle, ctx.lineWidth] = [color, 1.5];
  ctx.setLineDash(dash);
  ctx.beginPath();
  for (const p of points) {
    const [a, b] = [
      HC_EV_NM / (1000 * binHigh(p.bin)),
      HC_EV_NM / (1000 * binLow(p.bin)),
    ];
    const [x0, x1, y] = [xOf(a), xOf(b), yOf(p.count)];
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.lineTo(x1, y0);
  }
  ctx.stroke();
  ctx.setLineDash([]);
}

/**
 * Draw emitted histogram `em` and absorbed histogram `abs` in CSS px.
 * @returns {{ decades: number[], emitted: number, absorbed: number, max: number }}
 */
export function drawSpectrum(ctx, size, em, abs, log = false) {
  const [emitted, absorbed] = [wavelengthSeries(em), wavelengthSeries(abs)];
  const [d0, d1] = wavelengthRange(emitted, absorbed);
  const [x0, x1, y0, y1] = [
    PLOT.left,
    size.w - PLOT.right,
    PLOT.top,
    size.h - PLOT.bottom,
  ];
  const xOf = (nm) => x0 + ((Math.log10(nm) - d0) / (d1 - d0)) * (x1 - x0);
  const max = Math.max(
    0,
    ...emitted.map((p) => p.count),
    ...absorbed.map((p) => p.count),
  );
  const scale = countScale(max, log);
  const yOf = (n) => y1 - scale.y(n) * (y1 - y0);
  ctx.save();
  [ctx.font, ctx.fillStyle] = [FONT, SPECTRUM_STYLE.bg];
  ctx.fillRect(0, 0, size.w, size.h);
  drawVisible(ctx, xOf);
  [ctx.strokeStyle, ctx.fillStyle, ctx.lineWidth] = [
    'rgb(71 85 105)',
    'rgb(148 163 184)',
    1,
  ];
  ctx.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0);
  ctx.textAlign = 'right';
  for (const n of scale.ticks) ctx.fillText(String(n), x0 - 3, yOf(n) + 3.5);
  ctx.textAlign = 'center';
  for (let d = d0; d <= d1; d++) {
    const x = xOf(10 ** d);
    ctx.fillRect(Math.round(x), y1, 1, 3);
    ctx.fillText(
      wavelengthText(d),
      Math.min(Math.max(x, 18), size.w - 20),
      y1 + 14,
    );
  }
  drawSeries(ctx, emitted, xOf, yOf, y1, SPECTRUM_STYLE.emitted, []);
  drawSeries(ctx, absorbed, xOf, yOf, y1, SPECTRUM_STYLE.absorbed, [4, 3]);
  ctx.restore();
  return {
    decades: [d0, d1],
    emitted: photonCount(em),
    absorbed: photonCount(abs),
    max,
  };
}
