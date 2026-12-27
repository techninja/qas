/**
 * The Audio_Mixer's state transitions (design §12, §26, Req 23.19, 33.36,
 * 33.37; split from `audioMixer.js`, which re-exports them): the Calm_Preset
 * caps and curve, the next stored state after a change, and the Reset mix
 * levels. Pure.
 *
 * - The Calm_Preset caps the master and every Mixer_Channel at CALM_LEVELS,
 *   never raising one, and switches the Temperature_Coupling to CALM_CURVE.
 *   Turning it off restores the levels from before (when the session has
 *   them) and the standard curve.
 * - Reset mix puts the master and every channel back to its default level,
 *   capped while Calm is on; the choices (scale, key, coupling, Calm) stay.
 * @module utils/audioMixerState
 */
import { COUPLING } from '#utils/audioAmbience.js';
import { CALM_CAPS, MIX_DEFAULTS } from '#utils/audioChannels.js';
import { LEVEL_NAMES, sanitizeAudioPrefs } from '#utils/audioPrefs.js';

/** @typedef {import('#utils/audioPrefs.js').AudioPrefs} AudioPrefs */
/** @typedef {import('#utils/audioAmbience.js').CouplingCurve} CouplingCurve */

/** The Calm_Preset's level caps: master 0.7, each channel CALM_SCALE (0.6) of its default. */
export const CALM_LEVELS = CALM_CAPS;
/**
 * The Calm_Preset's Temperature_Coupling curve: three quarters of the
 * standard slope (a ≈ 0.182) and a cap of 0.6. The coupled master is ≈ 0.36
 * of its fader at 300 K (standard 0.47), ≈ 0.56 at 1000 K (0.74), and at most
 * 0.6 (−4.4 dB) from ≈ 1290 K up, where the standard curve rises to 1 at 3000 K.
 * @type {Readonly<CouplingCurve>}
 */
export const CALM_CURVE = Object.freeze({ a: 0.75 * COUPLING.a, t0: COUPLING.t0, cap: 0.6 });

/** The coupling curve of a mixer state. @param {{ preset?: boolean }} [prefs] */
export const couplingCurve = (prefs) => (prefs?.preset ? CALM_CURVE : COUPLING);

/** The master and channel levels of a state. @param {Record<string, any>} p */
export const levelsOf = (p) => Object.fromEntries(LEVEL_NAMES.map((k) => [k, p[k]]));

/** Every level of `p` capped at its Calm cap, never raised (in place). @param {Record<string, any>} p */
export function capCalm(p) {
  for (const k of LEVEL_NAMES) p[k] = Math.min(p[k], CALM_LEVELS[k]);
  return p;
}

/**
 * The stored state after a change of any `ui.audio` fields, sanitised as the
 * stored record is (an unknown value takes its default). Turning the
 * Calm_Preset on caps every level at CALM_LEVELS; turning it off restores
 * `restore`, the levels from before, when there are any.
 * @param {AudioPrefs} prefs
 * @param {Partial<AudioPrefs>} patch
 * @param {Record<string, number> | null} [restore]
 * @returns {AudioPrefs}
 */
export function mixerNext(prefs, patch, restore = null) {
  const next = sanitizeAudioPrefs({ ...prefs, ...patch });
  if (next.preset && !prefs.preset) capCalm(next);
  if (!next.preset && prefs.preset && restore) Object.assign(next, levelsOf(restore));
  return next;
}

/**
 * The Reset mix state (Req 33.37): every level at its default, capped while
 * Calm is on, and `restore`, the levels Calm off brings back (the defaults
 * under Calm, else null).
 * @param {AudioPrefs} prefs
 * @returns {{ next: AudioPrefs, restore: Record<string, number> | null }}
 */
export function resetMix(prefs) {
  const defaults = levelsOf(MIX_DEFAULTS);
  const next = sanitizeAudioPrefs({ ...prefs, ...defaults });
  return next.preset ? { next: capCalm(next), restore: defaults } : { next, restore: null };
}
