/**
 * Slingshot aim and fire (canvas-first-ui Req 8.1–8.6, 8.10, 10.2, 11.2, 11.3).
 *
 * API for the pointer router (`sandboxFieldPointer.js`), which enters aim on
 * a long press, a drag under the Slingshot Tool, or a secondary-button drag:
 *   aimBegin(target, screenPt)  aim mode on, sim paused (`sandboxFieldAimTime.js`)
 *   aimUpdate(screenPt)         pull-back → fire direction, launch speed, Kick_Energy
 *   aimRelease()                one `impulse` command, then the run state restored
 *   aimCancel()                 run state restored, no impulse
 *
 * Pull-back fraction = pointer distance from the target's screen CoM over
 * the aim circle radius, clamped to 1, counted once the pointer moved
 * DRAG_THRESHOLD px from the aim start (a press released in place fires
 * nothing). Launch speed = `launchSpeed(frac, SimState.launchMaxSpeedPmFs)`
 * (the Speed_Cap), fired opposite to the pull (screen and sim axes agree).
 * Every targeted atom gets the same Δv in one `impulse` command, so a
 * molecule moves off with one velocity and no internal stress.
 * SimState.aimState while aiming: `{ ids, comPx, curPx, startPx, armed,
 * radiusPx, frac, speed (pm/fs), massU, kickKjMol, maxKjMol, refs }` (refs:
 * `aimReferences` bonds and barriers), read by `rendererAim.js` and the
 * Energy_Readout. The aim moves no atom: the only Command is the `impulse`
 * on release (Req 6.8); the former position-pin drag (`wasm_set_drag`) is
 * retired from the UI. Each fire is told to the `onLaunch` listeners (task
 * 32.2: the Tool_Channel's swoop) with the impulse and its Kick_Energy.
 * @module pages/sandbox/sandboxFieldAim
 */

import SimState from '#store/SimState.js';
import { createHook } from '#utils/eventHook.js';
import { wasmAddImpulse } from '#sim/wasmBridge.js';
import { screenCoM } from '#sim/renderPick.js';
import { launchSpeed } from '#pages/sandbox/sandboxFieldUnits.js';
import { pauseForAim, restoreAfterAim } from '#pages/sandbox/sandboxFieldAimTime.js';
import { kickEnergyKjMol, aimReferences } from '#pages/sandbox/sandboxFieldAimEnergy.js';
import { aimRadiusPx, impulseOf, targetIds } from '#pages/sandbox/sandboxFieldAimTarget.js';

export { MIN_FRAC, targetIds } from '#pages/sandbox/sandboxFieldAimTarget.js';

/** px the pointer moves from the aim start before the pull-back counts. */
export const DRAG_THRESHOLD = 8;

/** Whether a Slingshot aim is on. */
export const isAiming = () => Boolean(SimState.aimState);

/** @typedef {{ ids: number[], dvx: number, dvy: number, energy: number, frac: number }} Launch */
/** @type {ReturnType<typeof createHook<Launch>>} */
const launched = createHook('[aim] an onLaunch listener failed:');
/** Call `fn` after every fire, with the impulse, its Kick_Energy (kJ/mol) and pull-back. */
export const onLaunch = launched.on;

/**
 * Enter aim mode on `target` (atom id, Selection, or ids) and pause the sim
 * (Req 8.1, 8.2); a repeat call re-targets and keeps the saved run state.
 * @param {unknown} target @param {{x: number, y: number}} [screenPt]  aim start, canvas px (default: the CoM)
 * @returns {boolean} false, with nothing changed, when the target has no atom
 */
export function aimBegin(target, screenPt) {
  const ids = targetIds(target);
  if (!ids.length) return false;
  const atoms = SimState.atoms ?? [];
  const byId = new Map(atoms.map((a) => [a.id, a]));
  const massU = ids.reduce((m, id) => m + (byId.get(id)?.mass ?? 0), 0);
  const com = screenCoM(ids);
  pauseForAim();
  SimState.aimState = {
    ids: new Set(ids),
    comPx: com,
    curPx: { ...com },
    startPx: screenPt ? { x: screenPt.x, y: screenPt.y } : { ...com },
    armed: false,
    radiusPx: aimRadiusPx(),
    frac: 0,
    speed: 0,
    massU,
    kickKjMol: 0,
    maxKjMol: kickEnergyKjMol(massU, launchSpeed(1, SimState.launchMaxSpeedPmFs)),
    refs: aimReferences(ids, atoms, SimState.bonds ?? []),
  };
  return true;
}

/**
 * Map the pointer at `screenPt` (canvas px) to the pull-back, launch speed
 * and Kick_Energy Σ½mᵢv² in kJ/mol (Req 8.3, 8.4). False when not aiming.
 * @param {{x: number, y: number}} screenPt @returns {boolean}
 */
export function aimUpdate(screenPt) {
  const aim = SimState.aimState;
  if (!aim || !screenPt) return false;
  const com = screenCoM(aim.ids);
  const [dx, dy] = [screenPt.x - com.x, screenPt.y - com.y];
  const len = Math.hypot(dx, dy);
  const armed =
    aim.armed ||
    Math.hypot(screenPt.x - aim.startPx.x, screenPt.y - aim.startPx.y) > DRAG_THRESHOLD;
  const pull = armed ? Math.min(len, aim.radiusPx) : 0;
  const [ux, uy] = len > 0 ? [dx / len, dy / len] : [1, 0];
  const frac = pull / aim.radiusPx;
  const speed = launchSpeed(frac, SimState.launchMaxSpeedPmFs);
  SimState.aimState = {
    ...aim,
    comPx: com,
    curPx: { x: com.x + ux * pull, y: com.y + uy * pull },
    armed,
    frac,
    speed,
    kickKjMol: kickEnergyKjMol(aim.massU, speed),
  };
  return true;
}

/** Leave aim mode and restore the run state (also recovers a pause a lost aim left). */
function endAim() {
  SimState.aimState = null;
  restoreAfterAim();
}

/**
 * Fire (Req 8.5): one `impulse` command giving every targeted atom the same
 * Δv, clamped to the Speed_Cap, sent while the sim is still paused, then the
 * run state restored (Req 8.6, 8.10), so the kick applies at the first
 * frame that runs after the aim.
 * @returns {{ ids: number[], dvx: number, dvy: number } | null} the impulse sent, or null
 */
export function aimRelease() {
  const aim = SimState.aimState;
  const kick = aim ? impulseOf(aim, SimState.launchMaxSpeedPmFs) : null;
  if (kick) wasmAddImpulse(kick.ids.length === 1 ? kick.ids[0] : kick.ids, kick.dvx, kick.dvy);
  endAim();
  if (kick) launched.emit({ ...kick, energy: aim.kickKjMol, frac: aim.frac });
  return kick;
}

/** Cancel the aim without firing and restore the run state (Req 8.6). @returns {boolean} whether an aim was on */
export function aimCancel() {
  const was = isAiming();
  endAim();
  return was;
}
