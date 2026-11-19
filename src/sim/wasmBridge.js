/**
 * Wasm physics bridge — persistent Wasm-owned state.
 * Wasm owns: atoms, bonds, forces, Schmitt trigger, cooldowns, boundary, plasma break.
 * JS owns: EHT (rendering), audio/log/wave effects, rendering, spawn/despawn.
 * @module sim/wasmBridge
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { BOND_TABLE } from '#data/elements.js';
import { getBondParams } from '#data/bondHelpers.js';
import { createBond, breakBond } from '#sim/bondManager.js';
import { physicsDebugFrame, logBondEvent } from '#sim/physicsDebug.js';

// Element symbol → index (must match order passed to wasm_set_element_table)
const EL_SYMBOLS = ['H','C','N','O','F','Na','Mg','P','S','Cl','Ar','K','Ca','Fe','Br','I'];
export const elIndex = (sym) => EL_SYMBOLS.indexOf(sym);

const N_EL       = 16;
const EL_STRIDE  = 6;  // lj_eps, lj_sig, reaxV, reaxKover, reaxCsat, maxBonds
const PAIR_STRIDE = 7; // De, r0, alpha, is_noble, r_pi, p_bo3, p_bo4

// Slot → atom id mapping (JS side mirror)
const _slotToId  = new Map();
const _idToSlot  = new Map();
let _lastElBuf   = null;
let _lastPairBuf = null;

let _wasm   = null;
let _ready  = false;
let _frameCount = 0;
let _onReady = null;
let _suppressAdd = false;

// ─── Init ─────────────────────────────────────────────────────────────────────

export async function initWasm(onReady) {
  _onReady = onReady ?? null;
  try {
    const mod = await import('#wasm-kernel');
    await mod.default();
    _wasm = mod;

    _wasm.wasm_init();
    _sendElementTable();
    _sendPairTable();

    _ready = true;

    if (_onReady) _onReady();

    // SHA-256 hash log — diagnostic only, requires secure context (HTTPS/localhost).
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      fetch('/vendor/wasm-kernel/wasm_kernel_bg.wasm')
        .then((r) => r.arrayBuffer())
        .then((buf) => crypto.subtle.digest('SHA-256', buf))
        .then((hashBuf) => {
          const hash = Array.from(new Uint8Array(hashBuf)).slice(0, 4)
            .map((b) => b.toString(16).padStart(2, '0')).join('');
          console.info(`[wasmBridge] persistent kernel loaded ✅ sha256=${hash}`);
        })
        .catch(() => {});
    } else {
      console.info('[wasmBridge] persistent kernel loaded ✅ (hash unavailable over HTTP)');
    }
  } catch (e) {
    console.error('[wasmBridge] Wasm failed to load:', e.message);
  }
}

export const wasmReady = () => _ready;

function _sendElementTable() {
  const buf = new Float64Array(N_EL * EL_STRIDE);
  for (let i = 0; i < N_EL; i++) {
    const el = ELEMENTS[EL_SYMBOLS[i]];
    const b  = i * EL_STRIDE;
    buf[b  ] = el.epsilon  ?? 0.1;
    buf[b+1] = el.sigma    ?? 150;
    buf[b+2] = el.reaxV    ?? 1.0;
    buf[b+3] = el.reaxKover ?? 300.0;
    buf[b+4] = el.reaxCsat  ?? 0.1;
    buf[b+5] = el.maxBonds  ?? 0;
  }
  _lastElBuf = buf;
  _wasm.wasm_set_element_table(buf);
}

// π BO parameters from LAMMPS ffield.reax (pbo3, pbo4, r_pi in pm from cov.r2).
// pbo3=1 in ffield means no π component for that pair.
const PI_PARAMS = {
  'O-O': [111.4, -0.2716, 7.8369],
  'C-C': [123.9, -0.2086, 8.6394],
  'C-O': [117.5, -0.2763, 7.0279],
  'C-N': [120.2, -0.3456, 7.0651],
  'N-N': [116.5, -0.1873, 10.5092],
  'N-O': [113.9, -0.3263, 7.0000],
};

function _sendPairTable() {
  const buf = new Float64Array(N_EL * N_EL * PAIR_STRIDE);
  for (let ei = 0; ei < N_EL; ei++) {
    for (let ej = 0; ej < N_EL; ej++) {
      const symA = EL_SYMBOLS[ei], symB = EL_SYMBOLS[ej];
      const elA  = ELEMENTS[symA],  elB  = ELEMENTS[symB];
      const noble = elA.maxBonds === 0 || elB.maxBonds === 0;
      const p    = noble ? { De: 0, r0: 200, alpha: 1.8 } : getBondParams(symA, symB);
      const key  = [symA, symB].sort().join('-');
      const pi   = PI_PARAMS[key] ?? [0, 0, 0];
      const base = (ei * N_EL + ej) * PAIR_STRIDE;
      buf[base  ] = p.De;
      buf[base+1] = p.r0;
      buf[base+2] = p.alpha ?? 1.8;
      buf[base+3] = noble ? 1 : 0;
      buf[base+4] = pi[0];
      buf[base+5] = pi[1];
      buf[base+6] = pi[2];
    }
  }
  _lastPairBuf = buf;
  _wasm.wasm_set_pair_table(buf);
}

// ─── Atom lifecycle ───────────────────────────────────────────────────────────

/**
 * Register a JS atom with Wasm. Called from createAtom in atomManager.js.
 * Returns the Wasm slot index stored on atom.wasmSlot.
 */
export function wasmAddAtom(atom) {
  if (!_ready || _suppressAdd) return -1;
  const ei = elIndex(atom.symbol);
  if (ei < 0) return -1;
  const slot = _wasm.wasm_add_atom(
    atom.x, atom.y, atom.z ?? 0,
    atom.vx ?? 0, atom.vy ?? 0, atom.vz ?? 0,
    atom.mass, atom.charge ?? 0,
    ei,
    SimState.bathTemp,
  );
  _slotToId.set(slot, atom.id);
  _idToSlot.set(atom.id, slot);
  return slot;
}

/** Unregister a JS atom from Wasm. Called from removeAtom in atomManager.js. */
export function wasmRemoveAtom(atomId) {
  if (!_ready) return;
  const slot = _idToSlot.get(atomId);
  if (slot === undefined) return;
  _wasm.wasm_remove_atom(slot);
  _slotToId.delete(slot);
  _idToSlot.delete(atomId);
}

/** Wipe all Wasm state and slot maps. Called from resetField. */
export function wasmReset() {
  if (!_ready) return;
  _wasm.wasm_init();
  _wasm.wasm_set_element_table(_lastElBuf);
  _wasm.wasm_set_pair_table(_lastPairBuf);
  _slotToId.clear();
  _idToSlot.clear();
  _suppressAdd = true; // suppress wasmAddAtom until rehydrateWasm clears this
}

/**
 * Register all existing SimState atoms+bonds into Wasm.
 * Called after initWasm resolves when atoms were spawned before Wasm was ready.
 */
export function rehydrateWasm() {
  if (!_ready) return;
  _suppressAdd = false; // re-enable wasmAddAtom for future createAtom calls
  _slotToId.clear();
  _idToSlot.clear();
  for (const atom of SimState.atoms) {
    const ei = elIndex(atom.symbol);
    if (ei < 0) continue;
    const slot = _wasm.wasm_add_atom(
      atom.x, atom.y, atom.z ?? 0,
      atom.vx ?? 0, atom.vy ?? 0, atom.vz ?? 0,
      atom.mass, atom.charge ?? 0,
      ei,
      SimState.bathTemp,
    );
    atom.wasmSlot = slot;
    _slotToId.set(slot, atom.id);
    _idToSlot.set(atom.id, slot);
  }
  // Seed pre-existing bonds as already-latched so Schmitt trigger
  // doesn't fire FORMED events for them on the first frame.
  for (const bd of SimState.bonds) {
    const si = _idToSlot.get(bd.a);
    const sj = _idToSlot.get(bd.b);
    if (si === undefined || sj === undefined) continue;
    _wasm.wasm_seed_bond(si, sj, bd.De ?? 400, bd.r0_pm ?? 150, bd.alpha ?? 1.8);
  }
  syncAngles();
  // Use scene domain dimensions from SimState (set by loadClassicExperiment).
  // pxPerPm is owned by the renderer — don't touch it here.
  const canvas = document.querySelector('canvas');
  if (canvas) {
    const dw = SimState.domainW ?? 2000.0;
    const dh = SimState.domainH ?? 1200.0;
    const dd = SimState.domainDepth ?? 600.0;
    const ppm = SimState.pxPerPm;
    _wasm.wasm_set_bounds(dw, dh, 42 / ppm, dd);
    _wasm.wasm_set_k_iso(SimState.k_iso ?? 0.0);
  }
  console.info(`[wasmBridge] rehydrated ${SimState.atoms.length} atoms, ${SimState.bonds.length} bonds`);
}

/** Update drag target in Wasm. Pass atomId=-1 to clear. */
export function wasmSetDrag(atomId, xPm, yPm) {
  if (!_ready) return;
  if (atomId < 0) {
    _wasm.wasm_set_drag(-1, 0, 0);
    return;
  }
  const slot = _idToSlot.get(atomId) ?? -1;
  _wasm.wasm_set_drag(slot, xPm, yPm);
}

/** Add a velocity impulse to an atom by id (dvx, dvy in pm/fs). */
export function wasmAddImpulse(atomId, dvx, dvy) {
  if (!_ready) return;
  const slot = _idToSlot.get(atomId);
  if (slot === undefined) return;
  _wasm.wasm_add_impulse(slot, dvx, dvy);
}

/** Spark ignition — discharge mode (backward compat). */
export function wasmSpark(cxPm, cyPm) {
  if (!_ready) return;
  _wasm.wasm_spark(cxPm, cyPm);
}

/**
 * Targeted energy injection.
 * mode: 'discharge'|'photon'|'collision'
 * elA/elB: element symbols for photon targeting (null = any)
 * energyKj: kJ/mol per bond/atom
 */
export function wasmInjectEnergy(mode, elA, elB, energyKj) {
  if (!_ready) return;
  const MODE = { discharge: 1, photon: 0, collision: 2 };
  const modeInt = MODE[mode] ?? 1;
  const elAIdx = elA ? EL_SYMBOLS.indexOf(elA) : 255;
  const elBIdx = elB ? EL_SYMBOLS.indexOf(elB) : 255;
  _wasm.wasm_inject_energy(modeInt, elAIdx < 0 ? 255 : elAIdx, elBIdx < 0 ? 255 : elBIdx, energyKj ?? 0);
}

// ─── Per-frame step ───────────────────────────────────────────────────────────

/**
 * Run one frame of BAOAB integration via Wasm.
 * Reads bond events and syncs SimState.bonds[] + fires audio/log/wave.
 * Reads positions and syncs SimState.atoms[].
 */
export function stepPhysicsWasm() {
  if (!_ready) return false;
  if (SimState.atoms.length === 0) return true;

  // Sync bath temp + morseScale + gamma into Wasm
  _wasm.wasm_set_bath(SimState.bathTemp, SimState.morseScale ?? 1.0);
  _wasm.wasm_set_gamma(SimState.gamma ?? 0.05);

  // Domain size is fixed at rehydrate time — do not resize per frame.
  // PBC wraps atoms within the domain; renderer zooms to fit.

  // Run physics
  const nEvents = _wasm.step_frame();

  // Read bond events → fire JS side effects
  if (nEvents > 0) {
    const events = _wasm.get_bond_events();
    _processBondEvents(events, nEvents);
  }

  // Read positions → sync SimState.atoms
  const positions = _wasm.get_positions();
  const slots     = _wasm.get_active_slots();
  const kin       = _wasm.get_atom_kinematics();

  for (let si = 0; si < slots.length; si++) {
    const slot   = slots[si];
    const atomId = _slotToId.get(slot);
    if (atomId === undefined) continue;
    const atom = SimState.atoms.find((a) => a.id === atomId);
    if (!atom) continue;
    if (atom.id === SimState.draggingAtomId) continue;
    atom.x  = positions[si * 3    ];
    atom.y  = positions[si * 3 + 1];
    atom.z  = positions[si * 3 + 2];
    atom.vx = kin[si * 6 + 3];
    atom.vy = kin[si * 6 + 4];
    atom.vz = kin[si * 6 + 5];
  }

  // Sync SimState.bonds[] from Wasm bond list (for EHT + rendering)
  _syncBondList();

  const idToDebug = new Map();
  for (let si = 0; si < slots.length; si++) {
    const id = _slotToId.get(slots[si]);
    if (id !== undefined) idToDebug.set(id, si);
  }
  physicsDebugFrame(
    SimState.atoms, SimState.bonds,
    _buildDebugBuf(kin),
    idToDebug,
    SimState.bathTemp,
  );

  _frameCount++;
  return true;
}

// ─── Bond event processing ────────────────────────────────────────────────────

const EVENT_STRIDE = 3;

function _processBondEvents(events, nEvents) {
  for (let e = 0; e < nEvents; e++) {
    const si   = events[e * EVENT_STRIDE    ];
    const sj   = events[e * EVENT_STRIDE + 1];
    const kind = events[e * EVENT_STRIDE + 2]; // 1=formed, -1=broken
    const idA  = _slotToId.get(si);
    const idB  = _slotToId.get(sj);
    if (idA === undefined || idB === undefined) continue;
    const atomA = SimState.atoms.find((a) => a.id === idA);
    const atomB = SimState.atoms.find((a) => a.id === idB);
    if (!atomA || !atomB) continue;

    if (kind === 1) {
      createBond(atomA, atomB, false);
      logBondEvent(1, `${atomA.symbol}-${atomB.symbol}`);
    } else {
      const idx = SimState.bonds.findIndex(
        (bd) => (bd.a === idA && bd.b === idB) || (bd.a === idB && bd.b === idA),
      );
      if (idx >= 0) {
        logBondEvent(-1, `${atomA.symbol}-${atomB.symbol}`);
        breakBond(idx, 'Dissociation');
      }
    }
  }
}

/** Rebuild SimState.bonds[] from Wasm's authoritative bond list. */
function _syncBondList() {
  const wasmBonds = _wasm.get_bonds();
  const WBSTRIDE  = 5;
  const nWasm     = wasmBonds.length / WBSTRIDE;

  // Don't strip JS bonds until Wasm has latched at least one bond.
  // On the first frames after rehydrate, BO_ij hasn't risen above ON threshold
  // yet for pre-existing bonds — stripping here would clear the render state.
  if (nWasm === 0) return;

  const wasmPairs = new Set();
  for (let b = 0; b < nWasm; b++) {
    const si = wasmBonds[b * WBSTRIDE    ];
    const sj = wasmBonds[b * WBSTRIDE + 1];
    const idA = _slotToId.get(si), idB = _slotToId.get(sj);
    if (idA !== undefined && idB !== undefined) {
      wasmPairs.add(`${Math.min(idA,idB)}-${Math.max(idA,idB)}`);
    }
  }

  for (let k = SimState.bonds.length - 1; k >= 0; k--) {
    const bd  = SimState.bonds[k];
    const key = `${Math.min(bd.a,bd.b)}-${Math.max(bd.a,bd.b)}`;
    if (!wasmPairs.has(key)) SimState.bonds.splice(k, 1);
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Pass kin buffer directly — already [x,y,z,vx,vy,vz] per slot at KIN_STRIDE=6. */
function _buildDebugBuf(kin) {
  return kin;
}

/** Rebuild angle buffer in Wasm after bond topology changes. */
export function syncAngles() {
  if (!_ready) return;
  const atoms  = SimState.atoms;
  const bonds  = SimState.bonds;
  const idToSi = new Map(atoms.map((a) => [a.id, _idToSlot.get(a.id)]));
  const triplets = [];

  for (const center of atoms) {
    const elB = ELEMENTS[center.symbol];
    if (!elB.uffTheta0 || elB.maxBonds < 2) continue;
    const ci = idToSi.get(center.id);
    if (ci === undefined) continue;

    const cBonds = bonds.filter((bd) => bd.a === center.id || bd.b === center.id);
    if (cBonds.length < 2) continue;

    const neighbors = cBonds.map((bd) => ({
      atom: atoms.find((a) => a.id === (bd.a === center.id ? bd.b : bd.a)),
      r0_A: (bd.r0_pm ?? 150) / 100,
    })).filter((n) => n.atom);

    const theta0 = elB.uffTheta0 * Math.PI / 180;
    const cos0   = Math.cos(theta0);
    const sin2   = Math.max(0, 1 - cos0 * cos0);

    for (let i = 0; i < neighbors.length; i++) {
      for (let j = i + 1; j < neighbors.length; j++) {
        const { atom: a, r0_A: r_BA } = neighbors[i];
        const { atom: c, r0_A: r_BC } = neighbors[j];
        const ai = idToSi.get(a.id), cj = idToSi.get(c.id);
        if (ai === undefined || cj === undefined) continue;

        const r_AC   = Math.sqrt(r_BA**2 + r_BC**2 - 2*r_BA*r_BC*cos0);
        const beta   = 2779.0 / (r_BA * r_BC);
        const elA    = ELEMENTS[a.symbol], elC = ELEMENTS[c.symbol];
        const ktheta = beta * (elA.uffZStar * elC.uffZStar / r_AC**5) *
          (3*r_BA*r_BC*sin2 - r_AC**2*cos0);

        triplets.push(ci, ai, cj, cos0, sin2, ktheta, neighbors[i].r0_A * 100, neighbors[j].r0_A * 100);
      }
    }
  }
  _wasm.wasm_set_angles(new Float64Array(triplets));
}

