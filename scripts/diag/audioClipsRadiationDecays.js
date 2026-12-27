/**
 * The decay-motifs and transmutations review clips (subatomic-expansion task
 * 13.16; Req 40.3; design Components 21, 22): hand-built Decay_Events and
 * Snapshots for the radiation clip renderer (`audioClipsRadiationRender.js`),
 * as `audioTransmuteKit.js` builds them, so no kernel runs. Pure.
 *
 * Each atom has its own id and sits at the kit's default point. A step at
 * audio time `at` and kernel frame `frame` carries the delivery's Decay_Event
 * rows (`decays`, the kit's `decayRow` columns) and the mirrored Snapshot's
 * atoms after the change (`atoms`, `[id, z, n]`). The renderer reads the
 * delivery before the Snapshot, as the page does (the worker posts the
 * delivery, the page mirrors the Snapshot on its next display frame), so a
 * decay waits for its change and the two sound as one gesture; a
 * Composition_API change with no Decay_Event is released by the delivery of
 * its frame. The first step is the Snapshot the next is compared with.
 *
 * - decay-motifs: one nuclide per mode, MOTIF_GAP s apart: ²¹⁰Po α, ³H β⁻,
 *   ²²Na β⁺, ¹²⁸I EC, ²⁴ᵐNa IT, ⁵He n by breakup, ⁹Li β⁻n (two Decay_Events:
 *   the flick, then the grace, then one glide), and ⁵Li p by breakup, so the
 *   proton's downward flick sounds too.
 * - transmutations: a Lift (¹²⁷I + p → ¹²⁸Xe), a Settle (²¹⁰Po α → ²⁰⁶Pb), an
 *   Isotope_Grace_Note (¹²⁷I + n → ¹²⁸I), a period crossing (Ne + p → Na), the
 *   ²⁹⁴Og α chain to ²⁸²Cn on one atom, and a burst of 12 changes in one
 *   Snapshot, to hear the strum.
 * @module scripts/diag/audioClipsRadiationDecays
 */
import { DECAY_MODES } from '#sim/simCoreDecayCmds.js';

/** The first change (s), seconds between two motifs, and between the Og chain's steps. */
export const DECAY_LEAD = 0.25;
export const MOTIF_GAP = 1;
export const CHAIN_GAP = 0.6;
/** Kernel frames a second (`simWorkerLoop.js` BASE_RATE). */
const FPS = 60;

const mode = (/** @type {string} */ name) => DECAY_MODES.indexOf(name);

/**
 * One event: `what` for the report, and per atom its Decay_Event chain
 * (`rows`, `[mode name, z1, n1]` each, from the atom's current (z, n)) or,
 * with no Decay_Event, its new composition `to`.
 * @typedef {{ what: string, gap: number,
 *   changes: { atom: string, rows?: [string, number, number][], to?: [number, number] }[] }} Event
 */

/** @param {string} atom @param {[string, number, number][]} rows */
const decay = (atom, ...rows) => ({ atom, rows });
/** @param {string} atom @param {number} z @param {number} n */
const op = (atom, z, n) => ({ atom, to: /** @type {[number, number]} */ ([z, n]) });

/** decay-motifs: the atoms' first compositions, and the events. */
const MOTIF_ATOMS = { Po: [84, 126], H: [1, 2], Na: [11, 11], I: [53, 75], Nam: [11, 13], He: [2, 3], Li9: [3, 6], Li5: [3, 2] }; // prettier-ignore
/** @type {Event[]} */
const MOTIF_EVENTS = [
  { what: '²¹⁰Po α', gap: 0, changes: [decay('Po', ['alpha', 82, 124])] },
  { what: '³H β⁻', gap: MOTIF_GAP, changes: [decay('H', ['beta-', 2, 1])] },
  { what: '²²Na β⁺', gap: MOTIF_GAP, changes: [decay('Na', ['beta+', 10, 12])] },
  { what: '¹²⁸I EC', gap: MOTIF_GAP, changes: [decay('I', ['EC', 52, 76])] },
  { what: '²⁴ᵐNa IT', gap: MOTIF_GAP, changes: [decay('Nam', ['gamma', 11, 13])] },
  { what: '⁵He n (breakup)', gap: MOTIF_GAP, changes: [decay('He', ['n', 2, 2])] },
  { what: '⁹Li β⁻n', gap: MOTIF_GAP, changes: [decay('Li9', ['beta-', 4, 5], ['n', 4, 4])] },
  { what: '⁵Li p (breakup)', gap: MOTIF_GAP, changes: [decay('Li5', ['p', 2, 2])] },
];

/** transmutations: the burst's twelve +p changes, from C to Fe. */
const BURST = [[6, 6], [7, 7], [8, 8], [11, 12], [12, 12], [13, 14], [14, 14], [15, 16], [16, 16], [17, 18], [19, 20], [26, 30]]; // prettier-ignore
const TRANSMUTE_ATOMS = {
  ...{ Xe: [53, 74], Po: [84, 126], I: [53, 74], Ne: [10, 10], Og: [118, 176] },
  ...Object.fromEntries(BURST.map((c, k) => [`b${k}`, c])),
};
/** @type {Event[]} */
const TRANSMUTE_EVENTS = [
  { what: '¹²⁷I + p → ¹²⁸Xe (Lift)', gap: 0, changes: [op('Xe', 54, 74)] },
  { what: '²¹⁰Po α → ²⁰⁶Pb (Settle)', gap: MOTIF_GAP, changes: [decay('Po', ['alpha', 82, 124])] },
  { what: '¹²⁷I + n → ¹²⁸I (Isotope_Grace_Note)', gap: MOTIF_GAP, changes: [op('I', 53, 75)] },
  { what: 'Ne + p → Na (period crossing)', gap: MOTIF_GAP, changes: [op('Ne', 11, 10)] },
  { what: '²⁹⁴Og α → ²⁹⁰Lv', gap: MOTIF_GAP, changes: [decay('Og', ['alpha', 116, 174])] },
  { what: '²⁹⁰Lv α → ²⁸⁶Fl', gap: CHAIN_GAP, changes: [decay('Og', ['alpha', 114, 172])] },
  { what: '²⁸⁶Fl α → ²⁸²Cn', gap: CHAIN_GAP, changes: [decay('Og', ['alpha', 112, 170])] },
  { what: 'a burst of 12 (+p, C … Fe)', gap: 1.3, changes: BURST.map(([z, n], k) => op(`b${k}`, z + 1, n)) }, // prettier-ignore
];

/**
 * The steps of `events` over `start` compositions: the first Snapshot at
 * time 0, then one step per event, and the marks (`{ at, what }`).
 * @param {Record<string, number[]>} start @param {Event[]} events
 */
function timeline(start, events) {
  const names = Object.keys(start);
  const comp = new Map(names.map((k) => [k, [...start[k]]]));
  const idOf = (/** @type {string} */ k) => names.indexOf(k) + 1;
  const atoms = () => names.map((k) => [idOf(k), .../** @type {number[]} */ (comp.get(k))]);
  const steps = [{ at: 0, frame: 1, atoms: atoms() }];
  const marks = [];
  let at = DECAY_LEAD;
  for (const e of events) {
    at += e.gap;
    const frame = 1 + Math.round(at * FPS);
    const decays = [];
    for (const c of e.changes) {
      const now = /** @type {number[]} */ (comp.get(c.atom));
      for (const [name, z1, n1] of c.rows ?? []) {
        const [z0, n0] = now;
        decays.push({ slot: idOf(c.atom), z0, n0, z1, n1, mode: mode(name) });
        [now[0], now[1]] = [z1, n1];
      }
      if (c.to) [now[0], now[1]] = c.to;
    }
    steps.push({ at, frame, decays, atoms: atoms() });
    marks.push({ at: Math.round(at * 1000) / 1000, what: e.what });
  }
  return { steps, marks, last: at };
}

/** The decay-motifs clip's steps, marks and length (s, to the last gesture's end). */
export function motifSteps() {
  const t = timeline(MOTIF_ATOMS, MOTIF_EVENTS);
  return { steps: t.steps, marks: t.marks, seconds: t.last + MOTIF_GAP };
}

/** The transmutations clip's steps, marks and length (s). */
export function transmuteSteps() {
  const t = timeline(TRANSMUTE_ATOMS, TRANSMUTE_EVENTS);
  return { steps: t.steps, marks: t.marks, seconds: t.last + MOTIF_GAP };
}
