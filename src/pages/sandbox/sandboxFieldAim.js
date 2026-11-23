/**
 * Slingshot aim and single-atom drag while the pointer moves, and the launch
 * impulse on release (split from sandboxEventsField.js).
 *
 * Energy model:
 *   A fixed aim circle of radius aimRadiusPx() is drawn around the cluster CoM.
 *   Dragging to the edge = SimState.launchMaxSpeedPmFs pm/fs launch speed.
 *   Log scale within that circle: v(frac) = exp(frac × ln(maxSpeed+1)) − 1 pm/fs.
 *   Displayed energy = ½mv² in eV for the actual cluster mass — so Ar shows
 *   40× more eV than H at the same drag distance (same speed, more mass).
 *   Slingshot convention: drag direction reversed for fire vector.
 * @module pages/sandbox/sandboxFieldAim
 */

import SimState from '#store/SimState.js';
import { wasmAddImpulse, wasmSetDrag, wasmSetSlowmo } from '#sim/wasmBridge.js';
import { screenCoM, dragTarget } from '#sim/renderView.js';

const DRAG_THRESHOLD = 8; // px before tap becomes aim
const AIM_TIME_SCALE = 0.08; // sim speed while aiming

/**
 * Compute aim radius in px — fixed visual circle, always reachable from center.
 * Capped so it fits even on small canvases.
 */
function aimRadiusPx() {
  const canvas = document.getElementById('simCanvas');
  if (!canvas) return 120;
  return Math.min(140, Math.min(canvas.width, canvas.height) * 0.32);
}

/**
 * Pointer move at canvas point `p`: enter aim mode past the drag threshold
 * and update SimState.aimState, or drag a single atom through the kernel.
 * @param {{x: number, y: number}} p
 * @param {boolean} aiming  Whether aim mode is already on.
 * @returns {boolean} the new aiming flag
 */
export function pointerMove(p, aiming) {
  const ids =
    SimState.selectedMoleculeIds.size > 1
      ? SimState.selectedMoleculeIds
      : new Set([SimState.selectedAtomId]);
  // Screen-space center of mass (projected view of the last frame).
  const com = screenCoM(ids);
  const rPx = aimRadiusPx();

  // Drag vector from CoM (not from tapDownPos) — circle is always centered on atom
  const dvx = p.x - com.x;
  const dvy = p.y - com.y;
  const lenFromCom = Math.hypot(dvx, dvy);

  if (!aiming && lenFromCom > DRAG_THRESHOLD) {
    aiming = true;
    SimState.timeScale = AIM_TIME_SCALE;
    wasmSetSlowmo(AIM_TIME_SCALE);
  }

  if (aiming) {
    // Clamp drag to aim circle boundary so energy is bounded
    const clampedLen = Math.min(lenFromCom, rPx);
    const ux = lenFromCom > 0 ? dvx / lenFromCom : 1;
    const uy = lenFromCom > 0 ? dvy / lenFromCom : 0;
    SimState.aimState = {
      ids,
      comPx: com,
      // curPx is the clamped drag point (for arrow tail display)
      curPx: { x: com.x + ux * clampedLen, y: com.y + uy * clampedLen },
      radiusPx: rPx,
      frac: clampedLen / rPx,
    };
  } else if (SimState.selectedMoleculeIds.size <= 1) {
    // Single atom direct drag — send the target to the kernel only. The
    // kernel applies it as a force; positions come back through the mirror
    // in stepPhysicsWasm, never from here (Req 14.8).
    // Convert canvas px → domain pm (account for domain centering offset)
    const atom = SimState.atoms.find((a) => a.id === SimState.selectedAtomId);
    const target = atom && dragTarget(atom.id, p.x, p.y);
    if (target) {
      wasmSetDrag(atom.id, target[0], target[1]);
      SimState.draggingAtomId = atom.id;
    }
  }
  return aiming;
}

/** Fire the aimed cluster: impulse opposite to the drag, log-scale speed. */
export function fireAim() {
  const { ids, comPx, curPx, frac } = SimState.aimState;
  if (!(frac > 0.01)) return;
  // Log-scale speed: 0→1 maps 0→launchMaxSpeedPmFs pm/fs
  const maxV = SimState.launchMaxSpeedPmFs;
  const speed = Math.exp(frac * Math.log(maxV + 1)) - 1; // pm/fs

  // Slingshot: fire direction is OPPOSITE to drag direction from CoM
  const dvx = curPx.x - comPx.x;
  const dvy = curPx.y - comPx.y;
  const len = Math.hypot(dvx, dvy);
  if (len > 0) {
    const ux = -dvx / len;
    const uy = -dvy / len;
    for (const id of ids) {
      wasmAddImpulse(id, ux * speed, uy * speed);
    }
  }
}
