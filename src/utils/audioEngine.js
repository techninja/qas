/**
 * Audio_Engine core (design §12, §26, Req 23.1, 23.5, 23.10, 23.13, 23.14, 23.16, 33.24, 33.35):
 * off by default; the AudioContext and the Master_Bus graph are built lazily
 * on the first `enable()`, from a user gesture (the browser autoplay policy).
 * Every enable fades the output in over the Soft_Start (`opts.softStart` s,
 * default SOFT_START_S, `audioSoftStart.js`); every disable cancels it.
 * Event voices pass their submix's own Voice_Budget (8 notes, 4 clicks) into
 * their Mixer_Channel, then the submix (base/√N); the master is its fader × coupling.
 * It plays what the Snapshot readers hand it and calls no Physics_Kernel
 * function. The context is injected: a fake in node tests, an offline one in the clips.
 * @module utils/audioEngine
 */
import { buildMasterBus, busGains } from '#utils/audioBus.js';
import { createVoicePool, voicePriority } from '#utils/audioVoices.js';
import { envelopeLength, makeAdsr, startTone, MIN_RELEASE } from '#utils/audioTone.js';
import { AUDIO_DEFAULTS, LEVEL_NAMES, clampLevel, sanitizeAudioPrefs } from '#utils/audioPrefs.js';

/**
 * A new page AudioContext (webkit-prefixed on older Safari), or null without
 * Web Audio. Call only from a user gesture.
 * @returns {BaseAudioContext | null}
 */
export function browserAudioContext() {
  const g = /** @type {any} */ (globalThis);
  const Ctx = g.AudioContext ?? g.webkitAudioContext;
  return Ctx ? new Ctx() : null;
}

/**
 * One event for the Voice_Budget: its submix and Mixer_Channel, energy
 * (kJ/mol) and proximity (0..1) for the priority, the tone to play, and the
 * voice that plays it (`startTone`, or `startStrum` for a busy bin's strum).
 * @typedef {{ bus?: 'events' | 'collisions', channel?: string, energy?: number, proximity?: number,
 *   tone: import('#utils/audioTone.js').Tone,
 *   start?: (ctx: BaseAudioContext, dest: AudioNode, tone: any, t0: number) => { fade(now: number): void } }} AudioEvent
 */

/** @param {{ createContext?: () => BaseAudioContext | null, prefs?: unknown, budget?: import('#utils/audioVoices.js').Budget, softStart?: number }} [opts] */
export function createAudioEngine(opts = {}) {
  const { createContext = browserAudioContext, prefs = AUDIO_DEFAULTS, budget } = opts;
  /** @type {BaseAudioContext | null} */
  let ctx = null;
  /** @type {ReturnType<typeof buildMasterBus> | null} */
  let bus = null;
  let enabled = false;
  const mutes = /** @type {Record<string, boolean>} */ ({}); // the master's and each channel's
  let coupling = 1; // the Temperature_Coupling level: the fader alone until a reading
  const levels = sanitizeAudioPrefs(prefs);
  const pool = createVoicePool(budget);

  /** Free ended voices, then glide every bus gain to its target. */
  function refresh() {
    if (!bus) return;
    const now = ctx.currentTime;
    pool.prune(now);
    const counts = { events: pool.count('events'), collisions: pool.count('collisions') };
    const k = levels.tempCoupling ? coupling : 1;
    bus.apply(busGains({ levels, enabled, mutes, counts, coupling: k }), now);
  }

  return {
    /** Master enable; false until `enable()`. */
    get enabled() {
      return enabled;
    },
    get muted() {
      return !!mutes.master;
    },
    /** The AudioContext, or null before the first enable gesture. */
    get context() {
      return ctx;
    },
    /** The Master_Bus nodes, or null before the first enable gesture. */
    get bus() {
      return bus;
    },
    pool,
    /** The master and Mixer_Channel levels. */
    levels: () => Object.fromEntries(LEVEL_NAMES.map((k) => [k, levels[k]])),
    /**
     * Turn audio on. Call from a user gesture: the first call creates the
     * AudioContext and builds the graph, later calls resume a suspended one.
     * @returns {boolean} false when there is no Web Audio
     */
    enable() {
      if (!ctx) {
        ctx = createContext();
        if (!ctx) return false;
        bus = buildMasterBus(ctx, opts.softStart);
      }
      if (ctx.state !== 'running' && ctx.state !== 'closed') {
        Promise.resolve(/** @type {any} */ (ctx).resume?.()).catch(() => {});
      }
      enabled = true;
      refresh();
      bus.fadeIn(ctx.currentTime); // the Soft_Start (Req 33.24)
      return true;
    },
    /** Turn audio off: fade every voice, cancel the Soft_Start, and glide the master to 0. */
    disable() {
      enabled = false;
      if (!bus) return;
      for (const v of pool.clear()) v.handle?.fade(ctx.currentTime);
      bus.fadeOut(ctx.currentTime);
      refresh();
    },
    /** Mute the master, or channel `name` (Req 23.5, 33.32). @param {boolean} on @param {string} [name] */
    setMute(on, name = 'master') {
      mutes[name] = !!on;
      refresh();
    },
    /** Set the master or a channel fader, up to its top (Req 23.5, 33.32). @param {string} name @param {number} value */
    setLevel(name, value) {
      if (!LEVEL_NAMES.includes(name) || !Number.isFinite(value)) return;
      levels[name] = clampLevel(name, value);
      refresh();
    },
    /** Temperature_Coupling on/off; off, the master is its fader alone. @param {boolean} on */
    setTempCoupling(on) {
      levels.tempCoupling = !!on;
      refresh();
    },
    /** Set the coupling level, clamped to [0, 1]; NaN is 1. @param {number} level */
    couple(level) {
      coupling = Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 1;
      refresh();
    },
    /**
     * Play one event voice through its submix's Voice_Budget, stealing that
     * submix's lowest-priority voice when it outranks it (never the other's).
     * @param {AudioEvent} event
     * @returns {import('#utils/audioVoices.js').Voice | null} null while off or when dropped
     */
    play(event) {
      if (!enabled || !bus) return null;
      const now = ctx.currentTime;
      const tone = { ...event.tone, env: makeAdsr(event.tone?.env) };
      const end = now + envelopeLength(tone.env) + MIN_RELEASE;
      const name = event.bus === 'collisions' ? 'collisions' : 'events';
      const got = pool.admit({ priority: voicePriority(event), end, bus: name }, now);
      if (!got) return null;
      got.stolen?.handle?.fade(now);
      got.voice.handle = (event.start ?? startTone)(ctx, bus.input(event.channel, name), tone, now);
      refresh();
      return got.voice;
    },
    /** Per-frame upkeep: free ended voices and re-level the submixes. */
    update: refresh,
  };
}
