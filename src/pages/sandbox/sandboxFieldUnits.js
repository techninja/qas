/**
 * Launch speed / energy units for the slingshot (split from sandboxEventsField.js),
 * the Time_Scale, the Finger_Speed_Map and the Speed_Cap clamp (canvas-first-ui
 * design "Finger_Speed_Map and Speed_Cap", Req 11.2, 11.3).
 *
 * Every helper here is pure: callers pass the Speed_Cap they read
 * (`SimState.launchMaxSpeedPmFs`); an absent or unusable cap means the
 * default SPEED_CAP_PM_FS.
 * @module pages/sandbox/sandboxFieldUnits
 */

/** Simulated fs per kernel frame: N_SUB × DT = 6 × 0.25 fs. */
export const FS_PER_FRAME = 1.5;
/** Base kernel rate in frames per wall-clock second. */
export const FRAMES_PER_S = 60;
/** Simulated fs per wall-clock second at time scale 1 (90 fs). */
export const SIM_FS_PER_S = FS_PER_FRAME * FRAMES_PER_S;
/** Time_Scale: wall time ÷ simulated time, ≈ 1.1·10¹³. */
export const TIME_SCALE = 1e15 / SIM_FS_PER_S;
/** Default Speed_Cap in pm/fs (`SimState.launchMaxSpeedPmFs`), ≈ 20 eV for ¹H. */
export const SPEED_CAP_PM_FS = 62;

/** `cap` when it is a finite number ≥ 0, else the default Speed_Cap. */
function capOf(cap) {
  return Number.isFinite(cap) && cap >= 0 ? cap : SPEED_CAP_PM_FS;
}

/**
 * Finger_Speed_Map: pointer speed in px per wall second → atom speed in pm/fs.
 * An atom keeping up with the finger covers pxPerS / pxPerPm pm per wall
 * second, during which SIM_FS_PER_S × timeScale fs of simulation pass. The
 * result is clamped to the Speed_Cap and is non-decreasing in pxPerS. A
 * non-positive or NaN speed, zoom or time scale injects nothing (0).
 * @param {number} pxPerS  Pointer speed, px per wall-clock second.
 * @param {number} pxPerPm  Drawn px per pm: the last view's `scale`
 *   (`SimState.pxPerPm` × Camera zoom, renderView.js), so a swipe maps
 *   through the same transform the atoms are drawn with.
 * @param {{timeScale?: number, cap?: number}} [opts]  `SimState.timeScale`
 *   (default 1) and the Speed_Cap in pm/fs.
 * @returns {number} pm/fs in [0, cap]
 */
export function fingerSpeedToPmFs(pxPerS, pxPerPm, { timeScale = 1, cap } = {}) {
  if (!(pxPerS > 0 && pxPerPm > 0 && timeScale > 0)) return 0;
  return Math.min(capOf(cap), pxPerS / pxPerPm / (SIM_FS_PER_S * timeScale));
}

/**
 * Slingshot launch speed in pm/fs for the pull-back fraction `frac` (0 at the
 * atom, 1 at the aim-circle edge) on the log scale v = (cap + 1)^frac − 1 used
 * by `sandboxFieldAim.js`. `frac` is clamped to [0, 1] (NaN → 0) and the speed
 * to [0, cap]; the speed is non-decreasing in `frac` and a full draw is `cap`.
 * @param {number} frac
 * @param {number} [cap]  Speed_Cap in pm/fs.
 * @returns {number}
 */
export function launchSpeed(frac, cap) {
  const c = capOf(cap);
  const f = Math.min(1, Math.max(0, frac || 0));
  if (f === 1) return c; // a full draw is exactly the cap (exp∘log rounds 1 ulp low)
  return Math.min(c, Math.max(0, Math.exp(f * Math.log(c + 1)) - 1));
}

/**
 * Speed_Cap clamp of one gesture-injected velocity in pm/fs: a vector longer
 * than `cap` is shortened to `cap` along the same direction, a shorter one is
 * returned unchanged, and a non-finite one injects nothing. The result's
 * length never exceeds `cap`.
 * @param {number} dvx
 * @param {number} dvy
 * @param {number} [cap]  Speed_Cap in pm/fs.
 * @returns {{dvx: number, dvy: number}}
 */
export function clampVelocity(dvx, dvy, cap) {
  const c = capOf(cap);
  if (!Number.isFinite(dvx) || !Number.isFinite(dvy)) return { dvx: 0, dvy: 0 };
  const len = Math.hypot(dvx, dvy);
  if (len <= c) return { dvx, dvy };
  let s = c / len;
  // Rounding can leave the length a few ulps above c: shrink s until it is
  // not (bounded; a subnormal cap that never settles injects nothing).
  for (let i = 0; i < 8 && Math.hypot(dvx * s, dvy * s) > c; i++) s *= 1 - 4 * Number.EPSILON;
  if (Math.hypot(dvx * s, dvy * s) > c) s = 0;
  return { dvx: dvx * s, dvy: dvy * s };
}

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
