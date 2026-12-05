/**
 * Master_Bus (design §12, Req 23.5, 23.13, 23.14): the submix gains
 * (ambience, events, collisions) into a master gain, a DynamicsCompressorNode
 * set as a limiter, and a final ceiling stage, then the destination.
 *
 *   submixes ─▶ master gain ─▶ limiter (DynamicsCompressor) ─▶ ceiling ─▶ destination
 *
 * The limiter (maximum ratio, hard knee, fast attack) holds the loudness down;
 * the ceiling is a WaveShaper whose curve never leaves ±CEILING (inputs past
 * ±1 take the curve's end values), so the peak output stays under the ceiling
 * for every input, including the limiter's attack overshoot. A GainNode can
 * only scale, so it cannot give that guarantee.
 * @module utils/audioBus
 */

/** The output ceiling: −1 dBFS. */
export const CEILING_DB = -1;
export const CEILING = 10 ** (CEILING_DB / 20);
/** Fraction of the ceiling below which the ceiling curve is the identity. */
export const CEILING_KNEE = 0.75;
/**
 * The compressor settings that make it a limiter: a low threshold (dB), a
 * hard knee, the maximum ratio the node allows (20:1), a fast attack, and a
 * medium release (s).
 */
export const LIMITER = Object.freeze({
  threshold: -12,
  knee: 0,
  ratio: 20,
  attack: 0.002,
  release: 0.15,
});
/** The submixes, in graph order. */
export const SUBMIXES = Object.freeze(['ambience', 'events', 'collisions']);
/** Time constant (s) of every bus gain change: smooth, no zipper noise. */
export const GAIN_SMOOTH = 0.015;

/**
 * Per-voice gain of an event submix with `n` sounding voices: base/√n, so the
 * summed loudness of n voices grows as √n (−3 dB per doubling) rather than n.
 * Fewer than one voice counts as one.
 * @param {number} n
 * @param {number} [base]
 */
export const eventGain = (n, base = 1) => base / Math.sqrt(n > 1 ? n : 1);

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

/**
 * @typedef {{ master: number, ambience: number, events: number, collisions: number }} Levels
 * The four fader levels, each in [0, 1].
 */

/**
 * Target gain of every bus node. The master is the master level times the
 * Temperature_Coupling factor `coupling` (1 when uncoupled) while enabled and
 * not muted, else 0; each event submix is its level times eventGain of its
 * sounding voices.
 * @param {{ levels: Levels, enabled: boolean, muted: boolean, coupling?: number,
 *   counts?: { events?: number, collisions?: number } }} s
 * @returns {Levels}
 */
export function busGains({ levels, enabled, muted, coupling = 1, counts = {} }) {
  return {
    master: enabled && !muted ? levels.master * coupling : 0,
    ambience: levels.ambience,
    events: levels.events * eventGain(counts.events ?? 0),
    collisions: levels.collisions * eventGain(counts.collisions ?? 0),
  };
}

/**
 * Build the Master_Bus on `ctx`, every gain starting at 0 (silent).
 * @param {BaseAudioContext} ctx
 */
export function buildMasterBus(ctx) {
  const master = ctx.createGain();
  master.gain.value = 0;
  const limiter = ctx.createDynamicsCompressor();
  for (const [k, v] of Object.entries(LIMITER)) limiter[k].value = v;
  const ceiling = ctx.createWaveShaper();
  ceiling.curve = ceilingCurve();
  master.connect(limiter);
  limiter.connect(ceiling);
  ceiling.connect(ctx.destination);
  /** @type {Record<string, GainNode>} */
  const submix = {};
  for (const name of SUBMIXES) {
    const g = ctx.createGain();
    g.gain.value = 0;
    g.connect(master);
    submix[name] = g;
  }
  return {
    master,
    limiter,
    ceiling,
    submix,
    /**
     * Glide every bus gain toward its target from `now`.
     * @param {Levels} gains
     * @param {number} now
     */
    apply(gains, now) {
      master.gain.setTargetAtTime(gains.master, now, GAIN_SMOOTH);
      for (const name of SUBMIXES) submix[name].gain.setTargetAtTime(gains[name], now, GAIN_SMOOTH);
    },
  };
}
