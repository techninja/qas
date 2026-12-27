/**
 * The transmutation sound's inputs (subatomic-expansion task 13.13; Req
 * 38.1, 38.4, 39.1, 39.7; design Components 21, 22, D23). Pure: the
 * Snapshot difference and the Decay_Events of the atoms, with the gesture
 * plan (`audioTransmutePlan.js`, the fold into the Transmutation_Band and the
 * strum beyond four) re-exported. The pairing of the two is
 * `audioTransmutePair.js`, and the reader over the engine
 * `audioTransmuteAudio.js`.
 *
 * - The difference (`transmutations`): the per-atom (id, z, n) of two
 *   consecutive mirrored Snapshots (the v2 composition block); one change
 *   for each id in both whose (z, n) differs. An id in only one (a born or
 *   an erased atom) gives nothing (Req 39.7). Decays, captures, breakups and
 *   Composition_API operations all reach this one path, and a Snapshot the
 *   page skipped merges its steps into one change.
 * - The decays (`atomDecays`): the delivery's Decay_Events of an atom (a
 *   page id). A free neutron's decay (slot −1, its particle id in
 *   `parent_particle`) has no atom and gives none: its proton and electron
 *   are Radiation_Voices (Req 38.4).
 * @module utils/audioTransmute
 */
import { ATOM_F, ATOM_STRIDE, COMP_F, COMP_STRIDE } from '#sim/simProtocolLayout.js';
import { DECAY_COLUMNS, DECAY_STRIDE } from '#sim/simCoreDecayCmds.js';

export * from '#utils/audioTransmutePlan.js';

/** Frames between a Decay_Event and its atom's change that still pair (design Component 22). */
export const PAIR_FRAMES = 6;
/** Audio time (s) a change waits for its decay's delivery, and a decay for its change. */
export const CHANGE_HOLD_S = 0.05;
export const DECAY_HOLD_S = 0.25;

/** The Decay_Event columns read here (`DECAY_COLUMNS`). */
const COLUMNS = ['frame', 'slot', 'z0', 'n0', 'z1', 'n1', 'mode', 'flags', 'parent_particle'];
const C = Object.freeze(Object.fromEntries(COLUMNS.map((k) => [k, DECAY_COLUMNS.indexOf(k)])));

/**
 * @typedef {{ z: number, n: number, pos: number[] }} Comp
 * @typedef {{ id: number, z0: number, n0: number, z1: number, n1: number,
 *   pos: number[] | null }} Change
 * @typedef {{ id: number, frame: number, mode: number, z0: number, n0: number, z1: number,
 *   n1: number, flags: number }} Decay
 */

/**
 * The per-atom composition and position of a Snapshot by atom id; empty for
 * a Snapshot without the composition block.
 * @param {any} snap @returns {Map<number, Comp>}
 */
export function compositions(snap) {
  /** @type {Map<number, Comp>} */
  const out = new Map();
  const [a, c] = [snap?.atoms, snap?.comp];
  for (let k = 0; a && c && k < (snap.nAtoms ?? 0); k++) {
    const [o, q] = [k * ATOM_STRIDE, k * COMP_STRIDE];
    const pos = [a[o + ATOM_F.X], a[o + ATOM_F.X + 1], a[o + ATOM_F.X + 2]];
    out.set(a[o + ATOM_F.ID], { z: c[q + COMP_F.Z], n: c[q + COMP_F.N], pos });
  }
  return out;
}

/**
 * The atoms whose (z, n) changed from `prev` to `next`, in `next`'s order.
 * @param {Map<number, Comp>} prev @param {Map<number, Comp>} next @returns {Change[]}
 */
export function transmutations(prev, next) {
  /** @type {Change[]} */
  const out = [];
  for (const [id, b] of next) {
    const a = prev.get(id);
    if (a && (a.z !== b.z || a.n !== b.n)) out.push({ id, z0: a.z, n0: a.n, z1: b.z, n1: b.n, pos: b.pos }); // prettier-ignore
  }
  return out;
}

/**
 * The decays of change `c`, seen at `frame`, among its atom's waiting
 * `list`: those within PAIR_FRAMES frames that chain from its old (z, n),
 * or else the last that ends at its new (z, n). So a decay that starts
 * where a Composition_API change ended belongs to the next change.
 * @template {Decay} D @param {Change} c @param {number} frame @param {D[]} list @returns {D[]}
 */
export function decaysOf(c, frame, list) {
  const win = list.filter((e) => Math.abs(e.frame - frame) <= PAIR_FRAMES);
  const chain = [];
  let [z, n] = [c.z0, c.n0];
  for (const e of win) {
    if (e.z0 !== z || e.n0 !== n) continue;
    chain.push(e);
    [z, n] = [e.z1, e.n1];
  }
  return chain.length ? chain : win.filter((e) => e.z1 === c.z1 && e.n1 === c.n1).slice(-1);
}

/**
 * Whether decay `e` is a step of change `s` (sounded at `s.frame`): within
 * PAIR_FRAMES frames, from its old (z, n) or to its new.
 * @param {(Change & { frame: number }) | undefined} s @param {Decay} e
 */
export const partOfChange = (s, e) =>
  !!s &&
  Math.abs(e.frame - s.frame) <= PAIR_FRAMES &&
  ((e.z0 === s.z0 && e.n0 === s.n0) || (e.z1 === s.z1 && e.n1 === s.n1));

/**
 * The Decay_Events of atoms in a Radiation_Delivery, in order: none for a
 * free particle's decay or a row without a page id.
 * @param {{ decayEvents?: ArrayLike<number> | null, nDecay?: number } | null | undefined} d
 * @returns {Decay[]}
 */
export function atomDecays(d) {
  const r = d?.decayEvents;
  const n = r ? Math.min(d?.nDecay ?? 0, Math.floor(r.length / DECAY_STRIDE)) : 0;
  /** @type {Decay[]} */
  const out = [];
  for (let i = 0; i < n; i++) {
    const o = i * DECAY_STRIDE;
    const [id, parent] = [r[o + C.slot], r[o + C.parent_particle]];
    if (!(id >= 0) || parent >= 0) continue;
    const [z0, n0, z1, n1] = [r[o + C.z0], r[o + C.n0], r[o + C.z1], r[o + C.n1]];
    out.push({ id, frame: r[o + C.frame], mode: r[o + C.mode], z0, n0, z1, n1, flags: r[o + C.flags] }); // prettier-ignore
  }
  return out;
}
