/**
 * The Tool_Channel voices (canvas-first-ui task 32.2; design §35; Req
 * 42.8–42.13): gentle, short, tonal sounds for the user's own tool
 * interactions, all on the `tool` Mixer_Channel, so they have their own
 * fader, mute and meter. The tones are `audioToolTones.js`; every pitch is
 * on the current Consonance_Scale and key (`consonance()`, the Snapshot
 * reader's), and no tool sound is louder than a bond "bloop".
 *
 * - `grabTick()` / `releaseTick()`: soft ticks, up on a grab, down on a release;
 * - `tetherHum(f)`: one quiet continuous sine while a Trap holds, its pitch
 *   (non-decreasing) and level rising with the force fraction f = |F|/cap
 *   the Tether draws. It fades in over HUM_TAU.level on the grab, follows
 *   f smoothed over HUM_TAU.smooth (so a jittering tweezer does not warble),
 *   and falls to silence HUM_HOLD after the last call, so with no Snapshot
 *   (a paused sim) it does not drone; `tetherHum(null)` (the release) fades
 *   it out over HUM_TAU.fade and stops it;
 * - `launchSwoop(energy)`: a short rising tone on a Slingshot fire;
 * - `placeBlip(el)` / `eraseBlip(el, mass)`: a short note on the element's
 *   Element_Note, the erase gliding down.
 *
 * The voices start straight into the tool channel's gain, outside the
 * Voice_Budget as the reaction cue does, so a burst of bond notes never
 * drops the user's own action and a tool sound never steals a bloop. Each
 * call plays at most one sound, and none while the engine is off. Reads UI
 * events and the Tether's force only; sends no Command (Req 42.13).
 * @module utils/audioTool
 */
import { startTone } from '#utils/audioTone.js';
import { blipTone, humLevel, humPitch, swoopTone, tickTone } from '#utils/audioToolTones.js';

/** The Tool_Channel's Mixer_Channel name (`audioChannels.js`). */
export const TOOL_CHANNEL = 'tool';
/** Seconds the hum holds its level without a new call before it falls to silence. */
export const HUM_HOLD = 0.4;
/** Time constants (s): the level (and the fade-in), the pitch glide, the fade, the f smoothing. */
export const HUM_TAU = Object.freeze({ level: 0.12, glide: 0.05, fade: 0.08, smooth: 0.15 });

/**
 * The tool voices over `engine`.
 * @param {ReturnType<typeof import('#utils/audioEngine.js').createAudioEngine>} engine
 * @param {{ consonance?: () => { scale?: unknown, key?: unknown } | null | undefined }} [opts]
 */
export function createToolAudio(engine, { consonance = () => null } = {}) {
  /** @type {{ osc: OscillatorNode, amp: GainNode, f: number, last: number } | null} */
  let hum = null;
  /** The context while the engine sounds, else null. */
  const live = () => (engine.enabled && engine.bus ? engine.context : null);
  const tuning = () => {
    const c = consonance() ?? {};
    return /** @type {const} */ ([c.scale, c.key]);
  };
  /** Start one short voice into the tool channel. @param {import('#utils/audioTone.js').Tone | null} tone */
  const one = (tone) => {
    const ctx = live();
    if (!ctx || !tone) return null;
    return startTone(ctx, engine.bus.input(TOOL_CHANNEL, 'events'), tone, ctx.currentTime);
  };
  /** Fade the hum out from `now` over `tau` and stop it. @param {number} tau */
  const humOff = (tau) => {
    if (!hum) return false;
    const now = engine.context?.currentTime ?? 0;
    hum.amp.gain.cancelScheduledValues(now);
    hum.amp.gain.setTargetAtTime(0, now, tau);
    hum.osc.stop(now + 8 * tau);
    hum = null;
    return true;
  };

  return {
    grabTick: () => one(tickTone('grab', ...tuning())),
    releaseTick: () => one(tickTone('release', ...tuning())),
    /** @param {number} energy  Kick_Energy, kJ/mol */
    launchSwoop: (energy) => one(swoopTone(energy, ...tuning())),
    /** @param {string | number} el @param {number} [mass] */
    placeBlip: (el, mass) => one(blipTone(el, mass, false, ...tuning())),
    /** @param {string | number} el @param {number} [mass] */
    eraseBlip: (el, mass) => one(blipTone(el, mass, true, ...tuning())),
    /** Whether the hum sounds. */
    get humming() {
      return hum !== null;
    },
    /**
     * Sound the hum at force fraction `f` (clamped to [0, 1]); null, NaN or
     * a silent engine fades and stops it.
     * @param {number | null | undefined} f
     * @returns {{ freq: number, level: number } | null} the hum's targets, or null when silent
     */
    tetherHum(f) {
      const ctx = live();
      if (!ctx || f === null || f === undefined || !(f >= 0)) {
        humOff(HUM_TAU.fade); // null >= 0 is true, so null is tested on its own
        return null;
      }
      const now = ctx.currentTime;
      const x = Math.min(1, f);
      const [scale, key] = tuning();
      if (!hum) {
        const osc = ctx.createOscillator();
        const amp = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(humPitch(x, scale, key), now);
        amp.gain.value = 0;
        osc.connect(amp);
        amp.connect(engine.bus.input(TOOL_CHANNEL, 'events'));
        osc.onended = () => (osc.disconnect(), amp.disconnect());
        osc.start(now);
        hum = { osc, amp, f: x, last: now };
      } else {
        const dt = Math.min(0.1, Math.max(0, now - hum.last));
        hum.f += (x - hum.f) * (1 - Math.exp(-dt / HUM_TAU.smooth));
        hum.last = now;
      }
      const [freq, level] = [humPitch(hum.f, scale, key), humLevel(hum.f)];
      hum.osc.frequency.setTargetAtTime(freq, now, HUM_TAU.glide);
      hum.amp.gain.cancelScheduledValues(now);
      hum.amp.gain.setTargetAtTime(level, now, HUM_TAU.level);
      hum.amp.gain.setTargetAtTime(0, now + HUM_HOLD, HUM_TAU.fade);
      return { freq, level };
    },
    /** Stop the hum at once (audio off): a quick fade, no click. */
    reset: () => void humOff(HUM_TAU.glide),
  };
}
