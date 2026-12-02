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
 * Shift+click still spawns the armed element at the cursor. The position-pin
 * drag (`wasm_set_drag`) is not used: atoms move only through Trap and
 * Impulse Commands (Req 6.8).
 * One input model (task 19.3, Req 6.9, 6.10): only Pointer Events, wheel,
 * and `contextmenu` (suppressed, so a secondary-button drag aims, Req 8.8)
 * are bound, `touch-action: none` is set on the canvas itself, and nothing
 * reads `pointerType`, so a mouse, pen, or touch drag sends the same Commands.
 * The Primary_Pointer is read once (`pointerProfile`, sandboxFieldTool.js,
 * Req 28.7): it gives the Trap tool its Device_Default_Tool and the router
 * its long-press rule.
 * @module pages/sandbox/sandboxFieldPointer
 */
import SimState from '#store/SimState.js';
import { updateInspectorUI } from '#sim/ui.js';
import { spawnAt } from '#sim/elementPicker.js';
import { pickAtom } from '#sim/renderPick.js';
import { createTrapTool } from '#sim/trapTool.js';
import { clusterIds } from '#pages/sandbox/sandboxFieldCluster.js';
import * as cam from '#pages/sandbox/sandboxFieldCamera.js';
import { createPointerRouter } from '#pages/sandbox/sandboxFieldRoute.js';
import { pageMatchMedia, pointerProfile } from '#pages/sandbox/sandboxFieldTool.js';
import { aimBegin, aimCancel, aimRelease, aimUpdate } from '#pages/sandbox/sandboxFieldAim.js';
import { canvasPoint, pickRadiusPx, pointerToWorld } from '#pages/sandbox/sandboxFieldPointerGeom.js';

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

/** Shift+click: spawn the armed element at canvas point `p`. @param {{ x: number, y: number }} p */
function spawnArmed(p) {
  const val = (/** @type {string} */ id) =>
    /** @type {HTMLSelectElement | null} */ (document.getElementById(id))?.value;
  const sym = val('spawnElementSelect');
  if (sym) spawnAt(sym, p.x, p.y, parseInt(val('spawnChargeSelect') ?? '0', 10));
}

/** Bind pointer down/move/up/cancel and wheel on the sim canvas. @param {HTMLCanvasElement} sim */
export function bindPointerEvents(sim) {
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
  });

  // The browser must not take touch or pen drags for scrolling or zoom.
  sim.style.touchAction = 'none';
  sim.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const p = canvasPoint(sim, e);
    if (e.shiftKey) return spawnArmed(p);
    sim.setPointerCapture?.(e.pointerId);
    router.down(e.pointerId, p, e.button);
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
