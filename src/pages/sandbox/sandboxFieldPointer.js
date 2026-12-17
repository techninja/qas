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
 *   on the Focal_Slab under an empty-space tap, through addAtom. The palette's
 *   Centre_Place uses the same placer (`pagePlacer()`, task 34.1); each
 *   placement refreshes the Inspector and the pH readout.
 * - Erasing (task 30.2): the Erase_Tool's eraser (`sandboxFieldErase.js`)
 *   removes a tapped atom, or the rest of its molecule on a second tap within
 *   the Erase_Window, through removeAtom, and drops it from the Selection.
 * - Radiation (subatomic task 3.13): the Radioactive_Source's tap and beam
 *   aim, and the Geiger_Counter's tap (`sandboxFieldRadiationTools.js`);
 *   the track pick (task 13.22, `sandboxTrackPick.js`).
 * Shift+click places the armed element at the cursor with the same placer,
 * under any Tool (Req 37.8). The position-pin drag (`wasm_set_drag`) is not
 * used: atoms move only through Trap and Impulse Commands (Req 6.8).
 * The DOM listeners, one input model for mouse, pen, and touch (Req 6.9,
 * 6.10), are in `sandboxFieldPointerListen.js`. The Primary_Pointer is read
 * once (`devicePointer`, sandboxFieldTool.js, Req 28.7): it gives the Trap tool its Device_Default_Tool and the router
 * its long-press rule. Two or more pointers are the Camera (Req 34): the
 * router arbitrates from the Pointer_Count and each pointerdown's timeStamp.
 * @module pages/sandbox/sandboxFieldPointer
 */
import SimState from '#store/SimState.js';
import { updateInspectorUI } from '#sim/ui.js';
import { spawnAtWorld } from '#sim/atomSpawn.js';
import { pickAtom } from '#sim/renderPick.js';
import { createTrapTool } from '#sim/trapTool.js';
import { clusterIds } from '#pages/sandbox/sandboxFieldCluster.js';
import * as cam from '#pages/sandbox/sandboxFieldCamera.js';
import { createPointerRouter } from '#pages/sandbox/sandboxFieldRoute.js';
import { devicePointer } from '#pages/sandbox/sandboxFieldTool.js';
import { aimBegin, aimCancel, aimRelease, aimUpdate } from '#pages/sandbox/sandboxFieldAim.js';
import { getAtomById, removeAtom } from '#sim/atomManager.js';
import { createPlacer, onAtomPlaced } from '#pages/sandbox/sandboxFieldPlace.js';
import { createEraser } from '#pages/sandbox/sandboxFieldErase.js';
import { armed } from '#pages/sandbox/sandboxPalette.js';
import { listenPointer } from '#pages/sandbox/sandboxFieldPointerListen.js';
import { emitAim } from '#pages/sandbox/sandboxFieldRadiation.js';
import { createRadiationTools } from '#pages/sandbox/sandboxFieldRadiationTools.js';
import { createTrackTap } from '#pages/sandbox/sandboxTrackPick.js';
import {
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
export { devicePointer }; // read once (Req 28.7), in sandboxFieldTool.js

/** @type {((p: { x: number, y: number }) => { id: number } | null) | null} */
let placer = null;
/** The page placer (canvas px → the armed element there), for the Centre_Place; null before the bind. */
export const pagePlacer = () => placer;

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
  // The Place_Tool's tap, Shift+click, and the Centre_Place: the armed element on the Focal_Slab.
  const place = createPlacer({ toSlab: (p) => pointerToSlab(sim, p), armed, spawn: spawnAtWorld });
  placer = place;
  // A placement selects its atom: refresh the Inspector and the pH readout, as a Selection change.
  if (sim.ownerDocument) onAtomPlaced(() => updateInspectorUI());
  // The Erase_Tool's tap: the atom, or the rest of its molecule within the Erase_Window.
  const erase = createEraser({
    moleculeOf: clusterIds,
    atomOf: getAtomById,
    remove: removeAtom,
    selection,
  });
  // The Radiation Tools (subatomic task 3.13): a source or the detector on a tap, a beam on a drag.
  const radiation = createRadiationTools((p) => pointerToSlab(sim, p));
  const router = createPointerRouter({
    pick: (p) => pickAtom(p.x, p.y, pickRadiusPx()),
    toWorld: (p, id) => pointerToWorld(sim, p, id),
    traps: pointerTrapTool(),
    camera: {
      begin: cam.cameraBegin,
      update: (id, p) => cam.cameraUpdate(id, p, sim),
      end: cam.cameraEnd,
    },
    aim: emitAim(slingshot, radiation.aim),
    selection,
    moleculeOf: clusterIds,
    longPressAim: devicePointer().longPressAim,
    place,
    erase,
    radiation: radiation.tap,
    track: createTrackTap(sim), // a tap near a drawn track picks it (subatomic task 13.22)
  });
  listenPointer(sim, router, place);
}
