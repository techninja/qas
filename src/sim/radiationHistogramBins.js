/** Log-energy bin definitions shared by radiation histograms and spectra. */
/** Bins per decade, the range (keV), and bins per kind. */
export const BINS_PER_DECADE = 100;
export const [E_MIN_KEV, E_MAX_KEV] = [1e-6, 1e5];
export const N_BINS = 1100;

/** The lower edge of bin `k`, keV. */
export const binLow = (k) => E_MIN_KEV * 10 ** (k / BINS_PER_DECADE);
/** The upper edge of bin `k` (exclusive), keV. */
export const binHigh = (k) => (k + 1 >= N_BINS ? E_MAX_KEV : binLow(k + 1));

/** The energy bin, −1 below range and N_BINS at or above the upper edge. */
export function binOf(keV) {
  if (!(keV >= E_MIN_KEV)) return -1;
  if (keV >= E_MAX_KEV) return N_BINS;
  let k = Math.min(
    N_BINS - 1,
    Math.max(0, Math.floor(BINS_PER_DECADE * (Math.log10(keV) + 6))),
  );
  if (keV < binLow(k)) k--;
  else if (keV >= binHigh(k)) k++;
  return k;
}
