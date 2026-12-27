/**
 * The Geiger_Channel voice (subatomic-expansion task 3.14; Req 19.1, 19.2,
 * 19.4, 19.5; design Component 11): one tick on the `geiger` Mixer_Channel
 * per particle the Geiger_Counter detects (`onGeigerHit`,
 * sandboxFieldRadiationGeiger.js). The channel gain feeds the events submix,
 * so the tick passes its fader, mute and meter, the master and the
 * Temperature_Coupling, the limiter, the ceiling and the Soft_Start fade
 * like every source, and the Calm_Preset caps it.
 *
 * - The tick (`audioGeigerTick.js`): a 3 ms damped click, the same for every
 *   particle and unpitched, as a tube's pulse is.
 * - Timing: the hits of one Track_Delivery arrive together, so each tick
 *   starts at a random point of the next GEIGER_SPREAD_S (one frame at
 *   60 Hz), and no two start within GEIGER_DEAD_S of each other (a tick that
 *   would is moved just past the other). A batch is a burst of ticks.
 * - The Geiger's own budget, so a high count rate is a soft dense crackle,
 *   never a buzz or a roar:
 *   - the rate is the hits per second, averaged over GEIGER_RATE_TAU; above
 *     GEIGER_RATE_MAX each hit is kept with chance GEIGER_RATE_MAX/rate, so
 *     the kept ticks stay random (a thinned Poisson stream has no pitch);
 *   - at most GEIGER_VOICES ticks are due or sounding at once, the rest
 *     dropped (with the dead time, at most two overlap);
 *   - above GEIGER_RATE_REF ticks per second each tick's peak falls as
 *     √(GEIGER_RATE_REF/rate), so the crackle's power stays at its
 *     GEIGER_RATE_REF level however fast the counter counts.
 *   The ticks start straight into the channel, outside the engine's
 *   Voice_Budget (as the tool sounds and the reaction cue do), so a burst
 *   never takes a bond note's or a collision click's voice.
 * The count itself is exact; only the ticks are thinned. Each call plays at
 * most one tick, and none while the engine is off. Reads the hit only and
 * sends no Command (Req 19.4).
 * @module utils/audioGeiger
 */
import { TICK_S, startTick } from '#utils/audioGeigerTick.js';

/** The Geiger_Channel's Mixer_Channel name (`audioChannels.js`). */
export const GEIGER_CHANNEL = 'geiger';
/** A tick's peak below GEIGER_RATE_REF: at the 0.5 default, a typical bond note's peak (0.07). */
export const GEIGER_PEAK = 0.14;
/** Ticks per second above which each tick is quieter (the crackle's power stays flat). */
export const GEIGER_RATE_REF = 20;
/** Ticks per second at most, on average: above it, hits are thinned at random. */
export const GEIGER_RATE_MAX = 400;
/** Time constant (s) of the count-rate average. */
export const GEIGER_RATE_TAU = 0.5;
/** Seconds one delivery's ticks spread over: one frame at 60 Hz. */
export const GEIGER_SPREAD_S = 1 / 60;
/** The shortest gap (s) between two tick onsets, like a counter's dead time. */
export const GEIGER_DEAD_S = 0.0015;
/** Ticks due or sounding at once, at most. */
export const GEIGER_VOICES = 8;

/** The chance a hit at count rate `rate` (per s) is heard. @param {number} rate */
export const keepFraction = (rate) => (rate > GEIGER_RATE_MAX ? GEIGER_RATE_MAX / rate : 1);

/** A tick's peak at count rate `rate` (per s): flat power above GEIGER_RATE_REF. @param {number} rate */
export const tickPeak = (rate) =>
  GEIGER_PEAK *
  Math.sqrt(GEIGER_RATE_REF / Math.max(GEIGER_RATE_REF, Math.min(rate, GEIGER_RATE_MAX)));

/** A uniform draw in [0, 1) keyed by (n, k): a 32-bit integer hash. @param {number} n @param {number} k */
export function draw(n, k) {
  let h = Math.imul(n | 0, 0x9e3779b1) ^ Math.imul(k + 1, 0x85ebca77);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * The Geiger ticks over `engine`.
 * @param {ReturnType<typeof import('#utils/audioEngine.js').createAudioEngine>} engine
 */
export function createGeigerAudio(engine) {
  let [rate, last, n] = [0, -Infinity, 0];
  /** @type {number[]} the onsets of the ticks due or sounding */
  let due = [];
  const stats = { hits: 0, ticks: 0, thinned: 0, dropped: 0 };
  const live = () => (engine.enabled && engine.bus ? engine.context : null);

  return {
    /** The count rate the budget reads, per s. */
    get rate() {
      return rate;
    },
    /** Hits heard, ticks started, hits thinned by the rate cap and dropped by the budget. */
    stats: () => ({ ...stats }),
    /**
     * One tick for one detected particle at audio time `at` (default now), or
     * null while off, thinned or over the budget.
     * @param {unknown} [_hit]  the `onGeigerHit` event; every particle ticks alike
     * @param {number} [at]
     */
    click(_hit, at) {
      const ctx = live();
      if (!ctx) return null;
      const now = at ?? ctx.currentTime;
      stats.hits++;
      rate = rate * Math.exp(-Math.max(0, now - last) / GEIGER_RATE_TAU) + 1 / GEIGER_RATE_TAU;
      last = now;
      const k = n++;
      due = due.filter((s) => s + TICK_S > now).sort((a, b) => a - b);
      const thin = draw(k, 0) >= keepFraction(rate);
      if (thin || due.length >= GEIGER_VOICES) {
        stats[thin ? 'thinned' : 'dropped']++;
        return null;
      }
      let t = now + draw(k, 1) * GEIGER_SPREAD_S;
      for (const s of due) if (Math.abs(s - t) < GEIGER_DEAD_S) t = s + GEIGER_DEAD_S;
      due.push(t);
      stats.ticks++;
      return startTick(ctx, engine.bus.input(GEIGER_CHANNEL, 'events'), tickPeak(rate), t);
    },
    /** Forget the rate and the due ticks (audio off). */
    reset() {
      [rate, last, due] = [0, -Infinity, []];
    },
  };
}
