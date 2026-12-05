/**
 * Voice_Budget and priority stealing (design §12, Req 23.10): at most
 * VOICE_BUDGET event voices sound at once. Each candidate's priority comes
 * from its energy and its proximity to the Camera focus or the Selection; a
 * new event that outranks the lowest sounding voice steals it, otherwise it is
 * dropped. Pure bookkeeping: no Web Audio here (the engine starts and fades
 * the nodes). The ambient bed and the reaction cue are outside the budget.
 * @module utils/audioVoices
 */

/** Most event voices sounding at once. */
export const VOICE_BUDGET = 8;
/** Energy (kJ/mol) at which the energy term is half its range (≈ an H–H or O–H bond). */
export const ENERGY_REF = 400;
/** Weights of the energy and proximity terms; they sum to 1. */
export const PRIORITY_WEIGHTS = Object.freeze({ energy: 0.6, proximity: 0.4 });

/**
 * An event's priority in [0, 1], non-decreasing in its energy and in its
 * proximity. Energy is in kJ/mol (bond energy, or the impact energy of a
 * collision), saturating as e/(e + ENERGY_REF); proximity is 0 far from the
 * Camera focus and the Selection and 1 on them. Non-finite or negative inputs
 * count as 0 (+∞ energy as the maximum).
 * @param {{ energy?: number, proximity?: number }} event
 * @returns {number}
 */
export function voicePriority({ energy = 0, proximity = 0 }) {
  let e = 0;
  if (energy === Infinity) e = 1;
  else if (energy > 0) e = energy / (energy + ENERGY_REF);
  const p = proximity > 0 ? Math.min(1, proximity) : 0;
  return PRIORITY_WEIGHTS.energy * e + PRIORITY_WEIGHTS.proximity * p;
}

/**
 * A sounding voice: its pool id, priority, start and end times (s), the submix
 * it plays into, and the engine's node handle.
 * @typedef {{ id: number, priority: number, start: number, end: number, bus: string, handle?: any }} Voice
 */

/**
 * The voice to steal for a candidate of `priority`: the lowest-priority voice
 * (the oldest on a tie), and only when the candidate strictly outranks it.
 * @param {readonly Voice[]} voices
 * @param {number} priority
 * @returns {number} its index, or −1 to drop the candidate
 */
export function pickVictim(voices, priority) {
  let at = -1;
  for (let i = 0; i < voices.length; i++) {
    const v = voices[i];
    const w = at < 0 ? null : voices[at];
    if (!w || v.priority < w.priority || (v.priority === w.priority && v.start < w.start)) at = i;
  }
  return at >= 0 && priority > voices[at].priority ? at : -1;
}

/**
 * A Voice_Budget pool. `admit` first frees the voices that have ended, then
 * takes a free slot, steals by priority, or drops the candidate.
 * @param {number} [budget]
 */
export function createVoicePool(budget = VOICE_BUDGET) {
  const cap = Math.max(1, Math.floor(budget) || VOICE_BUDGET);
  /** @type {Voice[]} */
  let voices = [];
  let nextId = 1;
  return {
    budget: cap,
    /** @returns {Voice[]} a copy of the sounding voices */
    get voices() {
      return voices.slice();
    },
    /** Sounding voices, on one submix when `bus` is given. @param {string} [bus] */
    count(bus) {
      return bus ? voices.filter((v) => v.bus === bus).length : voices.length;
    },
    /** Free the voices that ended by `now`. @param {number} now @returns {Voice[]} */
    prune(now) {
      const gone = voices.filter((v) => v.end <= now);
      if (gone.length) voices = voices.filter((v) => v.end > now);
      return gone;
    },
    /**
     * @param {{ priority: number, end: number, bus?: string }} cand
     * @param {number} now
     * @returns {{ voice: Voice, stolen: Voice | null } | null} null when dropped
     */
    admit(cand, now) {
      this.prune(now);
      /** @type {Voice | null} */
      let stolen = null;
      if (voices.length >= cap) {
        const at = pickVictim(voices, cand.priority);
        if (at < 0) return null;
        [stolen] = voices.splice(at, 1);
      }
      const voice = {
        id: nextId++,
        priority: cand.priority,
        start: now,
        end: cand.end,
        bus: cand.bus ?? 'events',
      };
      voices.push(voice);
      return { voice, stolen };
    },
    /** Remove every voice (audio disabled); returns them for fading. */
    clear() {
      const all = voices;
      voices = [];
      return all;
    },
  };
}
