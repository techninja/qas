/**
 * Temperature-coupled ambience (design §12, §26, Req 23.16, 33.2–33.7). Each
 * Snapshot's kinetic temperature (`obs[OBS.T]`, K), smoothed over
 * TEMP_SMOOTH (`audioAmbienceCurve.js`, re-exported here), sets
 *  - the Temperature_Coupling level, which scales the master
 *    (`engine.couple`): the maintainer's "overall volume scales with total
 *    temperature". With the coupling off (`ui.audio.tempCoupling`) the master
 *    is its fader alone;
 *  - the Ambient_Bed, the tonal Element_Chord pad (`audioChord.js`,
 *    `audioChordBed.js`) of the Snapshot's most abundant elements: `heat(T)`,
 *    the same unchanged curve capped at 1, opens its low-pass (brightness)
 *    and quickens its arpeggio (movement). The pad ducks while event voices
 *    sound (the engine's Voice_Budget count), and fades on a paused
 *    Snapshot, with no Snapshot (CHORD_HOLD), and on `reset` (audio off).
 *
 * No temperature drives a noise density (Req 33.4) and the default builds no
 * noise source (Req 33.2): the retired filtered-noise bed
 * (`audioAmbienceBed.js`) is an optional texture at the fixed NOISE_HEAT,
 * built only once `setNoise` (the noise Mixer_Channel's level, task 26.6)
 * raises it. The pad sounds on the pad channel and the texture on the noise
 * channel (`bus.input`), whose gains carry their levels and mutes. A
 * frame-0 Snapshot carries no temperature, so it keeps the last one.
 * @module utils/audioAmbience
 */
import { createAmbientBed } from '#utils/audioAmbienceBed.js';
import {
  COUPLING,
  couplingLevel,
  heat,
  smoothTemp,
  snapTemperature,
} from '#utils/audioAmbienceCurve.js';
import { elementChord } from '#utils/audioChord.js';
import { createChordBed } from '#utils/audioChordBed.js';
import { speciesCensus } from '#utils/audioSpecies.js';

export {
  COUPLING,
  TEMP_SMOOTH,
  TEMP_T0,
  TEMP_TOP,
  couplingLevel,
  heat,
  smoothTemp,
  snapTemperature,
} from '#utils/audioAmbienceCurve.js';
/** @typedef {import('#utils/audioAmbienceCurve.js').CouplingCurve} CouplingCurve */

/** The optional noise texture's fixed heat (its grain density and band). */
export const NOISE_HEAT = 0.5;

/**
 * The engine's ambience: per Snapshot frame, smooth the temperature, set the
 * engine's coupling level, and sound the pad on the ambience submix. Call
 * `frame` only once the engine has its context and bus.
 * @param {ReturnType<typeof import('#utils/audioEngine.js').createAudioEngine>} engine
 * @param {{ curve?: CouplingCurve, noise?: number }} [opts]  `noise`: the texture level, 0 by default
 */
export function createAmbience(engine, opts = {}) {
  let curve = opts.curve ?? COUPLING;
  let [temp, noise] = [NaN, 0];
  /** @type {ReturnType<typeof createChordBed> | null} */
  let pad = null;
  /** @type {ReturnType<typeof createAmbientBed> | null} */
  let tex = null;
  const sounding = () => engine.pool.count('events') + engine.pool.count('collisions');
  const ambience = {
    /** The smoothed temperature (K); NaN before the first reading. */
    get temperature() {
      return temp;
    },
    /** The Temperature_Coupling curve in use. */
    get curve() {
      return curve;
    },
    /**
     * Switch the coupling curve (the Calm_Preset's gentler one, `audioMixer.js`);
     * with a reading, the master re-levels at once. Null is the standard curve.
     * @param {CouplingCurve | null} [next]
     */
    setCurve(next) {
      curve = next ?? COUPLING;
      if (Number.isFinite(temp) && engine.bus) engine.couple(couplingLevel(temp, curve));
    },
    /** The optional noise texture's level; 0 (the default) builds no noise source. */
    get noise() {
      return noise;
    },
    /**
     * Set the noise texture level (at least 0): above 0 the texture runs (built
     * at the next frame), 0 fades its grains and starts no more. The level
     * itself is the noise channel's gain (`engine.setLevel('noise', …)`).
     * @param {number} level
     */
    setNoise(level) {
      noise = level > 0 && level < Infinity ? level : 0;
      if (!noise) tex?.stop(engine.context?.currentTime ?? 0);
    },
    /**
     * Sound one Snapshot: its temperature and its Element_Chord on `tune`'s
     * Consonance_Scale and key. Null before the first temperature reading.
     * @param {import('#sim/simProtocolDecode.js').Snapshot} snap
     * @param {number} now - audio clock, s
     * @param {number} [dt] - audio-clock time since the last frame, s
     * @param {{ scale?: unknown, key?: unknown }} [tune]
     */
    frame(snap, now, dt, tune = {}) {
      temp = smoothTemp(temp, snapTemperature(snap), dt);
      if (!Number.isFinite(temp)) return null;
      const level = couplingLevel(temp, curve);
      engine.couple(level); // also frees the ended voices, so the count below is current
      const h = heat(temp);
      const chord = elementChord(speciesCensus(snap), tune.scale, tune.key);
      pad ??= createChordBed(engine.context, engine.bus.input('pad', 'ambience'));
      const shape = snap.paused ? pad.hush(now) : pad.update(chord, h, now, dt, sounding() > 0);
      let grains = 0;
      if (noise) {
        tex ??= createAmbientBed(engine.context, engine.bus.input('noise', 'ambience'));
        grains = tex.update(snap.paused ? 0 : NOISE_HEAT, now, dt);
      }
      return { temp, heat: h, level, chord, ...shape, grains };
    },
    /** Forget the temperature and fade the pad and any texture (audio off). @param {number} now */
    reset(now) {
      temp = NaN;
      pad?.stop(now);
      tex?.stop(now);
    },
  };
  ambience.setNoise(opts.noise ?? 0);
  return ambience;
}
