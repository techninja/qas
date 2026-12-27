/**
 * The Temperature_Coupling curve and the Snapshot temperature (design §12,
 * Req 23.16, 33.4), re-exported by `audioAmbience.js`. The curve
 * `level(T) = clamp(a·ln(1 + T/T0), 0, cap)` scales the master; the same
 * curve capped at 1 is the Element_Chord pad's heat (its brightness and
 * movement).
 *
 * The constants: T0 = 50 K, a = 1/ln(1 + 3000 K/T0) ≈ 0.243 and cap = 1, so
 * the level is 0 at 0 K, ≈ 0.47 (−6.5 dB) at 300 K (liquid water), ≈ 0.74
 * (−2.6 dB) at 1000 K, and the full fader from 3000 K (a knallgas ignition)
 * up: a hot scene is fuller, never louder than the fader.
 * @module utils/audioAmbienceCurve
 */
import { OBS } from '#sim/wasmBridgeViews.js';

/** The curve's temperature scale T0 (K), and the temperature (K) where it reaches the cap. */
export const TEMP_T0 = 50;
export const TEMP_TOP = 3000;
/**
 * A Temperature_Coupling curve `clamp(a·ln(1 + T/t0), 0, cap)`.
 * @typedef {{ a: number, t0: number, cap: number }} CouplingCurve
 */
/** @type {Readonly<CouplingCurve>} */
export const COUPLING = Object.freeze({
  a: 1 / Math.log1p(TEMP_TOP / TEMP_T0),
  t0: TEMP_T0,
  cap: 1,
});
/** The pad's curve: the coupling's, capped at 1 whatever the coupling cap. */
const HEAT = Object.freeze({ ...COUPLING, cap: 1 });
/** Time constant (s) of the temperature smoothing: it hides the frame-to-frame jitter of T. */
export const TEMP_SMOOTH = 0.3;

/**
 * The Temperature_Coupling level at `T` K: 0 at 0 K and for a negative or
 * NaN T, non-decreasing in T, and never above `curve.cap`.
 * @param {number} T
 * @param {CouplingCurve} [curve]
 */
export function couplingLevel(T, { a, t0, cap } = COUPLING) {
  if (!(T > 0)) return 0;
  return Math.min(cap, Math.max(0, a * Math.log1p(T / t0)));
}

/** The pad heat in [0, 1] at `T` K (1 from TEMP_TOP up). @param {number} T */
export const heat = (T) => couplingLevel(T, HEAT);

/**
 * A Snapshot's kinetic temperature (K, at least 0), or NaN when it has none:
 * no Observables, a frame-0 Snapshot (Observables all zero, not a 0 K
 * reading), or a non-finite T.
 * @param {import('#sim/simProtocolDecode.js').Snapshot} [snap]
 */
export function snapTemperature(snap) {
  const obs = snap?.obs;
  if (!obs || !(obs[OBS.FRAME] > 0)) return NaN;
  const T = obs[OBS.T];
  return Number.isFinite(T) ? Math.max(0, T) : NaN;
}

/**
 * One smoothing step from `prev` toward the reading `T` over `dt` s: the
 * first reading is taken as it is; a NaN reading or a missing `dt` keeps `prev`.
 * @param {number} prev
 * @param {number} T
 * @param {number} [dt]
 * @param {number} [tau]
 */
export function smoothTemp(prev, T, dt, tau = TEMP_SMOOTH) {
  if (!Number.isFinite(T)) return prev;
  if (!Number.isFinite(prev)) return T;
  return dt > 0 ? prev - (T - prev) * Math.expm1(-dt / tau) : prev;
}
