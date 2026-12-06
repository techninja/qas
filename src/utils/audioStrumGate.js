/**
 * The strum gate (design §26, Req 33.8, 33.9): the Snapshot reader's strum
 * state, kept per bin key (submix and grid cell), and the strum's start.
 *
 * - `busy(key)`: the key's strum is still sounding, so the key's new events
 *   join it (no voice of their own) until its last note ends.
 * - `recent(key)`: the key's events over the last STRUM_WINDOW s, about a
 *   bond note's length, so a cell whose notes still sound counts as denser
 *   than a quiet one (the budget-pressure rule, `audioStrumPressure.js`).
 * - `room(pool, now)`: those two and `free`, each submix's Voice_Budget
 *   minus its voices still sounding, the room the frame's plays must fit.
 * - `play(...)`: sound one `strum` play as a strum of the bin's elements
 *   (`audioStrum.js`), panned and attenuated at the bin's Spot, on the strum
 *   Mixer_Channel (a busy collision bin's strum too, from its own budget),
 *   and hold its key busy until the roll ends.
 *
 * Deterministic: everything is keyed by the audio clock the caller passes.
 * @module utils/audioStrumGate
 */
import { ATOM_STRIDE, ATOM_F } from '#sim/simProtocolLayout.js';
import { strumTone } from '#utils/audioStrum.js';
import { startStrum } from '#utils/audioStrumVoice.js';
import { spotStart, spotTone } from '#utils/audioPanNode.js';

/** Seconds of a bin key's past events counted by `recent` (a bond note is 0.27 s). */
export const STRUM_WINDOW = 0.3;

/**
 * Atom id → element index and mass in a Snapshot.
 * @param {import('#sim/simProtocolDecode.js').Snapshot} snap
 * @returns {Map<number, { el: number, mass: number }>}
 */
export function atomElements(snap) {
  const map = new Map();
  for (let k = 0; k < snap.nAtoms; k++) {
    const o = k * ATOM_STRIDE;
    const [el, mass] = [snap.atoms[o + ATOM_F.EL], snap.atoms[o + ATOM_F.MASS]];
    map.set(snap.atoms[o + ATOM_F.ID], { el, mass });
  }
  return map;
}

/**
 * The species census of the atoms a bin's events name (an atom once per
 * event that names it); ids not in `atoms` are skipped.
 * @param {readonly { ids?: number[] }[]} events
 * @param {ReadonlyMap<number, { el: number, mass: number }>} atoms
 * @returns {{ el: number, mass: number, count: number }[]}
 */
export function binElements(events, atoms) {
  const tally = new Map();
  for (const e of events)
    for (const id of e.ids ?? []) {
      const a = atoms.get(id);
      if (!a) continue;
      const k = `${a.el}:${a.mass}`;
      const c = tally.get(k) ?? tally.set(k, { el: a.el, mass: a.mass, count: 0 }).get(k);
      c.count++;
    }
  return [...tally.values()];
}

/**
 * Free voices per submix of a Voice_Budget pool at `now`.
 * @param {{ budgets: { events: number, collisions: number },
 *   voices: readonly { bus: string, end: number }[] }} pool
 * @param {number} now
 */
export function freeVoices(pool, now) {
  const left = { ...pool.budgets };
  for (const v of pool.voices) if (v.end > now && v.bus in left) left[v.bus]--;
  return { events: Math.max(0, left.events), collisions: Math.max(0, left.collisions) };
}

/** A Snapshot reader's strum gate; `window` is the `recent` span (s). */
export function createStrumGate(window = STRUM_WINDOW) {
  /** Bin key → the time its strum starts to release. @type {Map<string, number>} */
  const until = new Map();
  /** Bin key → [time, count] of its past frames. @type {Map<string, [number, number][]>} */
  const seen = new Map();
  let at = -Infinity;
  /** The last Snapshot's atom lookup. @type {[object | null, Map<number, any>]} */
  let atoms = [null, new Map()];
  const gate = {
    /** Forget what ended or aged out by `now`, and read at `now`. @param {number} now */
    prune(now) {
      at = now;
      for (const [k, t] of until) if (t <= now) until.delete(k);
      for (const [k, list] of seen) {
        const kept = list.filter(([t]) => t > now - window);
        if (kept.length) seen.set(k, kept);
        else seen.delete(k);
      }
    },
    /** Whether bin key `key`'s strum is still sounding. @param {string} key */
    busy: (/** @type {string} */ key) => (until.get(key) ?? -Infinity) > at,
    /** The bin key's events in the window before this frame. @param {string} key */
    recent: (/** @type {string} */ key) => (seen.get(key) ?? []).reduce((s, [, n]) => s + n, 0),
    /** The aggregation options for a frame at `now` (`aggregate`). @param {any} pool @param {number} now */
    room: (pool, now) => ({ free: freeVoices(pool, now), recent: gate.recent, busy: gate.busy }),
    /** Hold bin key `key` as busy until `t`. @param {string} key @param {number} t */
    hold(key, t) {
      until.set(key, Math.max(t, until.get(key) ?? -Infinity));
    },
    /** Record a frame's bins at `now`. @param {readonly { key: string, count: number }[]} bins @param {number} now */
    saw(bins, now) {
      for (const { key, count } of bins)
        (seen.get(key) ?? seen.set(key, []).get(key)).push([now, count]);
    },
    /**
     * Sound play `p` (a `strum`) of Snapshot `snap` through `engine`.
     * @param {ReturnType<typeof import('#utils/audioEngine.js').createAudioEngine>} engine
     * @param {import('#utils/audioEventsBin.js').Play} p
     * @param {number} now
     * @param {import('#sim/simProtocolDecode.js').Snapshot} snap
     * @param {{ scale?: unknown, key?: unknown }} [tuning]
     */
    play(engine, p, now, snap, { scale, key } = {}) {
      if (atoms[0] !== snap) atoms = [snap, atomElements(snap)];
      const tone = spotTone(
        strumTone(p.bin, binElements(p.bin.events, atoms[1]), scale, key),
        p.spot,
      );
      const { bus, energy, proximity } = p;
      const start = spotStart(startStrum, p.spot); // on the strum channel, whatever the bin's submix
      const v = engine.play({ bus, channel: 'strum', energy, proximity, tone, start });
      if (v) gate.hold(p.bin.key, v.end);
      return v;
    },
    /** Forget everything (audio off, or a new scene). */
    clear() {
      until.clear();
      seen.clear();
      at = -Infinity;
      atoms = [null, new Map()];
    },
  };
  return gate;
}
