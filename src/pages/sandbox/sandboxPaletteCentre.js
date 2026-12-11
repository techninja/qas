/**
 * The Element_Palette's Centre_Place (canvas-first-ui task 34.1; Req 43.8–
 * 43.10, 43.16, 17.2; design §36): the keyboard path that replaced the
 * retired "+ Spawn" button. Activating the palette's "Place O at centre"
 * button places the armed element and charge at the Free_Point nearest the
 * Fit_Rect centre (`centrePlacePoint`, rings one pick radius apart), through
 * the page placer (`pagePlacer()`): the Focal_Slab depth in 3D, the
 * midplane in 2D, the addAtom Command, the new atom selected, and the
 * `onAtomPlaced` listeners (the recent list, Edit_Undo, the place blip).
 *
 * A candidate is a Free_Point when `pickAtom` finds no drawn atom within the
 * pick radius and no Centre_Place point placed since the last drawn frame
 * (a new `lastView()`) lies within it, so two presses inside one frame do
 * not stack two atoms on the centre before the first is drawn. With no
 * Free_Point nothing is placed and the palette's polite status line says
 * so; a placement or a palette render clears it. The palette stays open and
 * focus stays on the button (a re-render puts it on the new one), so
 * repeated presses add more atoms.
 * @module pages/sandbox/sandboxPaletteCentre
 */
import SimState from '#store/SimState.js';
import { lastView, pickAtom } from '#sim/renderPick.js';
import { fitRectIn } from '#sim/renderTransform.js';
import { centrePlacePoint } from '#utils/centrePlace.js';
import { pagePlacer, pickRadiusPx } from '#pages/sandbox/sandboxFieldPointer.js';
import { boxOf } from '#pages/sandbox/sandboxPalette.js';
import { NO_FREE_SPOT } from '#pages/sandbox/sandboxPaletteView.js';

/** @typedef {{ x: number, y: number }} Pt canvas px */

/** The Centre_Place points placed since the view `view` was drawn. */
let since = { view: /** @type {unknown} */ (null), pts: /** @type {Pt[]} */ ([]) };

/**
 * Place the armed element at the Free_Point nearest the Fit_Rect centre of
 * `canvas` (the sim canvas, canvas px).
 * @param {{ width: number, height: number } | null} canvas
 * @returns {{ point: Pt | null, atom: { id: number } | null }} the chosen point (null: no
 *   Free_Point) and the placed atom (null: nothing placed)
 */
export function centrePlace(canvas) {
  const place = pagePlacer();
  if (!canvas || !place) return { point: null, atom: null };
  const view = lastView();
  if (since.view !== view) since = { view, pts: [] };
  const r = pickRadiusPx();
  const near = (/** @type {Pt} */ p) => since.pts.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < r);
  const isFree = (/** @type {Pt} */ p) => !pickAtom(p.x, p.y, r) && !near(p);
  const point = centrePlacePoint(fitRectIn(canvas, SimState.fitRect), isFree, r);
  const atom = point ? place(point) : null;
  if (atom && point) since.pts.push(point);
  return { point, atom };
}

/**
 * Bind the palette's Centre_Place button (delegated, since the palette
 * re-renders): place, update the status line, keep focus on the button.
 * @param {Document} [doc]
 */
export function bindCentrePlace(doc = document) {
  const box = boxOf(doc);
  box?.addEventListener('click', (e) => {
    if (!(/** @type {Element} */ (e.target).closest?.('[data-palette-centre]'))) return;
    const { point } = centrePlace(/** @type {any} */ (doc.getElementById('simCanvas')));
    const status = box.querySelector('[data-palette-status]');
    if (status) status.textContent = point ? '' : NO_FREE_SPOT;
    /** @type {HTMLElement | null} */ (box.querySelector('[data-palette-centre]'))?.focus();
  });
}
