/**
 * When a Composition_Cloud is an approximation beyond Slater's rules (subatomic-expansion task
 * 11.10, Req 29.4, design Component 16), pure: the cloud label then carries the
 * Illustrative_Marker (rendererCloudLabels.js). The cases:
 *
 * - an element whose neutral ground state breaks the Madelung order (`madelungException`,
 *   shellConfig.js: Cr, Cu, Nb, Mo, Ru, Rh, Pd, Ag, La, Ce, Gd, Pt, Au, Ac, Th, Pa, U, Np, Cm, Lr);
 * - a d- or f-block ion (net charge Z − e ≠ 0), whose real configuration and screening differ
 *   from the one-electron rules more than a main-group ion's;
 * - a cloud with an f subshell, which draws spherically averaged (orbitalFitLookup.js);
 * - Z ≥ 87, where relativistic contraction breaks Slater's rules.
 *
 * A bare nucleus draws no cloud, so it has no marker. Of the 16 page elements only an Fe ion
 * meets a case, and no catalog scene holds one, so every scene's labels load unchanged.
 * @module sim/splat/splatIllustrative
 */
import { dfBlock, madelungException } from '#sim/shellConfig.js';
import { valenceShell } from '#sim/splat/slaterRules.js';
import { chargeStates, shellStats } from '#sim/splat/splatCharge.js';

/** The lowest Z marked for relativistic effects alone (Fr). */
export const RELATIVISTIC_Z = 87;

/** @type {Map<string, boolean>} */
const withF = new Map();
/** Whether the valence shell of `Z` in integer state `q` has an f subshell. @param {number} Z @param {number} q */
function hasF(Z, q) {
  const key = `${Z}|${q}`;
  let f = withF.get(key);
  if (f === undefined) withF.set(key, (f = valenceShell(Z, q).some((s) => s.l === 3)));
  return f;
}

/**
 * Whether the cloud of element `Z` with net charge `net` (Z − e), drawn at partial charge `q`,
 * is illustrative beyond Slater's rules; false when it draws no electrons.
 * @param {number} Z @param {number} net @param {number} [q]  default `net`
 */
export function cloudIllustrative(Z, net, q = net) {
  if (!(Z >= 1)) return false;
  const states = chargeStates(q, Z).filter((s) => shellStats(Z, s.q).electrons > 0);
  if (!states.length) return false;
  if (Z >= RELATIVISTIC_Z || madelungException(Z) || (dfBlock(Z) && net !== 0)) return true;
  return states.some((s) => hasF(Z, s.q));
}
