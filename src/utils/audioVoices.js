/**
 * Voice_Budgets and priority stealing (design §12, §26; Req 23.10, 33.20):
 * each submix has its own budget, VOICE_BUDGET (8) note voices on the events
 * submix and COLLISION_BUDGET (4) click voices on the collisions submix, so
 * at most 8 notes and 4 clicks sound at once. Each candidate's priority
 * comes from its energy and its proximity to the Camera focus or the
 * Selection; a new event that outranks the lowest sounding voice of its own
 * submix steals it, otherwise it is dropped. A note never steals a click's
 * voice, nor a click a note's. Pure bookkeeping: no Web Audio here (the
 * engine starts and fades the nodes). The ambient bed and the reaction cue
 * are outside the budgets.
 * @module utils/audioVoices
 */

/** Most note voices (bond notes, strums) sounding at once on the events submix. */
export const VOICE_BUDGET = 8;
/** Most collision-click voices sounding at once on the collisions submix. */
export const COLLISION_BUDGET = 4;
/** The per-submix budgets. */
export const VOICE_BUDGETS = Object.freeze({ events: VOICE_BUDGET, collisions: COLLISION_BUDGET });
/** Energy (kJ/mol) at which the energy term is half its range (≈ an H–H or O–H bond). */
export const ENERGY_REF = 400;
/** Weights of the energy and proximity terms; they sum to 1. */
export const PRIORITY_WEIGHTS = Object.freeze({ energy: 0.6, proximity: 0.4 });

/**
 * Per-submix budgets, or a note budget (the collision budget stays
 * COLLISION_BUDGET).
 * @typedef {number | { events?: number, collisions?: number }} Budget
 */

/**
 * The per-submix budgets of `budget`: a number is the note budget; a missing,
 * negative or NaN entry is its default; entries are whole (∞ allowed).
 * @param {Budget} [budget]
 * @returns {Readonly<{ events: number, collisions: number }>}
 */
export function budgetsOf(budget) {
  const b = typeof budget === 'number' ? { events: budget } : (budget ?? {});
  const whole = (/** @type {unknown} */ v, /** @type {number} */ d) =>
    typeof v === 'number' && v >= 0 ? Math.floor(v) : d;
  const events = whole(b.events, VOICE_BUDGET);
  return Object.freeze({ events, collisions: whole(b.collisions, COLLISION_BUDGET) });
}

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
 * A Voice_Budget pool with one budget per submix (`budgetsOf`; a submix
 * other than the two shares the note budget's size, on its own count).
 * `admit` first frees the voices that have ended, then takes a free slot of
 * the candidate's submix, steals there by priority, or drops the candidate.
 * `budget` is the note budget, `budgets` the per-submix ones.
 * @param {Budget} [budget]
 */
export function createVoicePool(budget) {
  const budgets = budgetsOf(budget);
  const capOf = (/** @type {string} */ bus) => budgets[bus] ?? budgets.events;
  /** @type {Voice[]} */
  let voices = [];
  let nextId = 1;
  return {
    budget: budgets.events,
    budgets,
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
      const bus = cand.bus ?? 'events';
      const mine = voices.filter((v) => v.bus === bus);
      /** @type {Voice | null} */
      let stolen = null;
      if (mine.length >= capOf(bus)) {
        const at = pickVictim(mine, cand.priority);
        if (at < 0) return null;
        stolen = mine[at];
        voices = voices.filter((v) => v !== stolen);
      }
      const voice = { id: nextId++, priority: cand.priority, start: now, end: cand.end, bus };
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
