/**
 * Event_Aggregation (design §12, Req 23.8, 23.9, 23.10; Property 27): one
 * frame's sound events are binned per spatial region (a coarse grid of
 * `cell`-sized squares, keyed by cell and submix) and each bin's count over
 * the frame interval is its rate. Below AGG_RATE a bin plays its events one
 * by one; at or above it the bin plays one textured voice. The plays are
 * ranked by Voice_Budget priority and cut to the budget, so a frame never
 * asks for more voices than the budget and keeps the highest-priority ones.
 * Every event is counted in exactly one bin, so the counts stay exact while
 * only the per-voice detail is capped.
 * @module utils/audioEventsBin
 */
import { VOICE_BUDGET, voicePriority } from '#utils/audioVoices.js';

/** The Event_Aggregation rate threshold: events per second in one bin (3 per frame at 60 fps). */
export const AGG_RATE = 180;
/** Grid cells across the larger box side when the caller gives no cell size. */
export const BINS_ACROSS = 4;
/** Frame interval (s) assumed when the caller gives none. */
export const DEFAULT_DT = 1 / 60;

/**
 * One bin: its key and submix, the events in it, their count and rate
 * (events/s), the energy sum (kJ/mol), the highest proximity, and the mean
 * position.
 * @typedef {{ key: string, bus: 'events' | 'collisions', events: import('#utils/audioEvents.js').SoundEvent[],
 *   count: number, rate: number, energy: number, proximity: number, x: number, y: number, z: number }} Bin
 */
/**
 * One voice request: a single event's note, or a whole bin's texture; `spot`
 * is where it sounds, once placed in the view (`audioPan.js`).
 * @typedef {{ kind: 'note' | 'texture', bus: 'events' | 'collisions', priority: number,
 *   energy: number, proximity: number, event?: import('#utils/audioEvents.js').SoundEvent, bin: Bin,
 *   spot?: import('#utils/audioPan.js').Spot }} Play
 */

/** The submix of an event. @param {{ kind: string }} e */
export const busOf = (e) => (e.kind === 'collision' ? 'collisions' : 'events');

/**
 * Bin key of an event: its submix and grid cell.
 * @param {{ kind: string, x: number, y: number }} e
 * @param {number} cell
 */
export const binKey = (e, cell) =>
  `${busOf(e)}:${Math.floor((e.x || 0) / cell)},${Math.floor((e.y || 0) / cell)}`;

/**
 * Bin the events and choose the plays.
 * @param {import('#utils/audioEvents.js').SoundEvent[]} events
 * @param {{ cell?: number, dt?: number, threshold?: number, budget?: number,
 *   proximity?: (e: import('#utils/audioEvents.js').SoundEvent) => number }} [opts]
 * @returns {{ bins: Bin[], plays: Play[] }}
 */
export function aggregate(events, opts = {}) {
  const cell = opts.cell > 0 ? opts.cell : 1;
  const dt = opts.dt > 0 ? opts.dt : DEFAULT_DT;
  const threshold = opts.threshold ?? AGG_RATE;
  const budget = Math.max(0, Math.floor(opts.budget ?? VOICE_BUDGET));
  /** @type {Map<string, Bin>} */
  const byKey = new Map();
  /** @type {Map<object, number>} */
  const near = new Map();
  for (const e of events) {
    const key = binKey(e, cell);
    let bin = byKey.get(key);
    if (!bin) {
      const zero = { count: 0, rate: 0, energy: 0, proximity: 0, x: 0, y: 0, z: 0 };
      bin = { key, bus: busOf(e), events: [], ...zero };
      byKey.set(key, bin);
    }
    const p = opts.proximity ? opts.proximity(e) : 0;
    near.set(e, p > 0 ? Math.min(1, p) : 0);
    bin.events.push(e);
    bin.count++;
    bin.energy += e.energy > 0 ? e.energy : 0;
    bin.proximity = Math.max(bin.proximity, near.get(e));
    bin.x += e.x || 0;
    bin.y += e.y || 0;
    bin.z += e.z || 0;
  }
  /** @type {Play[]} */
  const plays = [];
  const bins = [...byKey.values()];
  for (const bin of bins) {
    const { bus, count } = bin;
    bin.rate = count / dt;
    [bin.x, bin.y, bin.z] = [bin.x / count, bin.y / count, bin.z / count];
    if (bin.rate >= threshold) {
      plays.push({
        kind: 'texture',
        bus,
        energy: bin.energy,
        proximity: bin.proximity,
        bin,
        priority: 0,
      });
      continue;
    }
    for (const e of bin.events) {
      const proximity = near.get(e);
      plays.push({ kind: 'note', bus, energy: e.energy, proximity, event: e, bin, priority: 0 });
    }
  }
  for (const p of plays) p.priority = voicePriority(p);
  // Array#sort is stable: equal priorities keep the event order.
  plays.sort((a, b) => b.priority - a.priority);
  return { bins, plays: plays.slice(0, budget) };
}
