/**
 * The Radiation_Texture's rate, pitches and level (subatomic-expansion task
 * 13.12; Req 37.2–37.4; design Component 21). Pure; the voice is
 * `audioRadiationTextureVoice.js` and the per-kind bookkeeping
 * `audioRadiationModes.js`.
 *
 * - The rate: each kind's birth rate, an exponential average over RATE_TAU
 *   (0.5 s) of audio time. At each delivery r ← r·e^(−Δt/τ) + n/τ for its n
 *   audible births of the kind, so a steady λ per second averages λ.
 * - The hysteresis: at TEXTURE_ON (12 per s) the kind enters texture mode,
 *   and below TEXTURE_OFF (8 per s) it leaves. The births of the delivery
 *   that crosses go with the new mode, so a burst starts as a texture.
 * - The pitches: the kind's births of the last WINDOW_S (0.5 s), counted by
 *   quantised note. The partials are the three most frequent (a tie to the
 *   lower note), each weighted √share of the three, so their summed power is
 *   one voice's.
 * - The level: 10^(dB/20) times the single voice's peak, with dB =
 *   1.5·log₂(rate/12) clamped to [0, +6]: +1.1 dB at 20 per s, and +6 dB from
 *   192 per s up. Each partial is re-struck at min(rate, 16) per s, so from
 *   20 to 2000 births per s the texture's power rises 6 − 1.1 = 4.9 dB
 *   (Req 37.4).
 * @module utils/audioRadiationTexture
 */

/** The rate average's time constant (s of audio time). */
export const RATE_TAU = 0.5;
/** Births per second at which a kind becomes a texture, and below which it stops being one. */
export const TEXTURE_ON = 12;
export const TEXTURE_OFF = 8;
/** The pitch window (s), and the partials taken from it. */
export const WINDOW_S = 0.5;
export const PARTIALS = 3;
/** Strikes per second of each partial, at most. */
export const STRIKE_MAX = 16;
/** The level law: dB per doubling of the rate above TEXTURE_ON, up to LEVEL_MAX_DB. */
export const LEVEL_DB_PER_DOUBLING = 1.5;
export const LEVEL_MAX_DB = 6;

/** The texture's level over the single voice's (dB) at `rate` per s. @param {number} rate */
export const textureDb = (rate) =>
  Math.min(LEVEL_MAX_DB, Math.max(0, LEVEL_DB_PER_DOUBLING * Math.log2(rate / TEXTURE_ON))) || 0;
/** The same as a gain factor. @param {number} rate */
export const textureGain = (rate) => 10 ** (textureDb(rate) / 20);
/** Strikes per second of each partial at `rate` per s: min(rate, 16), at least 1. @param {number} rate */
export const strikeRate = (rate) => Math.min(STRIKE_MAX, Math.max(1, rate || 0));

/**
 * One partial: its note, the newest energy (keV) that gave it, and its weight.
 * @typedef {{ note: number, keV: number, weight: number }} Partial
 */

/** One kind's rate, mode and pitch window. */
export function createKindRate() {
  let [rate, last, on] = [0, NaN, false];
  /** The window: each birth's time and note, oldest first from `head`. */
  let [times, notes, head] = [/** @type {number[]} */ ([]), /** @type {number[]} */ ([]), 0];
  /** @type {Map<number, number>} births per note in the window */
  const counts = new Map();
  /** @type {Map<number, number>} the newest energy per note */
  const energy = new Map();

  /** Drop the births that left the window by `now`. @param {number} now */
  function prune(now) {
    for (; head < times.length && times[head] <= now - WINDOW_S; head++) {
      const c = /** @type {number} */ (counts.get(notes[head])) - 1;
      if (c > 0) counts.set(notes[head], c);
      else counts.delete(notes[head]);
    }
    if (head > 256 && 2 * head > times.length)
      [times, notes, head] = [times.slice(head), notes.slice(head), 0];
  }

  return {
    /** The averaged rate (per s) at the last delivery. */
    get rate() {
      return rate;
    },
    /** Whether the kind is in texture mode. */
    get on() {
      return on;
    },
    /** The births in the pitch window. */
    get size() {
      return times.length - head;
    },
    /**
     * Count one delivery's `births` at `now`: the rate, the window and the mode.
     * @param {number} now @param {readonly { note: number, keV: number }[]} births
     * @returns {boolean} texture mode
     */
    add(now, births) {
      const dt = Number.isNaN(last) ? Infinity : Math.max(0, now - last);
      rate = rate * Math.exp(-dt / RATE_TAU) + births.length / RATE_TAU;
      last = now;
      for (const { note, keV } of births) {
        times.push(now);
        notes.push(note);
        counts.set(note, (counts.get(note) ?? 0) + 1);
        energy.set(note, keV);
      }
      prune(now);
      on = on ? rate >= TEXTURE_OFF : rate >= TEXTURE_ON;
      return on;
    },
    /** The texture's partials: the window's three most frequent notes. @returns {Partial[]} */
    partials() {
      const top = [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, PARTIALS);
      const sum = top.reduce((s, [, n]) => s + n, 0);
      return top.map(([note, n]) => ({
        ...{ note, keV: /** @type {number} */ (energy.get(note)) },
        weight: Math.sqrt(n / sum),
      }));
    },
  };
}
