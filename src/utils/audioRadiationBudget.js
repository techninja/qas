/**
 * The Radiation_Budget (subatomic-expansion task 13.12; Req 37.1, 37.8;
 * design Component 21): a cap on the voices of one channel that sound at
 * once, apart from the engine's Voice_Budget (`audioVoices.js`) and the
 * Geiger_Channel's. Pure: it keeps the slots and decides, and the caller
 * starts and fades the voices.
 *
 * - A slot is one sounding voice (a single Radiation_Voice, a Bell_Pair or a
 *   Radiation_Texture) with its priority, id and end in audio time. A slot
 *   past its end no longer counts.
 * - `choose(candidates, now)` ranks the sounding slots and the candidates
 *   together: the higher priority first, and on a tie the lower id (the
 *   earlier birth). The top `cap` sound. A candidate outside them is dropped
 *   and a sounding slot outside them is stolen, which the caller fades over
 *   STEAL_FADE. So while the budget is full a higher-priority candidate
 *   steals the lowest sounding voice, and a lower one is dropped.
 * - The radiation priority (`radiationPriority`): log₁₀(E / 1 keV)/5 plus
 *   the `audioPan` Spot's proximity (0 with no drawn view).
 *
 * Task 13.13's decay motifs and transmutation voices share a budget of their
 * own, `createVoiceBudget(TRANSMUTE_VOICES)` (4, Req 38.5, 39.5), with their
 * own priority: any slot with `priority`, `id` and `end` fits. `beyondCap`
 * splits their overflow into the one strum. Nothing here touches Web Audio
 * or sends a Command.
 * @module utils/audioRadiationBudget
 */

/** The Radiation_Voices and Radiation_Textures that sound at once, at most (Req 37.1). */
export const RAD_VOICES = 6;
/** The lowest energy (keV) the priority reads: a non-positive energy counts as this. */
export const MIN_KEV = 1e-6;

/**
 * One voice for the budget: its priority, its tie-break id, and once it
 * sounds its end (audio time) and handle (`fade(now)` stops it).
 * @typedef {{ priority: number, id: number, end?: number,
 *   handle?: { fade(now: number): void } | null }} Slot
 */

/**
 * A radiation candidate's priority: log₁₀(E / 1 keV)/5 plus the Spot's
 * proximity in [0, 1].
 * @param {number} keV @param {{ proximity?: number } | undefined} [spot]
 */
export const radiationPriority = (keV, spot) =>
  Math.log10(keV > MIN_KEV ? keV : MIN_KEV) / 5 + (spot?.proximity || 0);

/** A slot's priority, NaN as the lowest; +Infinity (the strum's) stays the highest. @param {Slot} s */
const rank = (s) => (s.priority >= -Infinity ? s.priority : -Infinity);
/** Whether slot `a` ranks before slot `b`. @param {Slot} a @param {Slot} b */
export const outranks = (a, b) => rank(a) > rank(b) || (rank(a) === rank(b) && a.id < b.id);

/**
 * For a budget whose overflow joins one aggregate voice (task 13.13's strum,
 * Req 39.5): which arriving candidates sound alone. All do while the
 * sounding and the arriving fit in `cap`; else those in the top `cap` − 1 of
 * both together, and the rest join the aggregate, which takes the last voice.
 * @template {Slot} C @param {readonly Slot[]} sounding @param {C[]} cands @param {number} cap
 */
export function beyondCap(sounding, cands, cap) {
  if (sounding.length + cands.length <= cap) return { singles: cands, joiners: /** @type {C[]} */ ([]) }; // prettier-ignore
  const ranked = [...sounding, ...cands].sort((a, b) => (outranks(a, b) ? -1 : outranks(b, a) ? 1 : 0)); // prettier-ignore
  const top = new Set(ranked.slice(0, cap - 1));
  return { singles: cands.filter((c) => top.has(c)), joiners: cands.filter((c) => !top.has(c)) };
}

/**
 * A budget of `cap` voices.
 * @template {Slot} S
 * @param {number} [cap]
 */
export function createVoiceBudget(cap = RAD_VOICES) {
  /** @type {S[]} the sounding slots */
  let slots = [];
  /** Forget the slots that ended by `now`. @param {number} now */
  const prune = (now) => void (slots = slots.filter((s) => (s.end ?? Infinity) > now));

  return {
    cap,
    /** The slots sounding at `now`. @param {number} now */
    sounding: (now) => (prune(now), [...slots]),
    /** How many sound at `now`. @param {number} now */
    count: (now) => (prune(now), slots.length),
    /**
     * Which of `candidates` sound at `now`, in their order; the rest are
     * dropped. The sounding slots outside the top `cap` are stolen: they are
     * forgotten here, and the caller fades their handles.
     * @template {Slot} C
     * @param {readonly C[]} candidates @param {number} now
     * @returns {{ admitted: C[], dropped: C[], stolen: S[] }}
     */
    choose(candidates, now) {
      prune(now);
      /** @type {Slot[]} */
      const all = [...slots, ...candidates];
      all.sort((a, b) => (outranks(a, b) ? -1 : outranks(b, a) ? 1 : 0));
      const keep = new Set(all.slice(0, cap));
      const stolen = slots.filter((s) => !keep.has(s));
      slots = slots.filter((s) => keep.has(s));
      const admitted = candidates.filter((c) => keep.has(c));
      return { admitted, dropped: candidates.filter((c) => !keep.has(c)), stolen };
    },
    /** Count a started voice until its `end`. @param {S} slot */
    hold(slot) {
      slots.push(slot);
      return slot;
    },
    /** Forget every slot; returns them (their handles still sound). */
    clear() {
      const all = slots;
      slots = [];
      return all;
    },
  };
}
