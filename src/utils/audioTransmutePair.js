/**
 * The pairing of Decay_Events with the Snapshot changes (subatomic-expansion
 * task 13.13; Req 38.1, 38.3; design Component 22, D23). Pure: each call
 * takes a Radiation_Delivery or a mirrored Snapshot (`audioTransmute.js`
 * reads them) with the audio time, and returns the gestures now ready.
 *
 * - A Decay_Event and a change of the same atom within PAIR_FRAMES frames
 *   are one gesture, its motif first, when the decays chain from the
 *   change's old (z, n) (or one ends at its new); up to MAX_ONSETS events
 *   chain their onsets. A decay's frame is its delivery's (the publish
 *   frame, which is the frame of the Snapshot that first shows the change),
 *   so a fast run with several frames per publish still pairs; the row's own
 *   frame stands in without one.
 * - The delivery and the Snapshot reach the page in either order, so each
 *   waits for the other. A change waits until a delivery of its frame or
 *   later has come (every frame's events arrive in order, none skipped), or
 *   for CHANGE_HOLD_S (a Composition_API operation or a capture brings no
 *   Decay_Event). A decay waits until its change shows, or for PAIR_FRAMES
 *   frames or DECAY_HOLD_S, then its motif sounds alone (an erased atom).
 * - A silent delivery (the page's first after an enable, a load or a
 *   reset) sounds nothing: its decays and the changes they pair with are
 *   absorbed. The other waits are kept, so a scene whose first delivery
 *   comes late loses no Composition_API change.
 * - An IT changes nothing and sounds at once. A decay whose change already
 *   sounded (a delivery later than the hold) is absorbed, so the change
 *   sounds once. A held change sounds before the atom's next change is
 *   held, so two changes in two Snapshots are two gestures, in order (the
 *   steps of a Snapshot the page skipped arrive as one change, one gesture).
 * @module utils/audioTransmutePair
 */
import { IT_MODE, MAX_ONSETS } from '#utils/audioDecayMotif.js';
import { CHANGE_HOLD_S, DECAY_HOLD_S, PAIR_FRAMES } from '#utils/audioTransmute.js';
import { atomDecays, compositions, decaysOf, partOfChange } from '#utils/audioTransmute.js';
import { transmutations } from '#utils/audioTransmute.js';

/**
 * @typedef {import('#utils/audioTransmute.js').Change} Change
 * @typedef {import('#utils/audioTransmute.js').Decay} Decay
 * @typedef {Change & { decays: Decay[] }} Ready
 */

/** The pairing state; each call returns the gestures now ready (`gesturePlan` inputs). */
export function createTransmutePairing() {
  /** @type {Map<number, import('#utils/audioTransmute.js').Comp>} the newest Snapshot's atoms */
  let atoms = new Map();
  let [seen, lastFrame] = [false, -Infinity];
  /** @type {Map<number, (Decay & { at: number, pos: number[] | null, silent: boolean })[]>} decays awaiting their change */
  const decays = new Map();
  /** @type {Map<number, { change: Change, frame: number, at: number }>} changes awaiting a decay */
  const held = new Map();
  /** @type {Map<number, Change & { frame: number }>} each atom's last sounded change */
  const sounded = new Map();
  const posOf = (/** @type {number} */ id) => atoms.get(id)?.pos ?? null;
  /** Keep `rest` as atom `id`'s waiting decays. @param {number} id @param {any[]} rest */
  const keep = (id, rest) => (rest.length ? decays.set(id, rest) : decays.delete(id));
  /** @param {Ready[]} out @param {Change} c @param {number} frame @param {Decay[]} list */
  function sound(out, c, frame, list) {
    out.push({ ...c, decays: list.slice(0, MAX_ONSETS) });
    sounded.set(c.id, { ...c, frame });
  }
  /** Whether `e` belongs to a change that already sounded. @param {Decay} e */
  const absorbed = (e) => partOfChange(sounded.get(e.id), e);
  /** Pair the held changes with their decays; release those no decay can still reach. @param {Ready[]} out */
  function match(out) {
    for (const [id, h] of held)
      if (decaysOf(h.change, h.frame, decays.get(id) ?? []).length || lastFrame >= h.frame) release(out, id, h); // prettier-ignore
  }
  /** Sound held change `h` of atom `id` with its decays. @param {Ready[]} out @param {number} id @param {{ change: Change, frame: number }} h */
  function release(out, id, h) {
    const list = decays.get(id) ?? [];
    const near = decaysOf(h.change, h.frame, list);
    sound(near.some((e) => e.silent) ? [] : out, h.change, h.frame, near);
    held.delete(id);
    keep(id, list.filter((e) => !near.includes(e))); // prettier-ignore
  }
  /** Release what waited too long. @param {Ready[]} out @param {number} now @param {number} [frame] */
  function expire(out, now, frame = -Infinity) {
    for (const [id, h] of held) if (now - h.at >= CHANGE_HOLD_S) release(out, id, h);
    for (const [id, list] of decays) {
      const old = list.filter((e) => frame > e.frame + PAIR_FRAMES || now - e.at >= DECAY_HOLD_S);
      if (!old.length) continue;
      const { z0, n0, pos } = old[0];
      const alone = old.filter((e) => !e.silent).slice(0, MAX_ONSETS);
      if (alone.length) out.push({ id, z0, n0, z1: z0, n1: n0, pos: posOf(id) ?? pos, decays: alone }); // prettier-ignore
      keep(id, list.filter((e) => !old.includes(e))); // prettier-ignore
    }
  }
  /**
   * Run `fn`, then pair and release at `now` (and Snapshot `frame`).
   * @param {(out: Ready[]) => void} fn @param {number} now @param {number} [frame]
   */
  function step(fn, now, frame = -Infinity) {
    /** @type {Ready[]} */
    const out = [];
    fn(out);
    match(out);
    expire(out, now, frame);
    return out;
  }
  return {
    /**
     * Read a Radiation_Delivery's Decay_Events at audio time `now`. A
     * `silent` delivery (the first after an enable, a load or a reset)
     * sounds nothing: its decays, and the changes they pair with, are absorbed.
     * @param {any} d @param {number} now @param {boolean} [silent]
     */
    deliver: (d, now, silent = false) =>
      step((out) => {
        const own = Number.isFinite(d?.frame) ? d.frame : NaN;
        for (const row of atomDecays(d)) {
          const e = { ...row, frame: Number.isNaN(own) ? row.frame : own };
          const [{ id, z0, n0 }, pos] = [e, posOf(row.id)];
          lastFrame = Math.max(lastFrame, e.frame);
          const it = e.mode === IT_MODE;
          if (it && !silent) out.push({ id, z0, n0, z1: z0, n1: n0, pos, decays: [e] });
          else if (!it && !absorbed(e)) decays.set(id, [...(decays.get(id) ?? []), { ...e, at: now, pos, silent }]); // prettier-ignore
        }
        if (!Number.isNaN(own)) lastFrame = Math.max(lastFrame, own);
      }, now),
    /** Read a mirrored Snapshot at audio time `now`. @param {any} snap @param {number} now */
    snapshot(snap, now) {
      const [next, frame] = [compositions(snap), Number.isFinite(snap?.frame) ? snap.frame : 0];
      const changes = seen ? transmutations(atoms, next) : [];
      [atoms, seen] = [next, true];
      return step(
        (out) => {
          for (const c of changes) {
            const h = held.get(c.id);
            if (h) release(out, c.id, h); // an earlier change of the atom sounds first, as its own
            held.set(c.id, { change: c, frame, at: now });
          }
        },
        now,
        frame,
      );
    },
    /** Release what waited too long by audio time `now`. @param {number} now */
    flush: (now) => step(() => {}, now),
    /** Whether a change or a decay waits. */
    pending: () => held.size + decays.size > 0,
    /** Forget everything: the previous Snapshot, the waits and the sounded changes. */
    reset() {
      [atoms, seen, lastFrame] = [new Map(), false, -Infinity];
      for (const m of [decays, held, sounded]) m.clear();
    },
  };
}
