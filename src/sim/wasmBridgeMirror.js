/**
 * Snapshot mirror: copies the newest Sim_Worker snapshot into SimState
 * (split from wasmBridge.js). It never steps the sim.
 * @module sim/wasmBridgeMirror
 */

import SimState from '#store/SimState.js';
import { physicsDebugFrame, logBondEvent } from '#sim/physicsDebug.js';
import { ATOM_STRIDE, ATOM_F, BOND_STRIDE, TRANS_STRIDE, EVENT_STRIDE } from '#sim/simProtocol.js';
import { COMP_STRIDE } from '#sim/simProtocol.js';
import { OBS_LEN, MAX_TRANSITIONS } from '#sim/wasmBridgeViews.js';
import { bridge, syncPaused } from '#sim/wasmBridgeState.js';
import { newAtom, bondFor } from '#sim/wasmBridgeEntities.js';
import { notifySnapshot } from '#sim/snapshotTick.js';

/**
 * The atom's Atom_Composition from composition record `k` of a v2 snapshot
 * (`atom.comp`, updated in place: no allocation per snapshot), or null for
 * a v1 snapshot. The Inspector reads it (subatomic task 1.13, Req 5.3, 5.5).
 */
function mirrorComp(atom, C, k) {
  if (!C) return void (atom.comp = null);
  const c = (atom.comp ??= { z: 0, n: 0, ne: 0, net: 0, flags: 0 });
  const o = k * COMP_STRIDE;
  c.z = C[o];
  c.n = C[o + 1];
  c.ne = C[o + 2];
  c.net = C[o + 3];
  c.flags = C[o + 4];
}

/** Mirror snapshot atoms into SimState.atoms, keeping page atoms the worker has not added yet. */
function mirrorAtoms(snap, byId) {
  const atoms = [];
  const A = snap.atoms;
  for (let k = 0; k < snap.nAtoms; k++) {
    const o = k * ATOM_STRIDE;
    const id = A[o];
    if (bridge.pendingRemove.has(id)) continue;
    let atom = byId.get(id);
    if (!atom) {
      atom = newAtom(id, A[o + 1], A[o + 2], A[o + 3]);
      byId.set(id, atom);
    }
    atom.x = A[o + 4];
    atom.y = A[o + 5];
    atom.z = A[o + 6];
    atom.vx = A[o + 7];
    atom.vy = A[o + 8];
    atom.vz = A[o + 9];
    // Charge_Model partial charge and Formal_Charge for the Inspector (Req 9.3, 9.7).
    atom.qPartial = A[o + ATOM_F.Q];
    atom.formal = A[o + ATOM_F.FORMAL];
    // A Composition_API op changes the kernel mass (subatomic task 1.13).
    atom.mass = A[o + ATOM_F.MASS];
    mirrorComp(atom, snap.comp, k);
    atom._seen = snap.seq;
    atoms.push(atom);
  }
  for (const a of SimState.atoms) {
    if (a._seen !== snap.seq && bridge.pendingAdd.has(a.id)) atoms.push(a);
  }
  SimState.atoms = atoms;
}

/** Mirror snapshot bonds and log bond form/break events. */
function mirrorBonds(snap, byId) {
  const next = new Map();
  const bonds = [];
  const B = snap.bonds;
  for (let b = 0; b < snap.nBonds; b++) {
    const o = b * BOND_STRIDE;
    const [key, bd] = bondFor(B[o], B[o + 1], B[o + 2], B[o + 3], B[o + 4], byId);
    next.set(key, bd);
    bonds.push(bd);
  }
  bridge.bondCache = next;
  SimState.bonds = bonds;

  const E = snap.events;
  for (let e = 0; e < snap.nEvents; e++) {
    const a = byId.get(E[e * EVENT_STRIDE]),
      b = byId.get(E[e * EVENT_STRIDE + 1]);
    if (a && b) logBondEvent(E[e * EVENT_STRIDE + 2] === 1 ? 1 : -1, `${a.symbol}-${b.symbol}`);
  }
}

/** Mirror domain, Observables, Transition_Pairs, rates and the kernel's Bath_Target. */
function mirrorScalars(snap) {
  [SimState.domainW, SimState.domainH, SimState.domainDepth] = snap.box;
  if (!bridge.obs) bridge.obs = new Float64Array(OBS_LEN);
  bridge.obs.set(snap.obs);
  const trans = bridge.trans;
  trans.count = Math.min(snap.nTrans, MAX_TRANSITIONS);
  trans.view.set(snap.trans.subarray(0, trans.count * TRANS_STRIDE));
  trans.off = snap.reportOff;
  trans.on = snap.reportOn;
  SimState.simFrame = snap.frame;
  SimState.simStepsPerSec = snap.stepsPerSec;
  SimState.simSpeed = snap.speed;
  SimState.cmdSeq = snap.cmdSeq;
  SimState.subatomic = snap.subatomic === true; // Subatomic_Layer (task 1.13)
  SimState.kernelBathTemp = snap.bathTemp ?? NaN; // the kernel's Bath_Target, K (task 15.23)
  if (SimState.pendingIgnition && snap.frame > (SimState.pendingIgnition.frame ?? 10)) {
    SimState.pendingIgnition = null;
  }
}

/** Debug capture (Shift+D) reads [x,y,z,vx,vy,vz] per atom. */
function debugCapture(snap) {
  const A = snap.atoms;
  const kin = new Float64Array(snap.nAtoms * 6);
  const idToIdx = new Map();
  for (let k = 0; k < snap.nAtoms; k++) {
    kin.set(A.subarray(k * ATOM_STRIDE + 4, k * ATOM_STRIDE + 10), k * 6);
    idToIdx.set(A[k * ATOM_STRIDE], k);
  }
  physicsDebugFrame(SimState.atoms, SimState.bonds, kin, idToIdx, SimState.bathTemp);
}

/**
 * Mirror the newest snapshot into SimState (atoms, bonds, domain, Observables,
 * Transition_Pairs), then run the snapshot tick (`snapshotTick.js`). Called
 * once per animation frame; it never steps the sim.
 * @returns {boolean} true when a new snapshot was applied
 */
export function stepPhysicsWasm() {
  if (!bridge.ready) return false;
  syncPaused();
  const snap = bridge.client.latest();
  if (!snap || (snap.seq === bridge.lastSeq && snap.epoch === bridge.lastEpoch)) return false;
  bridge.lastSeq = snap.seq;
  bridge.lastEpoch = snap.epoch;

  for (const [id, s] of bridge.pendingAdd) if (s <= snap.cmdSeq) bridge.pendingAdd.delete(id);
  for (const [id, s] of bridge.pendingRemove) {
    if (s <= snap.cmdSeq) bridge.pendingRemove.delete(id);
  }

  const byId = new Map(SimState.atoms.map((a) => [a.id, a]));
  mirrorAtoms(snap, byId);
  mirrorBonds(snap, byId);
  mirrorScalars(snap);
  debugCapture(snap);
  notifySnapshot(snap);
  return true;
}
