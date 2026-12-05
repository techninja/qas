/**
 * Audio_Mixer model (design §12, Req 23.5, 23.12, 23.19; task 17.5): the
 * state the `<audio-mixer>` Developer_Drawer section shows and sets, and how
 * each control reaches the Audio_Engine and its Snapshot reader.
 *
 * - The master, ambience, events and collisions faders set the engine levels
 *   (`engine.setLevel`); each of the last three has its own submix gain.
 * - The master mute silences the master (`engine.setMute`). It lasts for the
 *   session, as the master enable does: a stored mute would make a later
 *   enable silent with nothing in the default view to say why.
 * - The Consonance_Scale and its key reach `quantise` through the reader
 *   (`setConsonance`); the Temperature_Coupling on/off reaches the engine
 *   (`setTempCoupling`).
 * - The Calm_Preset caps each fader at its CALM_LEVELS value (it never raises
 *   one) and switches the coupling to the gentler CALM_CURVE. Turning it off
 *   restores the standard curve and the faders from before it was turned on
 *   in this session; after a reload there are none to restore, so the faders
 *   stay where they are.
 *
 * Everything but the mute persists as the `ui.audio` record (`audioPrefs.js`).
 * Nothing here enables audio: only the Toolbar Audio toggle does, from its
 * click. So audio is off on every load, and while Reduced_Motion is active
 * nothing changes it (Req 17.4, 23.1, 23.19).
 * @module utils/audioMixer
 */
import { COUPLING } from '#utils/audioAmbience.js';
import {
  LEVEL_NAMES,
  loadAudioPrefs,
  saveAudioPrefs,
  sanitizeAudioPrefs,
} from '#utils/audioPrefs.js';

/** @typedef {import('#utils/audioPrefs.js').AudioPrefs} AudioPrefs */
/** @typedef {import('#utils/audioAmbience.js').CouplingCurve} CouplingCurve */
/** @typedef {AudioPrefs & { mute: boolean }} MixerState */
/** @typedef {Partial<MixerState>} MixerPatch */

/**
 * The Calm_Preset's fader ceilings. From the defaults (0.8, 0.5, 0.7, 0.5)
 * the master drops 1.2 dB, the ambience 1.9 dB, the events 7.4 dB and the
 * collisions 8 dB.
 */
export const CALM_LEVELS = Object.freeze({
  master: 0.7,
  ambience: 0.4,
  events: 0.3,
  collisions: 0.2,
});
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

/** The four fader levels of a state. @param {Record<string, any>} p */
export const levelsOf = (p) => Object.fromEntries(LEVEL_NAMES.map((k) => [k, p[k]]));

/**
 * The stored state after a change of any `ui.audio` fields, sanitised as the
 * stored record is (an unknown value takes its default). Turning the
 * Calm_Preset on caps every fader at CALM_LEVELS; turning it off restores
 * `restore`, the faders from before, when there are any.
 * @param {AudioPrefs} prefs
 * @param {Partial<AudioPrefs>} patch
 * @param {Record<string, number> | null} [restore]
 * @returns {AudioPrefs}
 */
export function mixerNext(prefs, patch, restore = null) {
  const next = sanitizeAudioPrefs({ ...prefs, ...patch });
  if (next.preset && !prefs.preset)
    for (const k of LEVEL_NAMES) next[k] = Math.min(next[k], CALM_LEVELS[k]);
  if (!next.preset && prefs.preset && restore) Object.assign(next, levelsOf(restore));
  return next;
}

/**
 * A mixer over `engine` and its Snapshot reader (`reader()`, null before the
 * first enable gesture): loads `ui.audio` and applies it, then applies and
 * stores every change. Never enables the engine.
 * @param {{ engine: ReturnType<typeof import('#utils/audioEngine.js').createAudioEngine>,
 *   reader?: () => ReturnType<typeof import('#utils/audioSnapshot.js').createSnapshotAudio> | null,
 *   storage?: import('#utils/uiPersist.js').UiStorage | null }} opts
 */
export function createAudioMixer({ engine, reader = () => null, storage }) {
  let prefs = loadAudioPrefs(storage);
  /** The faders from before the Calm_Preset was turned on, this session. */
  let beforeCalm = /** @type {Record<string, number> | null} */ (null);

  /** Push the whole state to the engine and, once there is one, the reader. */
  function apply() {
    for (const k of LEVEL_NAMES) engine.setLevel(k, prefs[k]);
    engine.setTempCoupling(prefs.tempCoupling);
    const r = reader();
    r?.setConsonance(prefs.scale, prefs.key);
    r?.setCurve(couplingCurve(prefs));
  }
  /** @returns {MixerState} */
  const state = () => ({ ...prefs, mute: engine.muted });
  apply();

  return {
    state,
    apply,
    /**
     * Change any fields (`mute` for the session, the rest stored).
     * @param {MixerPatch} patch
     */
    set(patch) {
      const { mute, ...rest } = patch;
      if (mute !== undefined) engine.setMute(Boolean(mute));
      if (Object.keys(rest).length) {
        if (rest.preset && !prefs.preset)
          beforeCalm = levelsOf(sanitizeAudioPrefs({ ...prefs, ...rest }));
        prefs = mixerNext(prefs, rest, beforeCalm);
        if (!prefs.preset) beforeCalm = null;
        saveAudioPrefs(prefs, storage);
        apply();
      }
      return state();
    },
  };
}
