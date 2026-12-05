/**
 * The `ui.audio` record (design data model, Req 23.19): the Audio_Mixer's four
 * level faders in [0, 1], the Consonance_Scale and its key, the
 * Temperature_Coupling on/off, and the Calm_Preset flag. The master enable is
 * deliberately not part of it: audio is off on every load (Req 17.4, 23.1).
 * Reads and writes never throw (`uiPersist.js`).
 * @module utils/audioPrefs
 */
import { uiGet, uiSet } from '#utils/uiPersist.js';
import { DEFAULT_KEY, DEFAULT_SCALE, isKey, isScale } from '#utils/audioScale.js';

/** Record name inside the `ui.` namespace. */
export const AUDIO_RECORD = 'audio';
/** The four level faders. */
export const LEVEL_NAMES = Object.freeze(['master', 'ambience', 'events', 'collisions']);

/**
 * @typedef {{ master: number, ambience: number, events: number, collisions: number,
 *   scale: string, key: string, tempCoupling: boolean, preset: boolean }} AudioPrefs
 */

/** @type {Readonly<AudioPrefs>} */
export const AUDIO_DEFAULTS = Object.freeze({
  master: 0.8,
  ambience: 0.5,
  events: 0.7,
  collisions: 0.5,
  scale: DEFAULT_SCALE,
  key: DEFAULT_KEY,
  tempCoupling: true,
  preset: false,
});

/**
 * Fit any value to the record: the default keys only (so no `enabled` key
 * survives), each level clamped to [0, 1], wrong kinds back to the default,
 * and an unknown Consonance_Scale or key (`audioScale.js`) back to its default.
 * @param {unknown} rec
 * @returns {AudioPrefs}
 */
export function sanitizeAudioPrefs(rec) {
  const src = rec && typeof rec === 'object' ? /** @type {Record<string, unknown>} */ (rec) : {};
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const [k, d] of Object.entries(AUDIO_DEFAULTS)) {
    const v = src[k];
    if (typeof d === 'number') out[k] = Number.isFinite(v) ? Math.min(1, Math.max(0, +v)) : d;
    else out[k] = typeof v === typeof d && v !== '' ? v : d;
  }
  if (!isScale(out.scale)) out.scale = DEFAULT_SCALE;
  if (!isKey(out.key)) out.key = DEFAULT_KEY;
  return /** @type {AudioPrefs} */ (out);
}

/**
 * The stored mixer state, or the defaults.
 * @param {import('#utils/uiPersist.js').UiStorage | null} [storage]
 */
export const loadAudioPrefs = (storage) =>
  sanitizeAudioPrefs(uiGet(AUDIO_RECORD, AUDIO_DEFAULTS, storage));

/**
 * Store the mixer state (sanitised, without any enable flag).
 * @param {unknown} prefs
 * @param {import('#utils/uiPersist.js').UiStorage | null} [storage]
 */
export const saveAudioPrefs = (prefs, storage) =>
  uiSet(AUDIO_RECORD, sanitizeAudioPrefs(prefs), storage);
