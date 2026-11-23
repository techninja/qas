/**
 * Launch speed / energy units for the slingshot (split from sandboxEventsField.js).
 * @module pages/sandbox/sandboxFieldUnits
 */

/** ½mv² in eV. mass in u, speed in pm/fs. 1 u·(pm/fs)² = 1 kJ/mol = 0.010364 eV */
export function _speedToEv(speedPmFs, massU) {
  return 0.5 * massU * speedPmFs * speedPmFs * 0.010364;
}

/** Format speed in pm/fs with fraction-of-c annotation. */
export function _formatSpeed(v) {
  const c = 299.792; // pm/fs
  const frac = v / c;
  if (frac >= 100) return `${frac.toFixed(0)}c`;
  if (frac >= 1) return `${frac.toFixed(frac >= 10 ? 0 : 1)}c`;
  if (frac >= 0.01) return `${(frac * 100).toFixed(frac >= 0.1 ? 1 : 2)}%c`;
  if (v >= 1) return `${v.toFixed(2)} pm/fs`;
  return `${(v * 1000).toFixed(1)} fm/fs`;
}

/** Format eV value with appropriate unit prefix. */
export function _formatEv(ev) {
  if (ev < 0.001) return `${(ev * 1e6).toFixed(0)} μeV`;
  if (ev < 1) return `${(ev * 1000).toFixed(1)} meV`;
  if (ev < 1000) return `${ev < 10 ? ev.toFixed(2) : ev.toFixed(0)} eV`;
  if (ev < 1e6) return `${(ev / 1000).toFixed(ev < 1e4 ? 2 : 0)} keV`;
  return `${(ev / 1e6).toFixed(2)} MeV`;
}
