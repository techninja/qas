/**
 * The Erase_Tool's erase path (canvas-first-ui task 30.2; Req 37.5, 37.6,
 * 37.13; design §30; Property 44). Pure over its injected dependencies (node
 * tests).
 *
 * In the pointer router the Erase_Tool is the Explore_Tool plus erasing
 * (`sandboxFieldExplore.js` `PAN_TOOLS`): a one-pointer drag pans the Camera
 * wherever it starts, an empty-space tap empties the Selection, and a tap on
 * an atom erases (`eraseTap`, called on pointerup). A tap is a release with
 * no drag, no long press, and no second pointer: two or more pointers are
 * the Camera (§27), so a pinch erases nothing (Req 37.13).
 *
 * `eraseTarget` is the Selection model's tap-to-narrow in reverse: a first
 * tap targets the atom and opens the Erase_Window on the rest of its
 * molecule; a second tap within ERASE_WINDOW_MS on an atom of that rest
 * targets the whole rest, so two quick taps erase the molecule. The rest is
 * the molecule as it was at the first tap, so a molecule the first erase
 * split in two (the O of a water) still goes whole. A tap after the window,
 * or on another molecule, targets one atom again.
 *
 * `createEraser` is the page side: it applies a target through `remove`
 * (`removeAtom`, the existing removeAtom Command) one id at a time, drops
 * the erased atoms from the Selection, and tells the `onAtomErased`
 * listeners, with a copy of each atom taken before it went: Edit_Undo
 * (`sceneEditUndo.js`) and the Tool_Channel's erase blip (task 32.2).
 * @module pages/sandbox/sandboxFieldErase
 */
import { ERASE } from '#sim/trapToolRegistry.js';
import { emptySelection } from '#pages/sandbox/sandboxFieldSelect.js';

/** ms after an erase in which a tap on the rest of its molecule erases that rest (Erase_Window). */
export const ERASE_WINDOW_MS = 500;

/** @typedef {import('#pages/sandbox/sandboxFieldGesture.js').Gesture} Gesture */
/** @typedef {import('#pages/sandbox/sandboxFieldSelect.js').Selection} Selection */
/** @typedef {{ at: number, rest: ReadonlySet<number> }} EraseWindow  the last erase, ms, and its molecule's rest */
/** @typedef {{ kind: 'none' | 'atom' | 'molecule', ids: number[], window: EraseWindow | null }} EraseTarget */
/**
 * One erase: `atoms` are copies of the erased atoms (SimState records) taken before the removal.
 * @typedef {{ kind: 'atom' | 'molecule', ids: number[], atoms: { id: number }[] }} Erasure
 */

/** True for a Tool under which a tap on an atom erases. @param {string} toolId */
export const erasesOnTap = (toolId) => toolId === ERASE;

/**
 * What a tap on the atom `hitAtomId` at `now` ms erases after the window
 * `prev` (null: none open), and the window it leaves.
 * @param {EraseWindow | null | undefined} prev
 * @param {number | null | undefined} hitAtomId  -1, null, or undefined: empty space
 * @param {(id: number) => Iterable<number> | null | undefined} moleculeOf
 * @param {number} now
 * @returns {EraseTarget}
 */
export function eraseTarget(prev, hitAtomId, moleculeOf, now) {
  if (hitAtomId === null || hitAtomId === undefined || hitAtomId < 0) {
    return { kind: 'none', ids: [], window: prev ?? null };
  }
  const open = prev && now >= prev.at && now - prev.at <= ERASE_WINDOW_MS;
  if (open && prev.rest.has(hitAtomId))
    return { kind: 'molecule', ids: [...prev.rest], window: null };
  const rest = new Set(moleculeOf(hitAtomId) ?? []);
  rest.delete(hitAtomId);
  return { kind: 'atom', ids: [hitAtomId], window: rest.size ? { at: now, rest } : null };
}

/**
 * `sel` without the atoms `ids`: empty when it holds any of them, else `sel` itself.
 * @param {Selection} sel @param {Iterable<number>} ids @returns {Selection}
 */
export function pruneSelection(sel, ids) {
  for (const id of ids) if (sel.atomId === id || sel.moleculeIds.has(id)) return emptySelection();
  return sel;
}

/**
 * Run the erase path for the released tap `g` under the Tool `toolId`: a
 * tap on an atom under the Erase_Tool calls `erase` with the atom and the
 * tap's down time.
 * @param {((atomId: number, t: number) => unknown) | undefined} erase @param {string} toolId
 * @param {Gesture} g
 * @returns {boolean} true when it erased (the tap is used up)
 */
export function eraseTap(erase, toolId, g) {
  if (!erase || !erasesOnTap(toolId) || g.atomId < 0) return false;
  erase(g.atomId, g.t0);
  return true;
}

/** @type {Set<(e: Erasure) => void>} */
const listeners = new Set();

/**
 * Call `fn` after every erase, with its kind, the erased ids, and a copy of
 * each atom as it was: the hook for Edit_Undo and the audio erase blip.
 * @param {(e: Erasure) => void} fn
 * @returns {() => void} unsubscribe
 */
export function onAtomErased(fn) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/**
 * The eraser: an atom id and the tap time → the target, whose atoms still in
 * the scene it erases in order (an id already gone is skipped).
 * @param {{ moleculeOf: (id: number) => Iterable<number> | null | undefined,
 *   atomOf: (id: number) => { id: number } | null | undefined, remove: (id: number) => unknown,
 *   selection?: { get(): Selection, set(sel: Selection): void } }} deps
 * @returns {(atomId: number, t: number) => EraseTarget}
 */
export function createEraser({ moleculeOf, atomOf, remove, selection }) {
  /** @type {EraseWindow | null} */
  let win = null;
  return (atomId, t) => {
    const target = eraseTarget(win, atomId, moleculeOf, t);
    win = target.window;
    // Plain copies, taken before the removal: nothing the mirror updates later.
    const atoms = target.ids.flatMap((id) => [atomOf(id)].filter((a) => a).map((a) => ({ ...a })));
    const ids = atoms.map((a) => a.id);
    for (const id of ids) remove(id);
    if (!ids.length || target.kind === 'none') return target;
    const sel = selection?.get();
    const next = sel && pruneSelection(sel, ids);
    if (next && next !== sel) selection?.set(next);
    const erasure = { kind: target.kind, ids, atoms };
    for (const fn of listeners) {
      try {
        fn(erasure);
      } catch (e) {
        console.warn('[erase] an onAtomErased listener failed:', e);
      }
    }
    return target;
  };
}
