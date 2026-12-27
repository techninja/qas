/**
 * Slingshot aim pause (canvas-first-ui task 19.5; Req 8.2, 8.6, 8.10;
 * design §4 "Aim pause" and "Aim pause state").
 *
 * While the Slingshot aims, the Sim_Worker is paused (`wasmSetPaused(true)`,
 * the toolbar pause channel), so no frame advances and the aim's target and
 * Kick_Energy references stay fixed while the user aims. The run state
 * before the aim is saved once per aim as `{ paused, speed, timeScale }`: a
 * second `pauseForAim` before the restore keeps the first saved value, so
 * the aim pause is never saved as the user's run state.
 *
 * `restoreAfterAim` sends the saved speed (`max`, Infinity, included), then
 * the saved paused flag, and restores `SimState.timeScale`. The Slingshot
 * sends its `impulse` Commands before calling it (`aimRelease`), so the kick
 * applies at the first frame that runs after the aim; if the user had paused
 * before the aim the sim stays paused and the kick waits for the next run or
 * step (Property 16).
 *
 * The saved speed is the worker's own, mirrored from the newest Snapshot
 * into `SimState.simSpeed` (1 before the first Snapshot).
 * @module pages/sandbox/sandboxFieldAimTime
 */

import SimState from '#store/SimState.js';
import { wasmSetPaused, wasmSetSpeed } from '#sim/wasmBridge.js';

/** @typedef {{ paused: boolean, speed: number, timeScale: number }} RunState */

/** @type {RunState | null} the run state before the aim, while paused for it */
let saved = null;

/** The user's current sim speed multiplier (Infinity = max), from the Snapshot mirror. */
function userSpeed() {
  const s = SimState.simSpeed;
  return typeof s === 'number' && s > 0 ? s : 1;
}

/** Whether the sim is paused for an aim. */
export const isAimPaused = () => saved !== null;

/** A copy of the run state saved for the aim, else null. @returns {RunState | null} */
export const savedRunState = () => (saved ? { ...saved } : null);

/**
 * Save the run state and pause the sim for an aim (Req 8.2).
 * @returns {boolean} false, with nothing sent, when already paused for an aim
 */
export function pauseForAim() {
  if (saved) return false;
  saved = { paused: Boolean(SimState.paused), speed: userSpeed(), timeScale: SimState.timeScale };
  wasmSetPaused(true);
  return true;
}

/**
 * Restore the saved run state: the speed first, then the paused flag (Req 8.6).
 * @returns {boolean} false, with nothing sent, when not paused for an aim
 */
export function restoreAfterAim() {
  if (!saved) return false;
  const { paused, speed, timeScale } = saved;
  saved = null;
  wasmSetSpeed(speed);
  wasmSetPaused(paused);
  SimState.timeScale = timeScale;
  return true;
}
