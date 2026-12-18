/**
 * Audio_Mixer model (design §12, §26, Req 23.5, 23.12, 23.19, 33.29–33.39):
 * the state the `<audio-mixer>` Developer_Drawer section shows and sets, and
 * how each control reaches the Audio_Engine and its Snapshot reader.
 *
 * - The master fader and one fader per Mixer_Channel (`audioChannels.js`) set
 *   the engine levels (`engine.setLevel`); the noise channel's level also
 *   builds or stops the optional noise texture (`reader.setNoise`).
 * - The master mute and each channel's mute (`engine.setMute`) last for the
 *   session, as the master enable does: a stored mute would make a later
 *   enable silent with nothing in the default view to say why.
 * - The Consonance_Scale and its key reach `quantise` through the reader
 *   (`setConsonance`); the Temperature_Coupling on/off reaches the engine.
 * - The Calm_Preset and Reset mix (`audioMixerState.js`): Calm caps every
 *   level, never raising one, and its off restores the levels from before;
 *   Reset mix restores every default level and unmutes every channel.
 * - `meters()` reads the activity meters for the drawer section.
 *
 * The levels and choices persist as `ui.audio` (`audioPrefs.js`); no mute
 * does. Nothing here enables audio: only the Toolbar Audio toggle does, from
 * its click (Req 17.4, 23.1, 23.19, 33.22, 33.23).
 * @module utils/audioMixer
 */
import { CHANNEL_NAMES } from '#utils/audioChannels.js';
import { METER_FFT, readMeters } from '#utils/audioMeter.js';
import {
  LEVEL_NAMES,
  loadAudioPrefs,
  saveAudioPrefs,
  sanitizeAudioPrefs,
} from '#utils/audioPrefs.js';
import { couplingCurve, levelsOf, mixerNext, resetMix } from '#utils/audioMixerState.js';

export {
  CALM_CURVE,
  CALM_LEVELS,
  couplingCurve,
  levelsOf,
  mixerNext,
  resetMix,
} from '#utils/audioMixerState.js';

/** Reset mixes so far, by any mixer: the radiation audio's first-delivery rule reads it (Req 50.1). */
let resets = 0;
export const mixResets = () => resets;

/** @typedef {import('#utils/audioPrefs.js').AudioPrefs} AudioPrefs */
/** @typedef {AudioPrefs & { mute: boolean, mutes: Record<string, boolean> }} MixerState */
/** @typedef {Partial<AudioPrefs> & { mute?: boolean, mutes?: Record<string, boolean> }} MixerPatch */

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
  /** The levels from before the Calm_Preset was turned on, this session. */
  let beforeCalm = /** @type {Record<string, number> | null} */ (null);
  /** Each channel's mute (the session's), and what the engine was last told. */
  const mutes = /** @type {Record<string, boolean>} */ ({});
  const sent = /** @type {Record<string, boolean>} */ ({});
  const scratch = new Float32Array(METER_FFT);

  /** Push the state to the engine (only what changed) and, once there is one, the reader. */
  function apply() {
    const has = engine.levels();
    for (const k of LEVEL_NAMES) if (has[k] !== prefs[k]) engine.setLevel(k, prefs[k]);
    for (const k of CHANNEL_NAMES)
      if (sent[k] !== !!mutes[k]) engine.setMute((sent[k] = !!mutes[k]), k);
    engine.setTempCoupling(prefs.tempCoupling);
    const r = reader();
    r?.setConsonance(prefs.scale, prefs.key);
    r?.setCurve(couplingCurve(prefs));
    r?.setNoise(mutes.noise ? 0 : prefs.noise);
  }
  /** Store and apply new prefs. @param {AudioPrefs} next */
  const commit = (next) => {
    prefs = next;
    if (!prefs.preset) beforeCalm = null;
    saveAudioPrefs(prefs, storage);
    apply();
  };
  /** @returns {MixerState} */
  const state = () => ({ ...prefs, mute: engine.muted, mutes: { ...mutes } });
  apply();

  return {
    state,
    apply,
    /**
     * Change any fields (`mute`, and `mutes` by channel name, for the
     * session; the rest stored).
     * @param {MixerPatch} patch
     */
    set(patch) {
      const { mute, mutes: chMutes, ...rest } = patch;
      if (mute !== undefined) engine.setMute(Boolean(mute));
      for (const [k, on] of Object.entries(chMutes ?? {}))
        if (CHANNEL_NAMES.includes(/** @type {any} */ (k))) mutes[k] = !!on;
      if (Object.keys(rest).length) {
        if (rest.preset && !prefs.preset)
          beforeCalm = levelsOf(sanitizeAudioPrefs({ ...prefs, ...rest }));
        commit(mixerNext(prefs, rest, beforeCalm));
      } else if (chMutes) apply();
      return state();
    },
    /**
     * Reset mix (Req 33.37): the master and every channel back to its default
     * level and every channel unmuted (capped under Calm, whose off then
     * restores the defaults). The master mute and the choices stay. Counted
     * in `mixResets`, so the next Radiation_Delivery plays nothing.
     */
    reset() {
      resets++;
      for (const k of CHANNEL_NAMES) mutes[k] = false;
      const { next, restore } = resetMix(prefs);
      if (restore) beforeCalm = restore;
      commit(next);
      return state();
    },
    /**
     * Each activity meter's level in [0, 1] (`audioMeter.js`): the output's
     * (`master`) and each channel's; null before the first enable gesture.
     */
    meters: () => (engine.bus ? readMeters(engine.bus.meter, scratch) : null),
  };
}
