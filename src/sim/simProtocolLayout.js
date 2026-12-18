/**
 * Sim_Worker snapshot layout: header offsets, record strides, lengths
 * (split from simProtocol.js). Relative imports only (worker scope).
 *
 * Version 2 (subatomic-expansion task 1.11) appends blocks after the bond
 * events and changes nothing before them, so a version-1 snapshot is the
 * prefix of a version-2 one with the same counts. Order: header,
 * Observables, atoms, bonds, Transition_Pairs, events, then (v2)
 * compositions, Radiation_Particles, track vertices and Photon_Rays (the
 * last two since task 3.27, `simProtocolTracks.js`).
 * Version 3 (task 15.23, design Component 33) adds a 25th header float,
 * `H.BATH_T`, the kernel's Bath_Target, so every block starts one float
 * later; a reader takes the header length from `headerLen(version)`.
 * @module sim/simProtocolLayout
 */
import { RAY_STRIDE, TRACK_STRIDE } from './simProtocolTracks.js';

/** Header field offsets (float64 index). */
export const H = Object.freeze({
  EPOCH: 0,
  FRAME: 1,
  N_ATOMS: 2,
  N_BONDS: 3,
  N_TRANS: 4,
  BOX_W: 5,
  BOX_H: 6,
  BOX_D: 7,
  STEPS_PER_SEC: 8,
  FORMED: 9,
  BROKEN: 10,
  PAUSED: 11,
  REPORT_OFF: 12,
  REPORT_ON: 13,
  N_EVENTS: 14,
  SEQ: 15,
  SPEED: 16,
  ALIGN: 17,
  CMD_SEQ: 18,
  /** Track vertices (v2, task 3.27; the former unused `PAD`, 0 from an older writer). */
  N_TRACK_VERTS: 19,
  /** Layout version; 0 (never written by a version-1 writer) reads as 1. */
  VERSION: 20,
  /** Radiation_Particle records (v2; `get_particles`, subatomic task 3.5). */
  N_PARTICLES: 21,
  /**
   * 1 while the Subatomic_Layer is on (`wasm_get_subatomic`; v2, task 1.13),
   * else 0, which is also what a writer before task 1.13 leaves.
   */
  SUBATOMIC: 22,
  /** Photon_Rays (v2, task 3.27; 0 from an older writer). */
  N_PHOTON_RAYS: 23,
  /** The Bath_Target in K (`wasm_get_bath_temp`; v3, task 15.23); NaN without the getter. */
  BATH_T: 24,
});
/** Header floats of a version-3 snapshot. */
export const HEADER_LEN = 25;
/** Header floats of a version-1 or version-2 snapshot (no `H.BATH_T`). */
export const HEADER_LEN_V2 = 24;
/** Layout version the worker writes in `H.VERSION`. */
export const VERSION = 3;
/** Header floats of a snapshot of layout `version`. @param {number} version */
export const headerLen = (version) => (version >= 3 ? HEADER_LEN : HEADER_LEN_V2);
/**
 * Observables index of External_Work (kJ/mol done by Traps and Impulses since
 * the last scene load or clear), `OBS_EXT_WORK` in wasm-kernel/src/physics/types.rs.
 */
export const OBS_EXT_WORK = 11;
/** Observables carried per snapshot: the kernel's whole `[f64; OBS_LEN]`, frame … ext_work. */
export const OBS_LEN = OBS_EXT_WORK + 1;
/**
 * Per-atom record: id, el_idx, mass, charge, x, y, z, vx, vy, vz, formal.
 * `charge` is `atoms[b+10]` (the Charge_Model partial charge, or the fixed
 * scene charge under other presets), `formal` the Formal_Charge
 * (`get_atom_formal`, NaN until recomputed after an atom edit).
 */
export const ATOM_STRIDE = 11;
/** Field offsets inside an atom record. */
export const ATOM_F = Object.freeze({ ID: 0, EL: 1, MASS: 2, Q: 3, X: 4, VX: 7, FORMAL: 10 });
/** Reported bond: id_a, id_b, De, r0, alpha. */
export const BOND_STRIDE = 5;
/** Transition_Pair: id_a, id_b, BO. */
export const TRANS_STRIDE = 3;
/** Bond event: id_a, id_b, kind (+1 formed, −1 broken). */
export const EVENT_STRIDE = 3;
/** Events kept per snapshot; older ones in the interval are dropped (counters stay exact). */
export const MAX_EVENTS = 256;
/**
 * Atom_Composition record (v2), one per atom record and in the same order
 * (`get_composition`, `composition::SNAP_COMP_STRIDE`): z, n, ne, net, flags.
 * `n` is resolved (a Natural_Mode atom's nuclide N), `net` the integer
 * Z − e (the partial charge stays `ATOM_F.Q`), `flags` the `COMP_FLAG` bits.
 */
export const COMP_STRIDE = 5;
/** Field offsets inside a composition record. */
export const COMP_F = Object.freeze({ Z: 0, N: 1, NE: 2, NET: 3, FLAGS: 4 });
/** Composition `flags` bits (`composition::SNAP_*` in the kernel). */
export const COMP_FLAG = Object.freeze({
  /** Unsupported_Element: no Element_Table row, inert fallback (Req 4.2). */
  UNSUPPORTED: 1,
  /** Natural_Mode: N is the natural nuclide's, from the stored mass. */
  NATURAL: 2,
  /** The nuclide is tabulated and not stable. */
  RADIOACTIVE: 4,
  /** The nuclide is an isomer (`24mNa`). */
  ISOMER: 8,
  /** (Z, N) is in neither tier of the Nuclide_Table. */
  UNTABULATED: 16,
  /** The nuclide's mass or half-life is estimated (AME2020/NUBASE2020 `#`). */
  ESTIMATED: 32,
});
/**
 * Radiation_Particle record (v2; `get_particles`, `particles::PARTICLE_STRIDE`,
 * subatomic task 3.5): id (per run), kind, x, y, z (pm), ke (keV), in
 * ascending id. Task 1.11's placeholder had stride 5 without the id; no
 * writer ever filled it, so every v2 snapshot decodes the same.
 */
export const PARTICLE_STRIDE = 6;
/** Field offsets inside a particle record. */
export const PARTICLE_F = Object.freeze({ ID: 0, KIND: 1, X: 2, KE: 5 });
/** Particle kind names by kernel code (`particles::Kind`). */
export const PARTICLE_KINDS = Object.freeze([
  'photon',
  'electron',
  'positron',
  'alpha',
  'neutron',
  'proton',
]);

/**
 * Float64 length of a version-1 snapshot, which is also the length of a
 * version-2 snapshot before its composition block.
 * @param {number} nAtoms @param {number} nBonds @param {number} nTrans @param {number} nEvents
 */
export const snapshotLenV1 = (nAtoms, nBonds, nTrans, nEvents) =>
  HEADER_LEN_V2 +
  OBS_LEN +
  nAtoms * ATOM_STRIDE +
  nBonds * BOND_STRIDE +
  nTrans * TRANS_STRIDE +
  nEvents * EVENT_STRIDE;

/**
 * Float64 length of a version-3 snapshot with these counts: a version-2
 * one's and the `H.BATH_T` float (task 15.23).
 * @param {number} nAtoms @param {number} nBonds @param {number} nTrans @param {number} nEvents
 * @param {number} [nParticles] @param {number} [nVerts] @param {number} [nRays]
 */
// prettier-ignore
export const snapshotLen = (nAtoms, nBonds, nTrans, nEvents, nParticles = 0, nVerts = 0, nRays = 0) =>
  snapshotLenV1(nAtoms, nBonds, nTrans, nEvents) + HEADER_LEN - HEADER_LEN_V2 + nAtoms * COMP_STRIDE +
  nParticles * PARTICLE_STRIDE + nVerts * TRACK_STRIDE + nRays * RAY_STRIDE;

/** Layout version of snapshot `buf`: `H.VERSION`, or 1 when unset. @param {Float64Array} buf */
export const snapshotVersion = (buf) => (buf[H.VERSION] >= 2 ? buf[H.VERSION] : 1);
