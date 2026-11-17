/**
 * Physics debug — angle fidelity, thermostat KE, bond events.
 *
 * Controls (always active after initPhysicsDebug()):
 *   Shift+D  — toggle capture on/off, resets buffer on start
 *   Shift+P  — dump ring buffer as console.table + summaries
 *
 * Auto-start: set QAS_PHYSICS_DEBUG=1 in .env.local, restart server.
 *
 * @module sim/physicsDebug
 */

import { ELEMENTS } from '#data/elements.js';

const KIN_STRIDE  = 6;  // x y z vx vy vz per atom (from get_atom_kinematics)
const RING_SIZE    = 120;
const MAX_WINDOWS  = 4;
const R_GAS        = 0.0083144626;

let _capturing     = false;
let _autodump      = false;
let _frameNum      = 0;
let _frames        = [];
let _events        = [];
let _windowsDumped = 0;

export function initPhysicsDebug(autostart = false) {
  if (autostart) {
    _capturing = true;
    _autodump  = true;
    _reset();
    console.info('[physicsDebug] 🟢 capturing — auto-dumps after 60 frames, Shift+P to print early, Shift+D to stop');
  } else {
    console.info('[physicsDebug] ready — Shift+D to capture, Shift+P to print');
  }
  window.addEventListener('keydown', (e) => {
    if (!e.shiftKey) return;
    if (e.key === 'D') {
      _capturing = !_capturing;
      if (_capturing) _reset();
      console.info(`[physicsDebug] capture ${_capturing ? '🟢 ON' : '🔴 OFF'}`);
    }
    if (e.key === 'P') _print();
  });
}

function _reset() { _frames = []; _events = []; _frameNum = 0; _windowsDumped = 0; }

/**
 * Call once per Wasm frame.
 * @param {object[]} atoms
 * @param {object[]} bonds
 * @param {Float64Array} outBuf  [x,y,z,vx,vy,vz] per atom in slot order (KIN_STRIDE=6)
 * @param {Map<number,number>} idToIdx  atomId → slot-order index
 * @param {number} bathTemp
 */
export function physicsDebugFrame(atoms, bonds, outBuf, idToIdx, bathTemp) {
  if (!_capturing) return;
  const frame = _frameNum++;

  // --- Angles (use x,y,z from outBuf at KIN_STRIDE offsets) ---
  const angles = [];
  for (const center of atoms) {
    const el = ELEMENTS[center.symbol];
    if (!el.uffTheta0 || el.maxBonds < 2) continue;
    const ci = idToIdx.get(center.id);
    if (ci === undefined) continue;
    const cx = outBuf[ci * KIN_STRIDE], cy = outBuf[ci * KIN_STRIDE + 1];

    const nbrs = bonds
      .filter((bd) => bd.a === center.id || bd.b === center.id)
      .map((bd) => {
        const nid = bd.a === center.id ? bd.b : bd.a;
        const ni  = idToIdx.get(nid);
        if (ni === undefined) return null;
        const nx = outBuf[ni * KIN_STRIDE    ] - cx;
        const ny = outBuf[ni * KIN_STRIDE + 1] - cy;
        const r  = Math.hypot(nx, ny);
        return r > 0 ? { sym: atoms[ni]?.symbol, ux: nx / r, uy: ny / r } : null;
      })
      .filter(Boolean);

    for (let i = 0; i < nbrs.length; i++) {
      for (let j = i + 1; j < nbrs.length; j++) {
        const dot = Math.max(-1, Math.min(1, nbrs[i].ux * nbrs[j].ux + nbrs[i].uy * nbrs[j].uy));
        const deg = Math.acos(dot) * 180 / Math.PI;
        angles.push({
          label: `${nbrs[i].sym}-${center.symbol}-${nbrs[j].sym}`,
          target: el.uffTheta0,
          actual: +deg.toFixed(1),
          err:    +(deg - el.uffTheta0).toFixed(1),
        });
      }
    }
  }

  // --- KE per species + z-drift ---
  const keBySpecies = {};
  let zSumAbs = 0;
  for (let i = 0; i < atoms.length; i++) {
    const b  = i * KIN_STRIDE;
    const vx = outBuf[b + 3], vy = outBuf[b + 4], vz = outBuf[b + 5];
    const ke = 0.5 * atoms[i].mass * (vx*vx + vy*vy + vz*vz);
    const sym = atoms[i].symbol;
    if (!keBySpecies[sym]) keBySpecies[sym] = { sum: 0, n: 0 };
    keBySpecies[sym].sum += ke;
    keBySpecies[sym].n++;
    zSumAbs += Math.abs(outBuf[b + 2]);
  }
  const zMeanAbs = zSumAbs / Math.max(1, atoms.length);

  // --- Total KE ---
  let ke_sum = 0;
  for (let i = 0; i < atoms.length; i++) {
    const b  = i * KIN_STRIDE;
    const vx = outBuf[b + 3], vy = outBuf[b + 4], vz = outBuf[b + 5];
    ke_sum += 0.5 * atoms[i].mass * (vx*vx + vy*vy + vz*vz);
  }
  const ke_mean   = +(ke_sum / atoms.length).toFixed(3);
  const ke_target = +(R_GAS * bathTemp).toFixed(3);

  // --- Bond count snapshot ---
  const nBonds = bonds.length;

  _frames.push({ frame, angles, ke_mean, ke_target, keBySpecies, bathTemp, zMeanAbs, nBonds });

  if (_frames.length > RING_SIZE) _frames.shift();

  if (_autodump && _frameNum >= RING_SIZE) {
    _windowsDumped++;
    _print();
    if (_windowsDumped >= MAX_WINDOWS) {
      _autodump  = false;
      _capturing = false;
      console.info(`[physicsDebug] 🔴 auto-stopped after ${MAX_WINDOWS} windows — Shift+D to restart`);
    } else {
      _reset();
    }
  }
}

/**
 * Log a bond event from Wasm. Called from wasmBridge._processBondEvents.
 * @param {1|-1} kind  1=formed, -1=broken
 * @param {string} label  e.g. 'H-O'
 */
export function logBondEvent(kind, label) {
  if (!_capturing) return;
  _events.push({ frame: _frameNum, outcome: kind === 1 ? 'formed' : 'broken', label });
}

function _print() {
  if (!_frames.length) {
    console.warn('[physicsDebug] buffer empty');
    return;
  }

  console.group(`[physicsDebug] ${_frameNum} frames`);

  // --- Angle summary ---
  const byAngle = {};
  for (const f of _frames) {
    for (const a of f.angles) {
      (byAngle[a.label] ??= []).push(a);
    }
  }
  if (Object.keys(byAngle).length) {
    console.group('Angles (target → mean ± σ, max|err|)');
    for (const [label, rows] of Object.entries(byAngle)) {
      const target = rows[0].target;
      const errs   = rows.map((r) => r.err);
      const mean   = errs.reduce((s, v) => s + v, 0) / errs.length;
      const sigma  = Math.sqrt(errs.reduce((s, v) => s + (v - mean) ** 2, 0) / errs.length);
      const maxErr = Math.max(...errs.map(Math.abs));
      console.log(`  ${label}: target=${target}°  mean_err=${mean.toFixed(1)}°  σ=${sigma.toFixed(1)}°  max|err|=${maxErr.toFixed(1)}°`);
    }
    console.groupEnd();
  } else {
    console.log('Angles: no angle-bearing bonds in capture window');
  }

  // --- KE / thermostat ---
  console.group('Thermostat KE (kJ/mol per atom, 2D)');
  const keRows = _frames.map((f) => ({ frame: f.frame, ke_mean: f.ke_mean, ke_target: f.ke_target, ratio: +(f.ke_mean / f.ke_target).toFixed(2) }));
  console.table(keRows);
  const ratios = keRows.map((r) => r.ratio);
  const rMean  = ratios.reduce((s, v) => s + v, 0) / ratios.length;
  const rLate  = keRows.filter((r) => r.frame >= 60).map((r) => r.ratio);
  const rLateMean = rLate.length ? rLate.reduce((s, v) => s + v, 0) / rLate.length : null;
  console.log(`  KE/target ratio: mean(all)=${rMean.toFixed(2)}${ rLateMean !== null ? `  mean(f60+)=${rLateMean.toFixed(2)}` : ''} (1.0 = perfect thermostat)`);
  console.groupEnd();

  // --- Bond count stability ---
  const bondCounts = _frames.map((f) => f.nBonds);
  const bcMean = bondCounts.reduce((s, v) => s + v, 0) / bondCounts.length;
  const bcMin  = Math.min(...bondCounts);
  const bcMax  = Math.max(...bondCounts);
  console.log(`Bond count: mean=${bcMean.toFixed(1)}  min=${bcMin}  max=${bcMax}  (stable = min===max)`);
  // --- Per-species KE summary ---
  console.group('KE by species (mean f60+, target=2.478 kJ/mol each)');
  const speciesSums = {};
  for (const f of _frames.filter((f) => f.frame >= 60)) {
    for (const [sym, { sum, n }] of Object.entries(f.keBySpecies)) {
      if (!speciesSums[sym]) speciesSums[sym] = { ke: 0, n: 0, count: 0 };
      speciesSums[sym].ke += sum / n;
      speciesSums[sym].count++;
    }
  }
  const lastBathTemp = _frames[_frames.length - 1]?.bathTemp ?? 298;
  for (const [sym, { ke, count }] of Object.entries(speciesSums)) {
    const mean = ke / count;
    console.log(`  ${sym}: mean KE/atom=${mean.toFixed(3)} kJ/mol  ratio=${(mean / (R_GAS * lastBathTemp)).toFixed(2)}`);
  }

  // --- Bond events ---
  const zVals = _frames.map((f) => f.zMeanAbs).filter((v) => v !== undefined);
  if (zVals.length) {
    const zMean = zVals.reduce((s, v) => s + v, 0) / zVals.length;
    const zMax  = Math.max(...zVals);
    console.log(`z-drift: mean|z|=${zMean.toFixed(1)}pm  max|z|=${zMax.toFixed(1)}pm  (target <20pm)`);
  }

  if (_events.length) {
    console.group(`Bond events (${_events.length})`);
    console.table(_events);
    console.groupEnd();
  } else {
    console.log('Bond events: none in capture window');
  }

  console.groupEnd();
}
