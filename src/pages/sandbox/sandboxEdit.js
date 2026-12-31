/**
 * The page side of scene editing (canvas-first-ui task 30.2; Req 37.5, 37.6,
 * 37.9, 38.11; design §30): the page's Edit_Undo and the erase flash.
 *
 * - Edit_Undo (`pageUndo`, `sceneEditUndo.js`) records every placement
 *   (`onAtomPlaced`: the Place_Tool and Shift+click) and every erase
 *   (`onAtomErased`), undoes the last one from the Build context's Undo
 *   (`undoLastEdit`, the `undo` toolbar action) through `removeAtom` and
 *   `createAtomPm`, the existing removeAtom and addAtom Commands, and keeps
 *   the toolbar's `canUndo` in step, so Undo is enabled only while there is
 *   something to undo. A Snapshot epoch names the scene (`bridge.lastEpoch`),
 *   so a scene load, reset, or clear leaves nothing to undo.
 * - The erase flash: each erased atom leaves a short warning-red ring at the
 *   point it was drawn (`SimState.waves`, drawn by `drawWavefronts`), so a
 *   user sees what just went, and that a second tap now takes the rest.
 * @module pages/sandbox/sandboxEdit
 */
import SimState from '#store/SimState.js';
import { createAtomPm, getAtomById, removeAtom } from '#sim/atomManager.js';
import { lastView } from '#sim/renderPick.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { createEditUndo } from '#sim/sceneEditUndo.js';
import { ERASING_TINT } from '#utils/modeChip.js';
import { onAtomPlaced } from '#pages/sandbox/sandboxFieldPlace.js';
import { onAtomErased } from '#pages/sandbox/sandboxFieldErase.js';
import { noteEdit } from '#sim/experimentState.js';

/** @type {(HTMLElement & { canUndo?: boolean }) | null} the toolbar whose Undo follows the record */
let toolbar = null;
/** @type {ReturnType<typeof createEditUndo> | null} */
let undo = null;

/** Mirror `canUndo` into the toolbar (an unchanged value does not re-render). */
const sync = () => {
  if (toolbar) toolbar.canUndo = pageUndo().canUndo();
};

/** The page's Edit_Undo, over the existing addAtom and removeAtom channels. */
export const pageUndo = () =>
  (undo ??= createEditUndo({
    add: (a) => createAtomPm(a.symbol, a, a.vx, a.vy, a.mass, a.charge, a.vz),
    remove: removeAtom,
    exists: (id) => getAtomById(id) !== null,
    scene: () => bridge.lastEpoch,
    onChange: sync,
  }));

/**
 * Run the Build context's Undo (the per-frame Inspector refresh, `renderInspectors`, shows
 * the change). @returns {import('#sim/sceneEditUndo.js').UndoResult | null}
 */
export const undoLastEdit = () => pageUndo().undo();

/** A warning-red ring where each erased atom was last drawn (canvas px). @param {{ ids: number[] }} e */
function flash({ ids }) {
  const drawn = lastView()?.atoms ?? [];
  for (const id of ids) {
    const a = drawn.find((/** @type {any} */ v) => v.id === id);
    if (a)
      SimState.waves.push({ x: a._sx, y: a._sy, r: 6, maxR: 60, alpha: 0.9, color: ERASING_TINT });
  }
}

/**
 * Record the edits for Edit_Undo, flash each erase, and keep `tb.canUndo`
 * in step. Bound once by the page (`bindToolbar`).
 * @param {HTMLElement & { canUndo?: boolean }} tb
 * @returns {() => void} unbind
 */
export function bindEdit(tb) {
  toolbar = tb;
  const u = pageUndo();
  const offs = [
    onAtomPlaced(({ atom }) => (u.noteAdd(atom.id), noteEdit())),
    // The rest of a molecule (a second tap) joins its first atom's erase: one Undo restores both.
    onAtomErased((e) => (u.noteErase(e.atoms, e.kind === 'molecule'), flash(e), noteEdit())),
  ];
  sync();
  return () => {
    offs.forEach((off) => off());
    toolbar = null;
  };
}

/** Re-read whether there is something to undo (the toolbar's periodic sync: the epoch may change). */
export const syncUndo = sync;
