/**
 * The Master_Bus output and limiter stages (design §12, §26, Req 23.13; split
 * from `audioBus.js`, which re-exports them): the fixed output gain ahead of
 * the limiter, the DynamicsCompressorNode settings that make it a limiter,
 * the makeup-gain trim after it, and the ceiling WaveShaper's curve.
 *
 * The output gain (task 26.6 retune): one fixed gain on the master path,
 * after the master fader and before the limiter, so a busy scene plays at a
 * normal level. It scales every source alike, so the mix balance does not
 * move, and the limiter and the ceiling still bound the sum.
 *
 * The trim (task 26.6): a DynamicsCompressorNode adds an automatic makeup
 * gain (the Web Audio spec's "makeup gain": the 0.6 power of the inverse of
 * the compression curve at a 0 dBFS input), so every signal under the
 * threshold came out louder than its faders. The trim is a fixed gain stage
 * that cancels it, so a signal under the threshold passes the limiter at
 * unity and a fader means what it says.
 * @module utils/audioLimiter
 */

/** The output ceiling: −1 dBFS. */
export const CEILING_DB = -1;
export const CEILING = 10 ** (CEILING_DB / 20);
/** Fraction of the ceiling below which the ceiling curve is the identity. */
export const CEILING_KNEE = 0.75;
/**
 * The fixed output gain (dB) on the master path, before the limiter: a busy
 * knallgas scene at the default mix plays at about −20 dBFS RMS, and the
 * pad alone in water at about −32 dBFS RMS.
 */
export const OUTPUT_DB = 20;
export const OUTPUT_GAIN = 10 ** (OUTPUT_DB / 20);
/**
 * The compressor settings that make it a limiter: a threshold (dB) just
 * under the ceiling's knee (−3.5 dBFS), so the bloops' peaks pass and only
 * the rare spikes over it are held, a hard knee, the maximum ratio the node
 * allows (20:1), a fast attack, and a medium release (s).
 */
export const LIMITER = Object.freeze({
  threshold: -4,
  knee: 0,
  ratio: 20,
  attack: 0.002,
  release: 0.15,
});

/**
 * The compressor's automatic makeup gain (dB) for hard-knee settings: the
 * curve maps 0 dBFS to threshold·(1 − 1/ratio) dB, and the node raises its
 * output by 0.6 of the inverse. 2.28 dB for LIMITER.
 * @param {{ threshold: number, ratio: number }} [s]
 */
export const makeupDb = ({ threshold, ratio } = LIMITER) =>
  0.6 * Math.max(0, -threshold) * (1 - 1 / Math.max(1, ratio));

/**
 * The makeup trim's gain: the makeup gain's inverse, 10^(−makeupDb/20),
 * 0.769 (−2.28 dB) for LIMITER. Verified by an OfflineAudioContext render
 * (`audio-mixer-render.test.js`): a −40 dBFS tone through the bus at unity
 * comes out OUTPUT_DB louder, and through a bare limiter makeupDb louder.
 * @param {{ threshold: number, ratio: number }} [s]
 */
export const makeupTrim = (s = LIMITER) => 10 ** (-makeupDb(s) / 20);

/**
 * The ceiling stage's WaveShaper curve: the identity up to CEILING_KNEE of the
 * ceiling, then a tanh saturation toward it, so |curve| < ceiling everywhere.
 * Odd and non-decreasing.
 * @param {number} [n] - Curve points (odd, so 0 maps to 0 exactly).
 * @param {number} [ceiling]
 * @param {number} [knee]
 */
export function ceilingCurve(n = 2049, ceiling = CEILING, knee = CEILING_KNEE) {
  const k = knee * ceiling;
  const span = ceiling - k;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (2 * i - (n - 1)) / (n - 1); // exact integer numerator: x(n−1−i) = −x(i)
    const m = Math.abs(x);
    const y = m <= k ? m : k + span * Math.tanh((m - k) / span);
    curve[i] = Math.sign(x) * Math.min(y, ceiling);
  }
  return curve;
}
