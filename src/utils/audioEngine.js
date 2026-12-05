/**
 * Audio_Engine core (design §12, Req 23.1, 23.5, 23.10, 23.13, 23.14, 23.16):
 * off by default; the AudioContext and the Master_Bus graph are built lazily
 * on the first `enable()`, from a user gesture (the browser autoplay policy).
 * Event voices go through the Voice_Budget into their submix (the base/√N
 * law); the master is its fader times the Temperature_Coupling level.
 *
 * The engine plays what it is handed and reads Snapshots only (the event and
 * ambience readers feed it); it calls no Physics_Kernel function. The context
 * is injected, so node tests use a fake and render tests an OfflineAudioContext.
 * @module utils/audioEngine
 */
import { buildMasterBus, busGains } from '#utils/audioBus.js';
import { createVoicePool, voicePriority } from '#utils/audioVoices.js';
import { envelopeLength, makeAdsr, startTone, MIN_RELEASE } from '#utils/audioTone.js';
import { AUDIO_DEFAULTS, LEVEL_NAMES, sanitizeAudioPrefs } from '#utils/audioPrefs.js';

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
 * One event for the Voice_Budget: its submix, energy (kJ/mol) and proximity
 * (0..1) for the priority, the tone to play, and the voice that plays it
 * (`startTone`, or `startGrain` for a textured bin).
 * @typedef {{ bus?: 'events' | 'collisions', energy?: number, proximity?: number,
 *   tone: import('#utils/audioTone.js').Tone,
 *   start?: (ctx: BaseAudioContext, dest: AudioNode, tone: any, t0: number) => { fade(now: number): void } }} AudioEvent
 */

/**
 * @param {{ createContext?: () => BaseAudioContext | null, prefs?: unknown, budget?: number }} [opts]
 */
export function createAudioEngine(opts = {}) {
  const { createContext = browserAudioContext, prefs = AUDIO_DEFAULTS, budget } = opts;
  /** @type {BaseAudioContext | null} */
  let ctx = null;
  /** @type {ReturnType<typeof buildMasterBus> | null} */
  let bus = null;
  let enabled = false;
  let muted = false;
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
    bus.apply(busGains({ levels, enabled, muted, counts, coupling: k }), now);
  }

  return {
    /** Master enable; false until `enable()`. */
    get enabled() {
      return enabled;
    },
    get muted() {
      return muted;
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
    /** The four fader levels. */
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
        bus = buildMasterBus(ctx);
      }
      if (ctx.state !== 'running' && ctx.state !== 'closed') {
        Promise.resolve(/** @type {any} */ (ctx).resume?.()).catch(() => {});
      }
      enabled = true;
      refresh();
      return true;
    },
    /** Turn audio off: fade every voice and glide the master to 0. */
    disable() {
      enabled = false;
      if (!bus) return;
      for (const v of pool.clear()) v.handle?.fade(ctx.currentTime);
      refresh();
    },
    /** Master mute (Req 23.5). @param {boolean} on */
    setMute(on) {
      muted = !!on;
      refresh();
    },
    /** Set one fader in [0, 1] (Req 23.5). @param {string} name @param {number} value */
    setLevel(name, value) {
      if (!LEVEL_NAMES.includes(name) || !Number.isFinite(value)) return;
      levels[name] = Math.min(1, Math.max(0, value));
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
     * Play one event voice through the Voice_Budget, stealing the
     * lowest-priority voice when it outranks it.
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
      got.voice.handle = (event.start ?? startTone)(ctx, bus.submix[name], tone, now);
      refresh();
      return got.voice;
    },
    /** Per-frame upkeep: free ended voices and re-level the submixes. */
    update: refresh,
  };
}
