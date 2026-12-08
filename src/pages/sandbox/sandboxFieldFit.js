/**
 * The Zoom_Fit refit and Fit_View (canvas-first-ui task 28.4; Req 36.8,
 * 36.12–36.14, 36.16, 38.14; design §29). `refit()` reads the canvas size
 * and the docked Floating_Panels' rects, writes the Fit_Rect
 * (`SimState.fitRect`) and the Zoom_Fit scale (`SimState.pxPerPm`), and
 * moves the Camera by `refitCamera` (a fitted view re-fits, a zoomed-in one
 * keeps its drawn scale and centre point), before the caller redraws. It
 * runs from the #canvasContainer ResizeObserver (`sandboxCanvas.js`: window
 * resize, orientation change, fullscreen, header collapse), from
 * `watchDock` (a panel docks, undocks or closes), and after the 2D/3D
 * switch (`physicsControlsHandlers.js`). A refit during a camera gesture
 * re-bases the gesture; at rest the Camera is settled into the soft limits.
 * A degenerate box or a zero-size canvas keeps the last fit. View-only: no
 * Command.
 * @module pages/sandbox/sandboxFieldFit
 */
import SimState from '#store/SimState.js';
import { viewSettings } from '#sim/renderView.js';
import { fitRectIn } from '#sim/renderTransform.js';
import { FITTED, GHOST_MARGIN_FRAC, fitRect, fitScale, refitCamera } from '#sim/renderFit.js';
import { cameraOf } from '#pages/sandbox/sandboxFieldCameraMath.js';
import { cameraRebase } from '#pages/sandbox/sandboxFieldCamera.js';
import { cancelSettle } from '#pages/sandbox/sandboxFieldCameraSettle.js';
import * as R from '#pages/sandbox/sandboxFieldCameraRubber.js';

/** @typedef {import('#sim/renderFit.js').Rect} Rect */
/** @typedef {{ width: number, height: number, getBoundingClientRect?: () => DOMRect,
 *   ownerDocument?: Document }} FitCanvas */

/**
 * The `<floating-panel>` attributes whose change docks, undocks, hides
 * (Hide_All_Toggle) or closes (task 29.3) a panel.
 */
export const DOCK_ATTRS = Object.freeze(['state', 'dock', 'hidden', 'closed']);

const simCanvas = () => globalThis.document?.getElementById('simCanvas') ?? null;

/** The Zoom_Fit of the loaded scene in `rect` for the current view mode, or null. */
export const sceneFit = (/** @type {Rect} */ rect) =>
  fitScale(
    [SimState.domainW, SimState.domainH, SimState.domainDepth || 0],
    GHOST_MARGIN_FRAC,
    rect,
    viewSettings().mode === 'persp',
  );

/** The shown (neither hidden nor closed), docked panels of #panelLayer. */
const DOCKED = ':scope > floating-panel[state="docked"]:not([hidden], [closed])';

/**
 * Canvas-px rects of the shown, docked Floating_Panels in #panelLayer (the
 * panel root's box: the host is `display: contents`).
 * @param {FitCanvas} canvas @param {Document | null} [doc]
 * @returns {Rect[]}
 */
export function dockedRects(canvas, doc = canvas.ownerDocument ?? null) {
  const layer = doc?.getElementById('panelLayer');
  if (!layer || typeof canvas.getBoundingClientRect !== 'function') return [];
  const c = canvas.getBoundingClientRect();
  const kx = c.width > 0 ? canvas.width / c.width : 1,
    ky = c.height > 0 ? canvas.height / c.height : 1;
  const panels = layer.querySelectorAll(DOCKED);
  return [...panels]
    .map((p) => (p.querySelector(':scope > [data-fp-root]') ?? p).getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0)
    .map((r) => ({
      x: (r.left - c.left) * kx,
      y: (r.top - c.top) * ky,
      w: r.width * kx,
      h: r.height * ky,
    }));
}

/**
 * Recompute the Fit_Rect and the Zoom_Fit for `canvas` (#simCanvas by
 * default) and apply `refitCamera` to the view settings. The first fit of a
 * page only sets the scale, since a restored zoom is already "times the fit".
 * @param {FitCanvas | null} [canvas]
 * @returns {boolean} true when a fit was written
 */
export function refit(canvas = simCanvas()) {
  if (!(canvas?.width > 0 && canvas?.height > 0)) return false;
  const rect = fitRect(canvas, dockedRects(canvas));
  const scale = sceneFit(rect);
  if (!scale) return false;
  const first = !SimState.fitRect;
  const old = SimState.pxPerPm;
  Object.assign(SimState, { fitRect: rect, pxPerPm: scale });
  if (!first) {
    cancelSettle();
    const cam = cameraOf(viewSettings());
    const next = refitCamera(cam, old, scale);
    if (next !== cam) R.writeCamera(next);
  }
  if (!cameraRebase()) R.settleView(canvas, { animate: false });
  return true;
}

/** Fit_View (Req 38.14): zoom 1 and pan 0, the Zoom_Fit with the box centred in the Fit_Rect. */
export function fitView() {
  cancelSettle();
  R.cancelWheelSettle();
  R.writeCamera({ ...FITTED });
  cameraRebase();
}

/**
 * Frame a scene just loaded on `canvas`: the Zoom_Fit scale of its box in
 * the current Fit_Rect, then the fitted Camera when `frame` (a Lab_Gallery
 * load or a reset, Req 36.8), or the Camera kept and settled into the soft
 * limits (the boot load keeps the restored Camera, Req 36.16).
 * @param {FitCanvas} canvas @param {boolean} [frame]
 * @returns {boolean} false when the box or the canvas is degenerate
 */
export function fitScene(canvas, frame = false) {
  if (!(canvas?.width > 0 && canvas?.height > 0)) return false;
  const scale = sceneFit(fitRectIn(canvas, SimState.fitRect));
  if (!scale) return false;
  SimState.pxPerPm = scale;
  if (frame) fitView();
  else if (!cameraRebase()) R.settleView(canvas, { animate: false });
  return true;
}

/**
 * Refit and redraw when a #panelLayer panel docks, leaves its dock, or is
 * closed or hidden: docked panels overlay the canvas without resizing it,
 * so the ResizeObserver does not see them. Only the panels' own reflected
 * `state`, `dock` and `hidden` attributes count.
 * @param {() => unknown} [redraw] @param {Document | null} [doc]
 * @returns {MutationObserver | null}
 */
export function watchDock(redraw, doc = globalThis.document ?? null) {
  const layer = doc?.getElementById('panelLayer');
  if (!layer || typeof MutationObserver === 'undefined') return null;
  const mo = new MutationObserver((records) => {
    const panel = records.some(
      (r) => /** @type {Element} */ (r.target).localName === 'floating-panel',
    );
    if (panel && refit()) redraw?.();
  });
  mo.observe(layer, { subtree: true, attributes: true, attributeFilter: [...DOCK_ATTRS] });
  return mo;
}
