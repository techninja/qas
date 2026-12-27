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

import { sampleFrame } from '#sim/physicsDebugSample.js';
import { printCapture } from '#sim/physicsDebugPrint.js';

const RING_SIZE = 120;
const MAX_WINDOWS = 4;

let _capturing = false;
let _autodump = false;
let _frameNum = 0;
let _frames = [];
let _events = [];
let _windowsDumped = 0;

export function initPhysicsDebug(autostart = false) {
  if (autostart) {
    _capturing = true;
    _autodump = true;
    _reset();
    console.info(
      '[physicsDebug] 🟢 capturing — auto-dumps after 60 frames, Shift+P to print early, Shift+D to stop',
    );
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

function _reset() {
  _frames = [];
  _events = [];
  _frameNum = 0;
  _windowsDumped = 0;
}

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

  const { angles, keBySpecies, zMeanAbs, ke_mean, ke_target } = sampleFrame(
    atoms,
    bonds,
    outBuf,
    idToIdx,
    bathTemp,
  );

  // --- Bond count snapshot ---
  const nBonds = bonds.length;

  _frames.push({ frame, angles, ke_mean, ke_target, keBySpecies, bathTemp, zMeanAbs, nBonds });

  if (_frames.length > RING_SIZE) _frames.shift();

  if (_autodump && _frameNum >= RING_SIZE) {
    _windowsDumped++;
    _print();
    if (_windowsDumped >= MAX_WINDOWS) {
      _autodump = false;
      _capturing = false;
      console.info(
        `[physicsDebug] 🔴 auto-stopped after ${MAX_WINDOWS} windows — Shift+D to restart`,
      );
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
  printCapture(_frames, _events, _frameNum);
}
