/**
 * Pure helpers for the thermo-readout molecule: copy an Observables view
 * into a plain snapshot and format its values for display (Req 14.6).
 * Kept free of DOM and hybrids imports so Node can load it.
 * @module components/molecules/thermo-readout/thermoFormat
 */
import { OBS } from '#sim/wasmBridgeViews.js';

/** Placeholder for a value that is missing or not finite (e.g. P when depth = 0). */
export const DASH = '—';

/**
 * @typedef {object} ThermoSnapshot
 * @property {number} frame
 * @property {number} T         Temperature (K)
 * @property {number} P         Pressure (bar); NaN when the domain has no depth
 * @property {number} etot      Total energy (kJ/mol)
 * @property {number} overflow  Count of overflowed neighbour-list cells
 */

/**
 * Copy the fields the readout shows out of an Observables view. The view is
 * a window into wasm memory that the next frame overwrites, so it is copied.
 * @param {ArrayLike<number> | null | undefined} obs
 * @returns {ThermoSnapshot | null}  null before the kernel is ready
 */
export function snapshotObs(obs) {
  if (!obs || obs.length <= OBS.OVERFLOW) return null;
  return Object.freeze({
    frame: obs[OBS.FRAME],
    T: obs[OBS.T],
    P: obs[OBS.P],
    etot: obs[OBS.ETOT],
    overflow: obs[OBS.OVERFLOW],
  });
}

/**
 * Format a number with fixed decimals, or the dash when it is not finite.
 * @param {number | undefined} v
 * @param {number} digits
 * @returns {string}
 */
export function fmtFixed(v, digits) {
  return typeof v === 'number' && Number.isFinite(v) ? v.toFixed(digits) : DASH;
}

/**
 * Pressure in bar: one decimal below 1e4 bar, exponent notation above.
 * @param {number | undefined} p
 * @returns {string}
 */
export function fmtPressure(p) {
  if (typeof p !== 'number' || !Number.isFinite(p)) return DASH;
  return Math.abs(p) >= 1e4 ? p.toExponential(2) : p.toFixed(1);
}

/**
 * Display strings for a snapshot (dashes for every field before Wasm is ready).
 * @param {ThermoSnapshot | null} s
 * @returns {{ T: string, P: string, etot: string, overflow: number }}
 */
export function formatSnapshot(s) {
  return {
    T: fmtFixed(s?.T, 1),
    P: fmtPressure(s?.P),
    etot: fmtFixed(s?.etot, 1),
    overflow: s && s.overflow > 0 ? s.overflow : 0,
  };
}
