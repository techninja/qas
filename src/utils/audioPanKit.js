/**
 * Shared fixtures for the spatial-attenuation node tests (`audioPan*.test.js`):
 * a scene in SimState for the renderer's `buildView`, sound events, one atom
 * per event so the renderer draws what is heard, and monotonicity checks.
 * @module utils/audioPanKit
 */
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';

/** The canvas the test views are built for, px. */
export const CANVAS = Object.freeze({ width: 1000, height: 640 });

/** A 2400 × 1600 × 2000 pm box at 0.4 px/pm, no atoms, no Selection, the 2D whole-box view. */
export function resetScene() {
  Object.assign(SimState, { domainW: 2400, domainH: 1600, domainDepth: 2000, pxPerPm: 0.4 });
  Object.assign(SimState, { atoms: [], bonds: [], selectedAtomId: null });
  SimState.selectedMoleculeIds = new Set();
  SimState.view = { mode: 'ortho', locality: 1 };
}

/**
 * A formed-bond sound event at (x, y, z) pm between atoms `ids`.
 * @param {number} x @param {number} y @param {number} [z]
 * @param {number[]} [ids] @param {number} [energy]  kJ/mol
 * @returns {import('#utils/audioEvents.js').SoundEvent}
 */
export const ev = (x, y, z = 0, ids = [1, 2], energy = 400) => {
  return { kind: 'formed', ids, x, y, z, energy, wn: 3000 };
};

/** One SimState atom per event, at its position, with id = index + 1. @param {{ x: number, y: number, z: number }[]} events */
export const atomsAt = (events) =>
  events.map((e, i) => ({ id: i + 1, mass: 1, x: e.x, y: e.y, z: e.z }));

/** @param {number} a @param {number} b */
export const close = (a, b) => assert.ok(Math.abs(a - b) <= 1e-9, `${a} ≉ ${b}`);

/**
 * Assert `xs` is non-increasing (`dir` −1) or non-decreasing (`dir` +1).
 * @param {number[]} xs @param {1 | -1} dir @param {string} what
 */
export function monotone(xs, dir, what) {
  for (let i = 1; i < xs.length; i++) {
    assert.ok(dir * (xs[i] - xs[i - 1]) >= -1e-12, `${what} at ${i}: ${xs[i - 1]} → ${xs[i]}`);
  }
}
