/**
 * Canvas pointer events (split from sandboxEventsField.js).
 *
 * Interaction model:
 *   pointerdown  → select nearest atom/molecule (no movement yet)
 *   pointermove  → once past the drag threshold, enter AIM mode:
 *                  sim slows to the aim time scale, aim arrow drawn by renderer
 *   pointerup    → fire impulse; restore timeScale
 * @module pages/sandbox/sandboxFieldPointer
 */

import SimState from '#store/SimState.js';
import { updateInspectorUI } from '#sim/ui.js';
import { spawnAt } from '#sim/elementPicker.js';
import { wasmSetDrag, wasmSetSlowmo } from '#sim/wasmBridge.js';
import { pickAtom } from '#sim/renderView.js';
import { clusterIds } from '#pages/sandbox/sandboxFieldCluster.js';
import { pointerMove, fireAim } from '#pages/sandbox/sandboxFieldAim.js';

const DOUBLE_TAP_MS = 300;

/** Select the atom or molecule under `p` (double tap picks one atom of a molecule). */
function selectAt(p) {
  // Nearest drawn atom, through the renderer's projection (2D or 3D view).
  const pick = pickAtom(p.x, p.y, 48);
  if (!pick) {
    SimState.selectedMoleculeIds.clear();
    SimState.selectedAtomId = null;
    SimState.aimState = null;
    return;
  }

  const now = Date.now();
  const isDoubleTap =
    pick.id === SimState.lastTapAtomId && now - SimState.lastTapTime < DOUBLE_TAP_MS;
  SimState.lastTapAtomId = pick.id;
  SimState.lastTapTime = now;

  const ids = clusterIds(pick.id);
  const isBonded = ids.size > 1;

  if (isDoubleTap && isBonded) {
    // Double-tap bonded → select individual atom within molecule
    SimState.selectedMoleculeIds.clear();
    SimState.selectedAtomId = pick.id;
  } else if (isBonded) {
    // Single tap bonded → select whole molecule
    SimState.selectedMoleculeIds = ids;
    SimState.selectedAtomId = pick.id;
  } else {
    SimState.selectedMoleculeIds.clear();
    SimState.selectedAtomId = pick.id;
  }

  SimState.aimState = null;
  SimState.draggingAtomId = null;
  updateInspectorUI();
}

/** Drop aim/drag state and restore the sim speed. */
function endGesture() {
  if (SimState.timeScale !== 1.0) wasmSetSlowmo(1);
  SimState.timeScale = 1.0;
}

/** Bind pointer down/move/up/cancel on the sim canvas. */
export function bindPointerEvents(sim) {
  function coords(e) {
    const r = sim.getBoundingClientRect(),
      cx = e.touches ? e.touches[0].clientX : e.clientX,
      cy = e.touches ? e.touches[0].clientY : e.clientY;
    return { x: cx - r.left, y: cy - r.top };
  }

  let tapDownPos = null;
  let aiming = false;

  sim.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    sim.setPointerCapture(e.pointerId);
    const p = coords(e);
    tapDownPos = p;
    aiming = false;

    // Shift+click: spawn armed element at cursor
    if (e.shiftKey) {
      const sym = document.getElementById('spawnElementSelect')?.value;
      const charge = parseInt(document.getElementById('spawnChargeSelect')?.value ?? '0', 10);
      if (sym) spawnAt(sym, p.x, p.y, charge);
      return;
    }
    selectAt(p);
  });

  sim.addEventListener('pointermove', (e) => {
    if (!tapDownPos || SimState.selectedAtomId === null) return;
    aiming = pointerMove(coords(e), aiming);
  });

  sim.addEventListener('pointerup', (e) => {
    sim.releasePointerCapture(e.pointerId);
    endGesture();
    if (aiming && SimState.aimState) fireAim();
    aiming = false;
    tapDownPos = null;
    SimState.aimState = null;
    SimState.draggingAtomId = null;
    wasmSetDrag(-1, 0, 0);
  });

  sim.addEventListener('pointercancel', () => {
    endGesture();
    SimState.aimState = null;
    SimState.draggingAtomId = null;
    wasmSetDrag(-1, 0, 0);
    aiming = false;
    tapDownPos = null;
  });
}
