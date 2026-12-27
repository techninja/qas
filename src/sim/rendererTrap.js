/**
 * Trap visualization pass (canvas-first-ui task 19.7; Req 24.1–24.12;
 * design §13, §20). For each Trap held by a grab Tool (Optical_Tweezer,
 * AFM_Tip, Force_Hand) it draws:
 * - a Tether from the trapped atom, or the molecule's mass-weighted centre
 *   of mass, to the Trap target, coloured by Tool, its width and glow
 *   growing with |F| / cap up to the Force_Cap;
 * - a force-field hint around the anchor whose size and opacity follow
 *   |F| / cap, so a pull shows even when the atom barely moves (the
 *   piconewton tweezer), animated unless reduced motion is asked for;
 * - a readout beside the target: the force (pN below 1 nN, nN at or
 *   above) and the work added since the grab (ΔW = External_Work now − at
 *   the grab, damping work included; it counts every Trap and Impulse).
 * The Force_Hand draws the "impossible force" style. The Slingshot aim draws
 * the same hint (`rendererAim.js`).
 *
 * View-only (Req 24.8): it reads the held Traps (`heldTraps()` of the page
 * Trap tool), the Snapshot atoms and External_Work, computes the force with
 * the kernel formula (`rendererTrapModel.js`), and sends no Command. The
 * anchor's image near the view's wrap centre (`view.center`, the view focus
 * or the locality region's centre: where its atoms are drawn) and the
 * target's image near the anchor are projected through the drawn view's
 * transform (`view.xf`) at the anchor's depth, so the pass draws in the 2D
 * and 3D views (Req 24.7). A Trap whose atoms are all missing from the
 * Snapshot (the frame after a clear) is skipped. `renderer.js` calls it
 * after the atoms and before the aim arrow.
 * @module sim/rendererTrap
 */
import { wasmExtWork } from '#sim/wasmBridge.js';
import { mic } from '#sim/renderCull.js';
import { worldToScreen } from '#sim/renderTransform.js';
import { pointerTrapTool } from '#pages/sandbox/sandboxFieldPointer.js';
import { trapAnchor, trapForce } from '#sim/rendererTrapModel.js';
import { fieldHintStyle, formatTrapReadout, tetherStyle } from '#sim/rendererTrapStyle.js';
import {
  drawFieldHint,
  drawReadout,
  drawTether,
  hintPhase,
  reducedMotion,
} from '#sim/rendererTrapDraw.js';

export * from '#sim/rendererTrapStyle.js';
export { MAX_TRAP_MEMBERS, trapAnchor, trapForce } from '#sim/rendererTrapModel.js';

/** @typedef {import('#sim/trapToolHeld.js').TrapView} TrapView */
/**
 * @typedef {{ xf: import('#sim/renderTransform.js').ViewTransform, focus: number[], box: number[],
 *   center?: number[] }} ViewLike  `center`: the wrap centre of the drawn atoms (renderView.js)
 */
/**
 * @typedef {object} Tether  one Trap as drawn
 * @property {TrapView} trap
 * @property {{ x: number, y: number }} a  anchor, canvas px
 * @property {{ x: number, y: number }} b  target, canvas px
 * @property {import('#sim/rendererTrapModel.js').TrapForce} force
 * @property {import('#sim/rendererTrapStyle.js').TetherStyle} tether
 * @property {import('#sim/rendererTrapStyle.js').FieldHintStyle} hint
 */

/**
 * The drawn geometry and styles of Trap `t` in `view`, or null when none of
 * its atoms is in the Snapshot atoms `worldById`.
 * @param {TrapView} t @param {ViewLike} view @param {Map<number, any>} worldById
 * @returns {Tether | null}
 */
export function tetherOf(t, view, worldById) {
  const box = view.box;
  const anchor = trapAnchor(t.ids, worldById, box);
  if (!anchor || !Number.isFinite(t.target.x) || !Number.isFinite(t.target.y)) return null;
  const force = trapForce(t, anchor, box);
  const [fx, fy, fz = 0] = view.center ?? view.focus;
  const ax = fx + mic(anchor.x - fx, box[0]);
  const ay = fy + mic(anchor.y - fy, box[1]);
  const az = fz + mic(anchor.z - fz, box[2] ?? 0);
  const [sax, say] = worldToScreen(view.xf, ax, ay, az);
  const [sbx, sby] = worldToScreen(view.xf, ax - force.dx, ay - force.dy, az);
  const [tether, hint] = [tetherStyle(force.frac, t.toolId), fieldHintStyle(force.frac, t.toolId)];
  return { trap: t, a: { x: sax, y: say }, b: { x: sbx, y: sby }, force, tether, hint };
}

/**
 * @typedef {object} TrapPassOpts
 * @property {TrapView[]} [traps]  default: the page Trap tool's `heldTraps()`
 * @property {number | null} [work]  External_Work now, kJ/mol (default: the newest Snapshot's)
 * @property {number} [now]  wall clock of the animation, ms (default `performance.now()`)
 * @property {boolean} [still]  hold the animation (default: prefers-reduced-motion)
 */

/**
 * Draw every held Trap's hint, Tether, and readout.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ view: ViewLike, worldById: Map<number, any>, w: number, h: number }} g
 *   the drawn view, the Snapshot atoms by id, and the canvas size (renderer.js frame geometry)
 * @param {TrapPassOpts} [opts]
 * @returns {Tether[]} what was drawn
 */
export function drawTraps(ctx, g, opts = {}) {
  const traps = opts.traps ?? pointerTrapTool().heldTraps();
  if (!traps.length) return [];
  const work = opts.work !== undefined ? opts.work : wasmExtWork();
  const now = opts.now ?? performance.now();
  const still = opts.still ?? reducedMotion();
  /** @type {Tether[]} */
  const drawn = [];
  for (const t of traps) {
    const d = tetherOf(t, g.view, g.worldById);
    if (!d) continue;
    const phase = hintPhase(d.hint.period, now, still);
    drawFieldHint(ctx, d.a, d.hint, phase);
    drawTether(ctx, d.a, d.b, d.tether, phase);
    const text = formatTrapReadout(
      d.force.mag,
      work === null || work === undefined ? NaN : work - t.workAtGrab,
    );
    drawReadout(ctx, d.b, text, d.tether.colour, g.w, g.h);
    drawn.push(d);
  }
  return drawn;
}
