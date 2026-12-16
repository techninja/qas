/**
 * The `ui.audio` record (design data model, §26, §35, Req 23.19, 33.38, 33.39, 42):
 * the Audio_Mixer's master level and one level per Mixer_Channel
 * (`audioChannels.js`), each in [0, its fader top], the Consonance_Scale and
 * its key, the Temperature_Coupling on/off, the Calm_Preset flag, and the
 * Audio_Arm `arm` (Req 42.2, 42.5): set by an enable, cleared by a disable,
 * so a later load waits for the first gesture to start audio (default off, so
 * a first visit and an older record stay off, Req 42.1). The live master
 * enable, the master mute and the channel mutes are deliberately not part of
 * it: audio is silent and unmuted on every load (Req 17.4, 33.23, 42.6; a
 * stored `enabled`, `mute` or `mutes` key is dropped). A stored
 * four-fader record (`ambience`, `events`, `collisions`) migrates to the
 * channel levels (`migrateLevels`, Req 33.39); a channel an older record
 * lacks, such as `tool` (Req 42.12), `geiger` (subatomic Req 19.1) or
 * `radiation` (subatomic Req 36.1, 37.5), takes its default. Reads and writes never throw
 * (`uiPersist.js`).
 * @module utils/audioPrefs
 */
import { uiGet, uiSet } from '#utils/uiPersist.js';
import { DEFAULT_KEY, DEFAULT_SCALE, isKey, isScale } from '#utils/audioScale.js';
import { CHANNEL_NAMES, MIX_DEFAULTS, clampLevel, migrateLevels } from '#utils/audioChannels.js';

export { clampLevel } from '#utils/audioChannels.js';

/** Record name inside the `ui.` namespace. */
export const AUDIO_RECORD = 'audio';
/** The level faders: the master, then each Mixer_Channel in mixer order. */
export const LEVEL_NAMES = Object.freeze(['master', ...CHANNEL_NAMES]);

/**
 * @typedef {{ master: number, pad: number, formed: number, broken: number, clicks: number,
 *   strum: number, cue: number, noise: number, geiger: number, radiation: number, tool: number,
 *   scale: string, key: string, tempCoupling: boolean, preset: boolean, arm: boolean }} AudioPrefs
 */

/** @type {Readonly<AudioPrefs>} */
export const AUDIO_DEFAULTS = Object.freeze({
  .../** @type {Record<typeof LEVEL_NAMES[number], number>} */ (MIX_DEFAULTS),
  scale: DEFAULT_SCALE,
  key: DEFAULT_KEY,
  tempCoupling: true,
  preset: false,
  arm: false,
});

/**
 * Fit any value to the record: a four-fader record migrated first, then the
 * default keys only (so no `enabled` key survives), each level clamped to
 * [0, its fader top], wrong kinds back to the default (an `arm` that is not
 * a boolean is off), and an unknown Consonance_Scale or key
 * (`audioScale.js`) back to its default.
 * @param {unknown} rec
 * @returns {AudioPrefs}
 */
export function sanitizeAudioPrefs(rec) {
  const obj = rec && typeof rec === 'object' ? /** @type {Record<string, unknown>} */ (rec) : {};
  const src = migrateLevels(obj);
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const [k, d] of Object.entries(AUDIO_DEFAULTS)) {
    const v = src[k];
    if (typeof d === 'number') out[k] = Number.isFinite(v) ? clampLevel(k, +v) : d;
    else out[k] = typeof v === typeof d && v !== '' ? v : d;
  }
  if (!isScale(out.scale)) out.scale = DEFAULT_SCALE;
  if (!isKey(out.key)) out.key = DEFAULT_KEY;
  return /** @type {AudioPrefs} */ (out);
}

/**
 * The stored mixer state, or the defaults. The record is read raw (no
 * fallback shape, which would drop the four-fader keys before they migrate)
 * and then sanitised.
 * @param {import('#utils/uiPersist.js').UiStorage | null} [storage]
 */
export const loadAudioPrefs = (storage) =>
  sanitizeAudioPrefs(uiGet(AUDIO_RECORD, /** @type {unknown} */ (undefined), storage));

/**
 * Store the mixer state (sanitised, without any enable flag or mute).
 * @param {unknown} prefs
 * @param {import('#utils/uiPersist.js').UiStorage | null} [storage]
 */
export const saveAudioPrefs = (prefs, storage) =>
  uiSet(AUDIO_RECORD, sanitizeAudioPrefs(prefs), storage);
