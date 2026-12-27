/**
 * Mixer_Channel activity meters (design §26, Req 33.33, 33.34; task 26.6):
 * an AnalyserNode tapped off a gain, its output left unconnected so it reads
 * the signal without adding a path, and the RMS reading the `<audio-mixer>`
 * meters show. The reading is a level in [0, 1] on a dB scale from
 * METER_FLOOR_DB (0) to 0 dBFS (1); the shown bar falls by at most
 * METER_FALL per render frame, so a short note stays readable.
 * @module utils/audioMeter
 */

/** Analyser frame (samples): about 21 ms at 48 kHz. */
export const METER_FFT = 1024;
/** RMS (dBFS) at the bottom of a meter. */
export const METER_FLOOR_DB = -60;
/** Largest drop of a shown meter in one render frame (about 0.4 s from full to empty). */
export const METER_FALL = 0.04;

/**
 * An AnalyserNode tapped off `node`, or null on a context without one.
 * @param {BaseAudioContext} ctx
 * @param {AudioNode} node
 * @returns {AnalyserNode | null}
 */
export function tapMeter(ctx, node) {
  if (typeof ctx.createAnalyser !== 'function') return null;
  const a = ctx.createAnalyser();
  a.fftSize = METER_FFT;
  node.connect(a);
  return a;
}

/** RMS of a sample block; 0 when empty. @param {ArrayLike<number>} buf */
export function rmsOf(buf) {
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
  return buf.length ? Math.sqrt(s / buf.length) : 0;
}

/** A meter level in [0, 1] for an RMS: 0 at METER_FLOOR_DB and below, 1 at 0 dBFS. @param {number} rms */
export function meterLevel(rms) {
  if (!(rms > 0)) return 0;
  const db = 20 * Math.log10(rms);
  return Math.min(1, Math.max(0, 1 - db / METER_FLOOR_DB));
}

/** The next shown level: up at once, down by at most METER_FALL. @param {number} shown @param {number} level */
export const meterStep = (shown, level) => Math.max(level, (shown || 0) - METER_FALL, 0);

/**
 * Read every meter once: name → level in [0, 1] (0 for a missing analyser).
 * @param {Record<string, AnalyserNode | null> | null | undefined} meters
 * @param {Float32Array} [buf]  scratch, METER_FFT long
 * @returns {Record<string, number>}
 */
export function readMeters(meters, buf = new Float32Array(METER_FFT)) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const [name, a] of Object.entries(meters ?? {})) {
    if (!a) {
      out[name] = 0;
      continue;
    }
    a.getFloatTimeDomainData(buf);
    out[name] = meterLevel(rmsOf(buf));
  }
  return out;
}
