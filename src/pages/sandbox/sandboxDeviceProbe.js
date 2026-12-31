/**
 * Device_Probe — keeps a 240-entry ring of per-frame render durations and
 * exposes the current Device_Speed for the Lab_Picker's Slow_Device_Warning.
 *
 * Call `probeFrameStart()` at the top of the render loop and
 * `probeFrameEnd()` after drawing. The probe only records while the tab is
 * visible and the scene runs at 1× speed (Requirement 10.3).
 *
 * Design Component 8 / guided-labs task 1.20.
 * @module pages/sandbox/sandboxDeviceProbe
 */

import SimState from '#store/SimState.js';
import { pageOrbitals } from '#pages/sandbox/sandboxOrbitals.js';
import { deviceSpeed } from '#sim/deviceSpeed.js';

const RING_SIZE = 240;
const MIN_SAMPLES = 120;

const _ring = new Float32Array(RING_SIZE);
let _head = 0;
let _count = 0;
let _frameStart = 0;

/** Call at the very start of each render loop iteration. */
export function probeFrameStart() {
  _frameStart = performance.now();
}

/** Call after drawing is complete. Records the frame duration when conditions are met. */
export function probeFrameEnd() {
  if (!document.visibilityState || document.visibilityState !== 'visible') return;
  if ((SimState.timeScale ?? 1) !== 1) return;
  const ms = performance.now() - _frameStart;
  if (ms <= 0) return;
  _ring[_head % RING_SIZE] = ms;
  _head++;
  if (_count < RING_SIZE) _count++;
}

/** The active renderer path from the orbital layer state, or 'canvas'. */
export function rendererPath() {
  return pageOrbitals()?.state().kind ?? 'canvas';
}

/**
 * Median of the recorded frame times (ms), or null when fewer than MIN_SAMPLES.
 * @returns {number|null}
 */
export function medianFrameMs() {
  if (_count < MIN_SAMPLES) return null;
  const n = Math.min(_count, RING_SIZE);
  const slice = Array.from(_ring.subarray(0, n)).sort((a, b) => a - b);
  const mid = Math.floor(n / 2);
  return n % 2 === 0 ? (slice[mid - 1] + slice[mid]) / 2 : slice[mid];
}

/**
 * Current Device_Speed D against a reference render time, or null.
 * @param {number} refMs
 * @returns {number|null}
 */
export function currentDeviceSpeed(refMs) {
  const local = medianFrameMs();
  if (local === null || local === undefined) return null;
  return deviceSpeed(local, refMs);
}

/** Full probe snapshot for the Lab_Picker. */
export function deviceProbe() {
  return {
    path: rendererPath(),
    medianMs: medianFrameMs(),
    samples: Math.min(_count, RING_SIZE),
    cores: navigator.hardwareConcurrency ?? 4,
  };
}
