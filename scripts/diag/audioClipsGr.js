/**
 * The limiter's gain reduction in an audio feedback clip (`audioClips.js`,
 * canvas-first-ui task 26.6 retune), read from the audio: the recorder's
 * pre-limiter `sum` track (`audioClipsTaps.js`) against the output, window
 * by window. The compressor's `reduction` attribute cannot be used: its
 * meter starts near −16 dB on a fresh node and falls back over about two
 * seconds whatever the input. Pure; runs in the clip page (served at
 * `/__diag/`) and in node.
 *
 * Under the threshold the trim cancels the makeup gain, so a window's
 * output peak equals its sum peak (0 dB) and the gain reduction of a window
 * is sum peak / output peak in dB: the limiter and the ceiling together.
 * The output lags the sum by the compressor's pre-delay (PRE_DELAY_S), and
 * the first SKIP_S are left out (a fresh compressor releases its initial
 * gain reduction over its first 0.15 s).
 * @module scripts/diag/audioClipsGr
 */

/** The DynamicsCompressorNode's look-ahead (s): 288 samples at 48 kHz in Chromium. */
export const PRE_DELAY_S = 0.006;
/** The window (s) and the sum level (dBFS) under which a window is not counted. */
export const GR_WIN_S = 0.01;
export const GR_FLOOR_DB = -40;
/** The start (s) left out. */
export const SKIP_S = 0.25;

/** The peak of `chans` over [a, b). @param {Float32Array[]} chans @param {number} a @param {number} b */
function peak(chans, a, b) {
  let p = 0;
  for (const ch of chans)
    for (let i = Math.max(0, a); i < Math.min(b, ch.length); i++) p = Math.max(p, Math.abs(ch[i]));
  return p;
}

/**
 * The gain reduction of `out` against `sum` (each a list of channels at
 * `rate`): the largest over the windows (dB), the windows over 0.5 dB and
 * over 3 dB as seconds, and the sounding seconds counted.
 * @param {Float32Array[]} out
 * @param {Float32Array[]} sum
 * @param {number} rate
 */
export function limiterReduction(out, sum, rate) {
  const win = Math.max(1, Math.round(GR_WIN_S * rate));
  const lag = Math.round(PRE_DELAY_S * rate);
  const floor = 10 ** (GR_FLOOR_DB / 20);
  const len = sum[0]?.length ?? 0;
  let [maxDb, over, hard, sounding] = [0, 0, 0, 0];
  for (let a = Math.round(SKIP_S * rate); a + win + lag <= len; a += win) {
    const s = peak(sum, a, a + win);
    if (s < floor) continue;
    sounding++;
    const gr = 20 * Math.log10(s / Math.max(peak(out, a + lag, a + lag + win), 1e-12));
    maxDb = Math.max(maxDb, gr);
    if (gr > 0.5) over++;
    if (gr > 3) hard++;
  }
  const secs = (/** @type {number} */ n) => Math.round(((n * win) / rate) * 100) / 100;
  return {
    maxDb: Math.round(maxDb * 10) / 10,
    overS: secs(over),
    over3S: secs(hard),
    soundingS: secs(sounding),
  };
}
