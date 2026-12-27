/**
 * Pure display helpers for the Energy_Readout (canvas-first-ui Req 10.2):
 * the plain-language label and the kJ/mol formatting of External_Work.
 * Free of DOM and hybrids imports so Node can test it.
 * @module sim/energyFormat
 */

/** Placeholder for a value that is missing or not finite (before the first Snapshot). */
export const DASH = '—';
/** Unit of External_Work as the kernel reports it. */
export const ENERGY_UNIT = 'kJ/mol';
/** Plain-language label of the Energy_Readout. */
export const ENERGY_LABEL = "Energy you've added";
/** One-sentence explanation shown with the readout in the tall panel. */
export const ENERGY_HINT =
  'Work your grabs and launches have done on the atoms since the scene loaded.';

/**
 * External_Work in kJ/mol with a precision that suits its size: two decimals
 * below 10, one below 1000, whole numbers with thousands separators below a
 * million, exponent notation above. Values that round to zero show as
 * `0.00` (never `-0.00`); null, undefined, NaN, and ±Infinity show the dash.
 * @param {number | null | undefined} v
 * @returns {string}
 */
export function formatKjPerMol(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return DASH;
  const a = Math.abs(v);
  if (a < 0.005) return '0.00';
  if (a < 10) return v.toFixed(2);
  if (a < 1000) return v.toFixed(1);
  if (a < 1e6) return Math.round(v).toLocaleString('en-US');
  return v.toExponential(2);
}

/**
 * Header-chip kJ/mol value (Bond ΣE, Last ΔH): one decimal, so summed bond
 * energies never show floating-point noise (`-2513.3599999999997`). Values
 * that round to zero show `0.0` (never `-0.0`); `signed` puts `+` on positive
 * values (an endothermic ΔH). Non-finite values show the dash.
 * @param {number | null | undefined} v
 * @param {boolean} [signed]
 * @returns {string}
 */
export function formatChipKj(v, signed = false) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return DASH;
  const r = Math.round(v * 10) / 10 || 0;
  const s = r.toFixed(1);
  return signed && r > 0 ? `+${s}` : s;
}
