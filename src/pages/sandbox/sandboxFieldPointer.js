/**
 * Sim-canvas pointer binding (canvas-first-ui tasks 8.6, 19.5): pointer and
 * wheel events → the pointer router (`sandboxFieldRoute.js`), wired to the page:
 * - picking: `pickAtom` (renderPick.js) over the last drawn 2D or 3D view;
 * - Traps: one page Trap tool (`pointerTrapTool()`, trapTool.js), which is
 *   also the active Tool; targets are the pointer in world pm through the
 *   drawn view's transform (`sandboxFieldPointerGeom.js`, Camera zoom and
 *   pan included), the transform `buildView` draws and picks with;
 * - Camera: `sandboxFieldCamera.js` for empty space and the wheel;
 * - Slingshot: the `aimBegin`/`aimUpdate`/`aimRelease`/`aimCancel` API of
 *   `sandboxFieldAim.js` (one aim at a time, which the router guarantees);
 * - Selection: SimState `selectedMoleculeIds`/`selectedAtomId`, with
 *   `clusterIds` as the molecule lookup; a change refreshes the Inspector.
 * - Placement (task 30.1): the Place_Tool's placer (`sandboxFieldPlace.js`)
 *   puts the Element_Palette's armed element and charge (`sandboxPalette.js`)
 *   on the Focal_Slab under an empty-space tap, through addAtom.
 * - Erasing (task 30.2): the Erase_Tool's eraser (`sandboxFieldErase.js`)
 *   removes a tapped atom, or the rest of its molecule on a second tap within
 *   the Erase_Window, through removeAtom, and drops it from the Selection.
 * Shift+click places the armed element at the cursor with the same placer,
 * under any Tool (Req 37.8). The position-pin drag (`wasm_set_drag`) is not
 * used: atoms move only through Trap and Impulse Commands (Req 6.8).
 * One input model (task 19.3, Req 6.9, 6.10): only Pointer Events, wheel,
 * and `contextmenu` (suppressed, so a secondary-button drag aims, Req 8.8)
 * are bound, `touch-action: none` is set on the canvas itself, and nothing
 * reads `pointerType`, so a mouse, pen, or touch drag sends the same Commands.
 * The Primary_Pointer is read once (`pointerProfile`, sandboxFieldTool.js,
 * Req 28.7): it gives the Trap tool its Device_Default_Tool and the router
 * its long-press rule. Two or more pointers are the Camera (Req 34): the
 * router arbitrates from the Pointer_Count and each pointerdown's timeStamp.
 * @module pages/sandbox/sandboxFieldPointer
 */
import SimState from '#store/SimState.js';
import { updateInspectorUI } from '#sim/ui.js';
import { spawnAtWorld } from '#sim/elementPicker.js';
import { pickAtom } from '#sim/renderPick.js';
import { createTrapTool } from '#sim/trapTool.js';
import { clusterIds } from '#pages/sandbox/sandboxFieldCluster.js';
import * as cam from '#pages/sandbox/sandboxFieldCamera.js';
import { createPointerRouter } from '#pages/sandbox/sandboxFieldRoute.js';
import { pageMatchMedia, pointerProfile } from '#pages/sandbox/sandboxFieldTool.js';
import { aimBegin, aimCancel, aimRelease, aimUpdate } from '#pages/sandbox/sandboxFieldAim.js';
import { getAtomById, removeAtom } from '#sim/atomManager.js';
import { createPlacer } from '#pages/sandbox/sandboxFieldPlace.js';
import { createEraser } from '#pages/sandbox/sandboxFieldErase.js';
import { armed } from '#pages/sandbox/sandboxPalette.js';
import {
  canvasPoint,
  pickRadiusPx,
  pointerToSlab,
  pointerToWorld,
} from '#pages/sandbox/sandboxFieldPointerGeom.js';

export {
  PICK_RADIUS_PX,
  canvasPoint,
  pickRadiusPx,
  pointerToWorld,
} from '#pages/sandbox/sandboxFieldPointerGeom.js';

/** @type {ReturnType<typeof pointerProfile> | null} */
let profile = null;
/** The device's pointer profile, read once at boot (Req 28.7). */
export const devicePointer = () => (profile ??= pointerProfile(pageMatchMedia()));

/** @type {ReturnType<typeof createTrapTool> | null} */
let trapTool = null;
/** The page Trap tool (active Tool `ui.tool`, else the Device_Default_Tool; held Traps), for the toolbar too. */
export const pointerTrapTool = () =>
  (trapTool ??= createTrapTool({ fallback: devicePointer().tool }));

/** The Selection in SimState; setting it refreshes the Inspector. */
const selection = {
  get: () => ({ moleculeIds: SimState.selectedMoleculeIds, atomId: SimState.selectedAtomId }),
  /** @param {import('#pages/sandbox/sandboxFieldSelect.js').Selection} sel */
  set(sel) {
    SimState.selectedMoleculeIds = sel.moleculeIds;
    SimState.selectedAtomId = sel.atomId;
    updateInspectorUI();
  },
};

/** The Slingshot for the router: the target ids and the aim start (canvas px). */
const slingshot = {
  begin: (_pid, ids, p) => void aimBegin(ids, p),
  move: (_pid, p) => void aimUpdate(p),
  release: () => void aimRelease(),
  cancel: () => void aimCancel(),
};

/** Bind pointer down/move/up/cancel and wheel on the sim canvas. @param {HTMLCanvasElement} sim */
export function bindPointerEvents(sim) {
  // The Place_Tool's tap and Shift+click: the armed element on the Focal_Slab at canvas point p.
  const place = createPlacer({ toSlab: (p) => pointerToSlab(sim, p), armed, spawn: spawnAtWorld });
  // The Erase_Tool's tap: the atom, or the rest of its molecule within the Erase_Window.
  const erase = createEraser({
    moleculeOf: clusterIds,
    atomOf: getAtomById,
    remove: removeAtom,
    selection,
  });
  const router = createPointerRouter({
    pick: (p) => pickAtom(p.x, p.y, pickRadiusPx()),
    toWorld: (p, id) => pointerToWorld(sim, p, id),
    traps: pointerTrapTool(),
    camera: {
      begin: cam.cameraBegin,
      update: (id, p) => cam.cameraUpdate(id, p, sim),
      end: cam.cameraEnd,
    },
    aim: slingshot,
    selection,
    moleculeOf: clusterIds,
    longPressAim: devicePointer().longPressAim,
    place,
    erase,
  });

  // The browser must not take touch or pen drags for scrolling or zoom.
  sim.style.touchAction = 'none';
  sim.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const p = canvasPoint(sim, e);
    if (e.shiftKey) return void place(p);
    sim.setPointerCapture?.(e.pointerId);
    // The event time, not the handling time, so a long frame cannot stretch the Gesture_Window.
    router.down(e.pointerId, p, e.button, e.timeStamp);
  });
  // The secondary-button drag aims the Slingshot, so no context menu opens over the canvas.
  sim.addEventListener('contextmenu', (e) => e.preventDefault());
  sim.addEventListener('pointermove', (e) => router.move(e.pointerId, canvasPoint(sim, e)));
  sim.addEventListener('pointerup', (e) => {
    router.up(e.pointerId);
    if (sim.hasPointerCapture?.(e.pointerId)) sim.releasePointerCapture(e.pointerId);
  });
  // A lost capture without pointerup (e.g. the canvas detached) ends the gesture like a cancel.
  for (const type of ['pointercancel', 'lostpointercapture']) {
    sim.addEventListener(type, (e) => router.cancel(/** @type {PointerEvent} */ (e).pointerId));
  }
  sim.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      cam.cameraWheel(e, canvasPoint(sim, e), sim);
    },
    { passive: false },
  );
}
