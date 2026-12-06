/**
 * Event_Aggregation (design §12, §26; Req 23.8, 23.10, 33.8, 33.9; Property
 * 27): one frame's sound events are binned per spatial region (a coarse grid
 * of `cell`-sized squares, keyed by cell and submix) and each bin's count
 * over the frame interval is its rate. A bin of at least AGG_MIN events at
 * or above AGG_RATE plays one tonal strum (`audioStrum.js`, superseding Req
 * 23.9's noise grain); below it the bin plays its events one by one. When a
 * frame's plays would exceed a submix's free voices, the budget-pressure
 * rule (`audioStrumPressure.js`) makes the densest bins strums first. While
 * a bin key's strum still sounds, the key's new events join it.
 * The plays are ranked by Voice_Budget priority and cut to their own
 * submix's budget (8 notes, 4 collision clicks; Req 33.20), so a frame never
 * asks a submix for more voices than its budget and keeps its
 * highest-priority ones. Every event is counted in exactly one bin, so the
 * counts stay exact while only the per-voice detail is capped.
 * @module utils/audioEventsBin
 */
import { budgetsOf, voicePriority } from '#utils/audioVoices.js';
import { AGG_MIN, relievePressure } from '#utils/audioStrumPressure.js';

export { AGG_MIN } from '#utils/audioStrumPressure.js';

/**
 * The Event_Aggregation rate threshold: events per second in one bin. With
 * the AGG_MIN floor, two events in one cell in one 60 Hz frame strum, and a
 * lone event always plays its own note (Req 33.1).
 */
export const AGG_RATE = 60;
/** Grid cells across the larger box side when the caller gives no cell size. */
export const BINS_ACROSS = 4;
/** Frame interval (s) assumed when the caller gives none. */
export const DEFAULT_DT = 1 / 60;

/**
 * One bin: its key and submix, the events in it, their count and rate
 * (events/s), the energy sum (kJ/mol), the highest proximity, the mean
 * position, and how it plays: `notes` one voice per event, `rate` or
 * `pressure` one strum, `joined` no voice (its key's strum still sounds).
 * @typedef {{ key: string, bus: 'events' | 'collisions', events: import('#utils/audioEvents.js').SoundEvent[],
 *   count: number, rate: number, energy: number, proximity: number, x: number, y: number, z: number,
 *   mode: 'notes' | 'rate' | 'pressure' | 'joined' }} Bin
 */
/**
 * One voice request: a single event's note, or a whole bin's strum (kind
 * `strum`, the aggregated-bin voice of Req 23.9, a tonal strum since §26
 * and named so since task 26.7); `spot` is where it sounds, once placed in
 * the view (`audioPan.js`).
 * @typedef {{ kind: 'note' | 'strum', bus: 'events' | 'collisions', priority: number,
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
 * Bin the events and choose the plays. `free` is each submix's room for
 * the budget-pressure rule (its free voices; the budget when absent), and
 * `recent` and `busy` read the strum gate (`audioStrumGate.js`).
 * @param {import('#utils/audioEvents.js').SoundEvent[]} events
 * @param {{ cell?: number, dt?: number, threshold?: number,
 *   budget?: import('#utils/audioVoices.js').Budget,
 *   free?: { events?: number, collisions?: number },
 *   recent?: (key: string) => number, busy?: (key: string) => boolean,
 *   proximity?: (e: import('#utils/audioEvents.js').SoundEvent) => number }} [opts]
 * @returns {{ bins: Bin[], plays: Play[] }}
 */
export function aggregate(events, opts = {}) {
  const cell = opts.cell > 0 ? opts.cell : 1;
  const dt = opts.dt > 0 ? opts.dt : DEFAULT_DT;
  const threshold = opts.threshold ?? AGG_RATE;
  const budgets = budgetsOf(opts.budget);
  const left = { ...budgets };
  const free = budgetsOf(opts.free ?? budgets);
  const room = {
    events: Math.min(free.events, budgets.events),
    collisions: Math.min(free.collisions, budgets.collisions),
  };
  /** @type {Map<string, Bin>} */
  const byKey = new Map();
  /** @type {Map<object, number>} */
  const near = new Map();
  for (const e of events) {
    const key = binKey(e, cell);
    let bin = byKey.get(key);
    if (!bin) {
      const zero = { count: 0, rate: 0, energy: 0, proximity: 0, x: 0, y: 0, z: 0 };
      bin = { key, bus: busOf(e), events: [], ...zero, mode: 'notes' };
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
  const bins = [...byKey.values()];
  for (const bin of bins) {
    const { count } = bin;
    bin.rate = count / dt;
    [bin.x, bin.y, bin.z] = [bin.x / count, bin.y / count, bin.z / count];
    if (opts.busy?.(bin.key)) bin.mode = 'joined';
    else if (count >= AGG_MIN && bin.rate >= threshold) bin.mode = 'rate';
  }
  relievePressure(bins, room, opts);
  /** @type {Play[]} */
  const plays = [];
  for (const bin of bins) {
    const { bus, mode } = bin;
    if (mode === 'rate' || mode === 'pressure') {
      const { energy, proximity } = bin;
      plays.push({ kind: 'strum', bus, energy, proximity, bin, priority: 0 });
    } else if (mode === 'notes') {
      for (const e of bin.events) {
        const proximity = near.get(e);
        plays.push({ kind: 'note', bus, energy: e.energy, proximity, event: e, bin, priority: 0 });
      }
    }
  }
  for (const p of plays) p.priority = voicePriority(p);
  // Array#sort is stable: equal priorities keep the event order. Each submix is cut on its own.
  plays.sort((a, b) => b.priority - a.priority);
  return { bins, plays: plays.filter((p) => left[p.bus]-- > 0) };
}
