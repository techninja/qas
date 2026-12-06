/**
 * Collision events from Snapshots (design §26, revising §12; Req 23.4, 23.6,
 * 33.17, 33.18): a click needs a Contact_Partner. Bonded atoms are grouped
 * into fragments by the newest Snapshot's bonds, so the internal forces of a
 * bond cancel and a vibrating molecule does not click. Each fragment's
 * centre-of-mass velocity change Δv between the last two Snapshots is its
 * kick; a click is two kicked fragments (each |Δv| ≥ COLLISION_DV) in
 * contact (`audioEventsContact.js`, from the van der Waals σ) whose kicks
 * point oppositely along their separation axis, the impulses they exchange.
 * A thermostat kick on an isolated atom or a Trap's pull with no partner
 * has no Contact_Partner and makes no click, and each fragment joins at most
 * one click a frame (its closest qualifying partner). Fragments that changed
 * this frame (an atom in a bond event) or that hold an atom the previous
 * Snapshot did not have are skipped.
 * @module utils/audioEventsHit
 */
import { ATOM_STRIDE, ATOM_F, BOND_STRIDE } from '#sim/simProtocolLayout.js';
import { speciesWavenumber } from '#utils/audioPitch.js';
import { CONTACT_K, contactPairs } from '#utils/audioEventsContact.js';

export { CONTACT_K, contactDistance, sigmaOf } from '#utils/audioEventsContact.js';

/** Smallest centre-of-mass velocity change (pm/fs, 1000 m/s) of each partner in a collision. */
export const COLLISION_DV = 1;
/** Accumulator fields per fragment: mass, Σm·Δv (3). */
const F = 4;

/**
 * The velocities of a Snapshot, copied out of its (shared) buffer.
 * @param {import('#sim/simProtocolDecode.js').Snapshot} snap
 * @param {Map<number, number>} index  atom id → record index
 * @returns {{ index: Map<number, number>, vel: Float64Array }}
 */
export function velocities(snap, index) {
  const vel = new Float64Array(snap.nAtoms * 3);
  for (let k = 0; k < snap.nAtoms; k++) {
    const o = k * ATOM_STRIDE + ATOM_F.VX;
    vel.set(snap.atoms.subarray(o, o + 3), k * 3);
  }
  return { index, vel };
}

/**
 * Union-find roots of the atoms over the Snapshot's bonds.
 * @param {import('#sim/simProtocolDecode.js').Snapshot} snap
 * @param {Map<number, number>} index
 */
function fragmentRoots(snap, index) {
  const parent = new Int32Array(snap.nAtoms).map((_, i) => i);
  /** @param {number} i */
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  for (let b = 0; b < snap.nBonds; b++) {
    const ka = index.get(snap.bonds[b * BOND_STRIDE]);
    const kb = index.get(snap.bonds[b * BOND_STRIDE + 1]);
    if (ka !== undefined && kb !== undefined) parent[find(ka)] = find(kb);
  }
  for (let i = 0; i < parent.length; i++) parent[i] = find(i);
  return parent;
}

/**
 * Each fragment's mass and centre-of-mass Δv (by root), and which are
 * skipped (`bad`) or kicked (|Δv| ≥ dvMin).
 * @param {import('#sim/simProtocolDecode.js').Snapshot} snap
 * @param {Map<number, number>} index
 * @param {{ index: Map<number, number>, vel: Float64Array }} prev
 * @param {Set<number>} skip
 * @param {number} dvMin
 */
function fragmentKicks(snap, index, prev, skip, dvMin) {
  const n = snap.nAtoms;
  const A = snap.atoms;
  const root = fragmentRoots(snap, index);
  const acc = new Float64Array(n * F);
  const bad = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    const o = k * ATOM_STRIDE;
    const g = root[k] * F;
    const p = prev.index.get(A[o + ATOM_F.ID]);
    const m = A[o + ATOM_F.MASS];
    if (p === undefined || skip.has(A[o + ATOM_F.ID]) || !(m > 0)) bad[root[k]] = 1;
    if (bad[root[k]]) continue;
    acc[g] += m;
    for (let d = 0; d < 3; d++) acc[g + 1 + d] += m * (A[o + ATOM_F.VX + d] - prev.vel[p * 3 + d]);
  }
  /** Δv of fragment root r. @param {number} r */
  const dv = (r) => [1, 2, 3].map((d) => acc[r * F + d] / acc[r * F]);
  const kicked = new Uint8Array(n);
  for (let r = 0; r < n; r++)
    if (root[r] === r && !bad[r] && Math.hypot(...dv(r)) >= dvMin) kicked[r] = 1;
  return { root, kicked, dv, mass: (/** @type {number} */ r) => acc[r * F] };
}

/** @param {number[]} u @param {number[]} v */
const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];

/**
 * The frame's collision events, one per Contact_Partner pair: at the contact
 * point, `ids` the two fragment roots, `speed` the mean of the two kicks
 * along the separation axis (pm/fs), `energy` ½·M·u² summed over both
 * (kJ/mol), and `wn` the reference-spring wavenumber of the pair's mass.
 * @param {import('#sim/simProtocolDecode.js').Snapshot} snap
 * @param {Map<number, number>} index  atom id → record index in `snap`
 * @param {{ index: Map<number, number>, vel: Float64Array }} prev  the previous velocities
 * @param {Set<number>} [skip]  ids whose fragment is skipped (atoms in bond events)
 * @param {number} [dvMin]
 * @param {number} [contactK]  the contact distance over the mixed σ
 * @returns {import('#utils/audioEvents.js').SoundEvent[]}
 */
export function collisionEvents(
  snap,
  index,
  prev,
  skip = new Set(),
  dvMin = COLLISION_DV,
  contactK = CONTACT_K,
) {
  const { root, kicked, dv, mass } = fragmentKicks(snap, index, prev, skip, dvMin);
  const used = new Uint8Array(snap.nAtoms);
  const id = (/** @type {number} */ r) => snap.atoms[r * ATOM_STRIDE + ATOM_F.ID];
  const out = [];
  for (const c of contactPairs(snap, root, kicked, contactK)) {
    const [ra, rb] = [root[c.a], root[c.b]];
    const [ua, ub] = [dot(dv(ra), c.n), dot(dv(rb), c.n)];
    if (used[ra] || used[rb] || !(ua * ub < 0)) continue;
    used[ra] = used[rb] = 1;
    const [ma, mb] = [mass(ra), mass(rb)];
    out.push({
      kind: /** @type {const} */ ('collision'),
      ids: [id(ra), id(rb)],
      x: c.x,
      y: c.y,
      z: c.z,
      speed: (Math.abs(ua) + Math.abs(ub)) / 2,
      energy: 0.5 * (ma * ua * ua + mb * ub * ub), // kJ/mol: u·(pm/fs)² = 1 kJ/mol
      wn: speciesWavenumber(ma + mb),
    });
  }
  return out;
}
