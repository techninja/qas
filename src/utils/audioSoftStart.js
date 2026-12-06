/**
 * Soft_Start (design §26, Req 33.24, 33.25): every enable fades the
 * Master_Bus output in from silence over SOFT_START_S along a power curve
 * (level = u² at progress u), a one-shot ramp on its own gain stage after the
 * ceiling (`audioBus.js` `fade`), apart from the master's GAIN_SMOOTH glide.
 * The master keeps its fader × Temperature_Coupling target, so a level
 * change during the fade glides as usual and the fade multiplies it; the
 * fade never exceeds 1, so the ceiling still bounds the peak. A disable
 * cancels the fade and glides to 0; the next enable fades in from wherever
 * the level then is, along the rest of the curve, so a quick off/on neither
 * clicks nor jumps to full volume. The Snapshot reader holds its reaction
 * cue for the same window after a fresh start (`audioSnapshot.js`).
 * @module utils/audioSoftStart
 */

/** The Soft_Start interval (s): the output fades in from silence over it on every enable. */
export const SOFT_START_S = 1.5;
/** Linear segments that schedule the fade curve (within 0.2 % of the curve). */
export const SOFT_START_STEPS = 12;

/**
 * The fade curve: the level at progress u, u² on [0, 1] (−12 dB halfway, so
 * the start is gentler than a linear ramp's).
 * @param {number} u
 */
export const fadeCurve = (u) => (u > 0 ? (u < 1 ? u * u : 1) : 0);

/**
 * The Soft_Start fade on `param`, a gain that starts at 0. Its level is kept
 * as a function of the audio clock (the scheduled points, or the disable
 * glide), so a new ramp starts exactly where the last one left off.
 * @param {AudioParam} param
 * @param {{ duration?: number, fall?: number }} [opts]  the fade-in (s; 0 is
 *   an instant start) and the disable glide's time constant (s)
 */
export function createSoftStart(param, { duration = SOFT_START_S, fall = 0.015 } = {}) {
  const span = Number.isFinite(duration) ? Math.max(0, duration) : SOFT_START_S;
  /** The scheduled ramp as [time, level] points, or null while gliding down. */
  let points = /** @type {number[][] | null} */ (null);
  let [t0, v0] = [0, 0]; // the glide's start time and level

  /** The fade level at `now`. @param {number} now */
  function level(now) {
    if (!points) return v0 * Math.exp(-Math.max(0, now - t0) / fall);
    let [t, v] = points[0];
    for (const [t1, v1] of points.slice(1)) {
      if (now < t1) return v + ((v1 - v) * (now - t)) / (t1 - t);
      [t, v] = [t1, v1];
    }
    return v;
  }

  return {
    /** The fade-in (s). */
    duration: span,
    level,
    /** Fade in to 1 from the current level, along the rest of the curve. @param {number} now */
    up(now) {
      const from = level(now);
      const u0 = Math.sqrt(from);
      const rest = span * (1 - u0);
      points = [[now, rest > 0 ? from : 1]];
      for (let k = 1; rest > 0 && k <= SOFT_START_STEPS; k++) {
        const s = k / SOFT_START_STEPS; // the last point is exactly [now + rest, 1]
        points.push([now + rest * s, fadeCurve(1 - (1 - u0) * (1 - s))]);
      }
      param.cancelScheduledValues(now);
      param.setValueAtTime(points[0][1], now);
      for (const [t, v] of points.slice(1)) param.linearRampToValueAtTime(v, t);
    },
    /** Cancel the fade and glide to 0 from the current level. @param {number} now */
    down(now) {
      [t0, v0, points] = [now, level(now), null];
      param.cancelScheduledValues(now);
      param.setValueAtTime(v0, now);
      param.setTargetAtTime(0, now, fall);
    },
  };
}
