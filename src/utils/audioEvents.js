/**
 * Snapshot event extraction (design §12, Req 23.3, 23.4, 23.6, 23.8): each
 * frame reads the Snapshot's bond-event records (`EVENT_STRIDE`: id_a, id_b,
 * kind ±1) and derives collisions from the opposing centre-of-mass velocity
 * changes of Contact_Partners since the previous Snapshot (`audioEventsHit.js`,
 * design §26). It reads Snapshots only and calls no Physics_Kernel function.
 *
 * The formed/broken counters come from the Snapshot header, which the worker
 * keeps exact even when it drops event records past MAX_EVENTS; the reader
 * reports them unchanged, with the exact per-frame step and the number of
 * events the records missed. Event_Aggregation (`audioEventsBin.js`) and the
 * reaction cue (`audioEventsCue.js`) are re-exported from here.
 * @module utils/audioEvents
 */
import { ATOM_STRIDE, ATOM_F, BOND_STRIDE, EVENT_STRIDE } from '#sim/simProtocolLayout.js';
import { mic } from '#sim/renderCull.js';
import { OBS } from '#sim/wasmBridgeViews.js';
import { bondWavenumber } from '#utils/audioPitch.js';
import { collisionEvents, velocities } from '#utils/audioEventsHit.js';
import { netBondHeat } from '#utils/audioEventsCue.js';

export { AGG_RATE, BINS_ACROSS, aggregate, binKey } from '#utils/audioEventsBin.js';
export {
  BURST_HEAT,
  BURST_PE_DROP,
  PE_SPIKE_K,
  createCueGate,
  isBurst,
  netBondHeat,
} from '#utils/audioEventsCue.js';
export { COLLISION_DV, CONTACT_K, collisionEvents } from '#utils/audioEventsHit.js';

/**
 * One sound event: a bond formed or broken, or a collision. Position in pm,
 * energy in kJ/mol (the bond De, or ½·M·u² of the impact), `wn` the
 * vibrational wavenumber (cm⁻¹) that sets the pitch, and for a collision the
 * impact speed (the partners' mean kick u along their axis) in pm/fs.
 * @typedef {{ kind: 'formed' | 'broken' | 'collision', ids: number[], x: number, y: number,
 *   z: number, energy: number, wn: number, speed?: number }} SoundEvent
 */

/** Morse parameters for a bond seen in neither Snapshot ([De kJ/mol, α Å⁻¹]). */
export const FALLBACK_BOND = Object.freeze([310, 1.8]);
/** Weight of each new |ΔPE| in the running typical step (`noise`) the burst test reads. */
export const PE_NOISE_RATE = 0.1;

/** @param {number} a @param {number} b */
const pairKey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);

/** Atom id → record index. @param {import('#sim/simProtocolDecode.js').Snapshot} snap */
export function atomIndex(snap) {
  const index = new Map();
  for (let k = 0; k < snap.nAtoms; k++) index.set(snap.atoms[k * ATOM_STRIDE + ATOM_F.ID], k);
  return index;
}

/** Bond pair key → [De, α]. @param {import('#sim/simProtocolDecode.js').Snapshot} snap */
function bondParams(snap) {
  const map = new Map();
  const B = snap.bonds;
  for (let b = 0; b < snap.nBonds; b++) {
    const o = b * BOND_STRIDE;
    map.set(pairKey(B[o], B[o + 1]), [B[o + 2], B[o + 4]]);
  }
  return map;
}

/**
 * The frame's bond events, with their position (the minimum-image midpoint
 * a + mic(b − a)/2, so a bond across the periodic boundary sounds beside its
 * atoms, Req 33.21), energy
 * (De, from the newest Snapshot for a formed bond and the previous one for a
 * broken bond) and wavenumber. Records naming an atom not in the Snapshot
 * are skipped.
 * @param {import('#sim/simProtocolDecode.js').Snapshot} snap
 * @param {Map<number, number>} index
 * @param {Map<string, number[]>} now
 * @param {Map<string, number[]> | undefined} before
 * @returns {SoundEvent[]}
 */
export function bondEvents(snap, index, now, before) {
  const A = snap.atoms;
  const E = snap.events;
  const box = snap.box ?? [];
  const out = [];
  for (let e = 0; e < snap.nEvents; e++) {
    const [ia, ib, sign] = [E[e * EVENT_STRIDE], E[e * EVENT_STRIDE + 1], E[e * EVENT_STRIDE + 2]];
    const ka = index.get(ia);
    const kb = index.get(ib);
    if (ka === undefined || kb === undefined) continue;
    const kind = sign === 1 ? 'formed' : 'broken';
    const key = pairKey(ia, ib);
    const [first, second] = kind === 'formed' ? [now, before] : [before, now];
    const [De, alpha] = first?.get(key) ?? second?.get(key) ?? FALLBACK_BOND;
    const [oa, ob] = [ka * ATOM_STRIDE, kb * ATOM_STRIDE];
    const [x, y, z] = [0, 1, 2].map((d) => {
      const a = A[oa + ATOM_F.X + d];
      return a + mic(A[ob + ATOM_F.X + d] - a, box[d]) / 2;
    });
    const wn = bondWavenumber(De, alpha, A[oa + ATOM_F.MASS], A[ob + ATOM_F.MASS]);
    out.push({ kind, ids: [ia, ib], x, y, z, energy: De, wn });
  }
  return out;
}

/**
 * A per-frame reader. `read` takes each new Snapshot in order; collisions
 * and the potential-energy step `dPE` need the previous Snapshot of the same
 * epoch at an earlier frame (and, for the step, the same atom count and a
 * previous frame past 0). `noise` is the running mean |dPE| before this step.
 */
export function createEventReader() {
  /** @type {any} */
  let prev = null;
  return {
    /** Forget the previous Snapshot (audio off, or a new scene). */
    reset() {
      prev = null;
    },
    /** @param {import('#sim/simProtocolDecode.js').Snapshot} snap */
    read(snap) {
      const index = atomIndex(snap);
      const params = bondParams(snap);
      const pe = snap.obs[OBS.PE];
      const same = !!prev && prev.epoch === snap.epoch && snap.frame > prev.frame;
      const bonds = bondEvents(snap, index, params, same ? prev.params : undefined);
      const skip = new Set(bonds.flatMap((e) => e.ids));
      const collisions = same ? collisionEvents(snap, index, prev.vel, skip) : [];
      const dFormed = same ? snap.formed - prev.formed : null;
      const dBroken = same ? snap.broken - prev.broken : null;
      const dropped = same ? Math.max(0, dFormed + dBroken - snap.nEvents) : 0;
      // A frame-0 Snapshot's Observables are not computed yet (all zero).
      const peOk = same && prev.frame > 0 && snap.nAtoms === prev.nAtoms;
      const dPE = peOk && Number.isFinite(pe - prev.pe) ? pe - prev.pe : 0;
      const noise = same ? prev.noise : 0;
      prev = { epoch: snap.epoch, frame: snap.frame, formed: snap.formed, broken: snap.broken };
      const nextNoise = peOk ? noise + PE_NOISE_RATE * (Math.abs(dPE) - noise) : noise;
      Object.assign(prev, { pe, noise: nextNoise, nAtoms: snap.nAtoms, params });
      prev.vel = velocities(snap, index);
      const counters = { formed: snap.formed, broken: snap.broken, dFormed, dBroken, dropped };
      return { bonds, collisions, heat: netBondHeat(bonds), dPE, noise, counters };
    },
  };
}
