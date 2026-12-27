/**
 * The Place_Tool's placement path (canvas-first-ui task 30.1; Req 37.3, 37.8,
 * 37.13; design §30). Pure over its injected dependencies (node tests).
 *
 * In the pointer router the Place_Tool is the Explore_Tool plus placing
 * (`sandboxFieldExplore.js` `downGesture`): a one-pointer drag pans the
 * Camera wherever it starts, a tap on an atom selects it by the Selection
 * model (no atom is placed on top of another, where the overlap would blow
 * the pair apart), and a tap on empty space places the armed element at the
 * tapped point instead of emptying the Selection (`placeTap`, called on
 * pointerup). A tap is a release with no drag, no long press, and no second
 * pointer: two or more pointers are the Camera (§27), so a pinch places
 * nothing (Req 37.13).
 *
 * `createPlacer` is the page side: it maps the canvas point onto the
 * Focal_Slab (`toSlab`, `pointerToSlab`: the slab depth in the 3D view, the
 * midplane in 2D, Camera included) and spawns the armed element and charge
 * there (`spawn`, `spawnAtWorld` in `#sim/atomSpawn.js`: the default isotope
 * and the spawn velocity jitter, through the existing addAtom Command).
 * Shift+click on the canvas and the Element_Palette's Centre_Place (task
 * 34.1) run the same placer, under any Tool (Req 37.8, 43.5). Every
 * placement is told to the `onAtomPlaced` listeners: the Element_Palette's
 * recent list, Edit_Undo, the Inspector refresh, and the Tool_Channel's
 * place blip (task 32.2).
 * @module pages/sandbox/sandboxFieldPlace
 */
import { PLACE } from '#sim/trapToolRegistry.js';

/** @typedef {import('#pages/sandbox/sandboxFieldGesture.js').Pt} Pt */
/** @typedef {import('#pages/sandbox/sandboxFieldGesture.js').Gesture} Gesture */
/** @typedef {{ x: number, y: number, z: number }} SlabPoint  world pm */
/** @typedef {{ symbol: string, charge: number }} Armed  the element and charge to place */
/** @typedef {{ id: number }} PlacedAtom */
/** @typedef {{ atom: PlacedAtom, symbol: string, charge: number, at: SlabPoint }} Placement */

/** True for a Tool under which an empty-space tap places. @param {string} toolId */
export const placesOnTap = (toolId) => toolId === PLACE;

/**
 * Run the place path for the released tap `g` under the Tool `toolId`: an
 * empty-space tap under the Place_Tool calls `place` at the down point.
 * @param {((p: Pt) => unknown) | undefined} place @param {string} toolId @param {Gesture} g
 * @returns {boolean} true when it placed (the tap is used up)
 */
export function placeTap(place, toolId, g) {
  if (!place || !placesOnTap(toolId) || g.atomId >= 0) return false;
  place({ x: g.p0.x, y: g.p0.y });
  return true;
}

/** @type {Set<(p: Placement) => void>} */
const listeners = new Set();

/**
 * Call `fn` after every placement, with the atom, its element, charge, and
 * world point: the hook for the Element_Palette and the audio place blip.
 * @param {(p: Placement) => void} fn
 * @returns {() => void} unsubscribe
 */
export function onAtomPlaced(fn) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/**
 * The placer: canvas point → the armed element on the Focal_Slab there.
 * @param {{ toSlab: (p: Pt) => SlabPoint, armed: () => Armed,
 *   spawn: (symbol: string, at: SlabPoint, charge: number) => PlacedAtom | null }} deps
 * @returns {(p: Pt) => PlacedAtom | null} the placed atom, or null (no element armed)
 */
export function createPlacer({ toSlab, armed, spawn }) {
  return (p) => {
    const { symbol, charge } = armed();
    if (!symbol) return null;
    const at = toSlab(p);
    const atom = spawn(symbol, at, charge);
    if (!atom) return null;
    for (const fn of listeners) {
      try {
        fn({ atom, symbol, charge, at });
      } catch (e) {
        console.warn('[place] an onAtomPlaced listener failed:', e);
      }
    }
    return atom;
  };
}
