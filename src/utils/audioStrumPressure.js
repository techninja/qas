/**
 * The budget-pressure rule of Event_Aggregation (design §26, Req 33.9): when
 * a frame's plays on one submix would exceed the voices it has free, the
 * densest bins become strums first, so a dense burst (knallgas ignition)
 * aggregates into a few rolls instead of holding every note voice.
 *
 * A bin's density is its events this frame plus its key's events over the
 * last STRUM_WINDOW (`audioStrumGate.js` `recent`), so a cell whose notes
 * are still sounding is denser than a quiet one. The `notes` bins of at
 * least AGG_MIN by that density are taken densest first (then by this
 * frame's count, then by energy, then in bin order) while the demand exceeds
 * the room, and each becomes one strum: one voice for all its events. A
 * lone event in a quiet cell is never promoted. Pure.
 * @module utils/audioStrumPressure
 */

/**
 * Fewest events a strum aggregates: in the frame for the rate test, in the
 * frame plus the recent window for the pressure rule.
 */
export const AGG_MIN = 2;

/**
 * The voices one bin asks for: each event in `notes` mode, one for a strum
 * (`rate` or `pressure`), none while it joins a sounding strum (`joined`).
 * @param {{ mode: string, count: number }} bin
 */
export const demandOf = (bin) => (bin.mode === 'notes' ? bin.count : bin.mode === 'joined' ? 0 : 1);

/**
 * Relieve budget pressure in place: promote the densest `notes` bins of
 * each submix to `pressure` strums until its demand fits `room` or no bin
 * left is dense enough.
 * @param {import('#utils/audioEventsBin.js').Bin[]} bins
 * @param {Readonly<Record<string, number>>} room  free voices per submix
 * @param {{ recent?: (key: string) => number }} [gate]
 */
export function relievePressure(bins, room, gate = {}) {
  const recent = (/** @type {string} */ k) => Math.max(0, gate.recent?.(k) || 0);
  for (const bus of /** @type {const} */ (['events', 'collisions'])) {
    const mine = bins.filter((b) => b.bus === bus);
    let demand = mine.reduce((s, b) => s + demandOf(b), 0);
    const cap = room[bus] ?? Infinity;
    if (demand <= cap) continue;
    const dense = mine
      .filter((b) => b.mode === 'notes')
      .map((b) => ({ b, d: b.count + recent(b.key) }))
      .filter(({ d }) => d >= AGG_MIN)
      .sort((p, q) => q.d - p.d || q.b.count - p.b.count || q.b.energy - p.b.energy);
    for (const { b } of dense) {
      if (demand <= cap) break;
      b.mode = 'pressure';
      demand -= b.count - 1;
    }
  }
}
