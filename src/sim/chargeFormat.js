/**
 * Inspector text for charges and dipoles (Req 9.3, 9.4). Pure, so node and
 * browser tests share it.
 * @module sim/chargeFormat
 */

const MINUS = '−';

/** Signed number with a real minus sign; −0 and values that round to 0 print unsigned. */
function signed(v, digits) {
  const s = Math.abs(v).toFixed(digits);
  if (Number(s) === 0) return s;
  return `${v < 0 ? MINUS : '+'}${s}`;
}

/** Partial charge in e, 3 decimals: "+0.330 e", "−0.660 e"; "—" when unknown. @param {number} q */
export const formatPartial = (q) => (Number.isFinite(q) ? `${signed(q, 3)} e` : '—');

/**
 * Formal_Charge as a signed integer ("+1", "0", "−2"); "pending" when the
 * snapshot carries NaN (atom edited, not yet recomputed), "—" when absent.
 * @param {number|undefined} f
 */
export function formatFormal(f) {
  if (f === undefined || f === null) return '—';
  if (Number.isNaN(f)) return 'pending';
  return signed(Math.round(f), 0);
}

/** Net molecule charge in e, 2 decimals. @param {number} q */
export const formatNet = (q) => (Number.isFinite(q) ? `${signed(q, 2)} e` : '—');

/** Dipole magnitude in debye, 2 decimals: "1.94 D". @param {number} d */
export const formatDipole = (d) => (Number.isFinite(d) ? `${d.toFixed(2)} D` : '—');
