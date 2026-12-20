/**
 * Wavelength projection of the Radiation_Analysis histogram accumulator
 * (subatomic-expansion task 5.10; Req 14.5, 48.1, 48.3, 48.4). Emitted
 * photons use the same `Histogram` that Energy mode uses. Absorbed
 * PR_ABSORBED rays are ingested as a second histogram-shaped ring.
 * @module sim/radiationSpectrum
 */
import { N_BINS, binHigh, binLow } from '#sim/radiationHistogram.js';
import { HC_EV_NM } from '#sim/particlePalette.js';

export const PHOTON_KIND = 0;
export const VISIBLE_NM = Object.freeze([380, 750]);

/** Photon count in a histogram, including energies outside its plotted bins. */
export const photonCount = (h) => h.totals[PHOTON_KIND];
/** Wavelength (nm) at the geometric centre of energy bin `b`. */
export const binWavelengthNm = (b) =>
  HC_EV_NM / (1000 * Math.sqrt(binLow(b) * binHigh(b)));

/** Non-empty photon bins as wavelength/count points, increasing in wavelength. */
export function wavelengthSeries(h) {
  const out = [];
  const base = PHOTON_KIND * N_BINS;
  for (let b = 0; b < N_BINS; b++) {
    const count = h.counts[base + b];
    if (count > 0) out.push({ nm: binWavelengthNm(b), count, bin: b });
  }
  return out.reverse();
}

/** Whole log-nm decades holding both series and the visible strip, at least three decades. */
export function wavelengthRange(emitted, absorbed) {
  const nm = [...emitted, ...absorbed]
    .map((p) => p.nm)
    .filter((x) => x > 0 && Number.isFinite(x));
  nm.push(...VISIBLE_NM);
  let lo = Math.floor(Math.log10(Math.min(...nm)));
  let hi = Math.ceil(Math.log10(Math.max(...nm)));
  while (hi - lo < 3) [lo, hi] = [lo - 1, hi + (hi - lo < 2 ? 1 : 0)];
  return [lo, hi];
}

/** Sum of a wavelength series. */
export const seriesTotal = (series) => series.reduce((n, p) => n + p.count, 0);
