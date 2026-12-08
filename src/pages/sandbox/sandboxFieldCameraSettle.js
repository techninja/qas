/**
 * The Camera's spring-back on release (canvas-first-ui task 28.4; Req 36.5,
 * 36.6; design §29): ease the view from where a gesture left it to the
 * settled Camera over SETTLE_MS with an ease-out cubic, the zoom in log
 * units and the pan in pm, writing the view settings once per animation
 * frame. The page's render loop draws every frame whether or not the sim is
 * paused (Req 26 freezes readouts, not the Camera), so the settle is drawn
 * through the existing redraw path. Without `requestAnimationFrame` (node)
 * the settled Camera is written at once. View-only: no Command.
 * @module pages/sandbox/sandboxFieldCameraSettle
 */

/** @typedef {{ zoom: number, panX: number, panY: number }} Camera */

/** Spring-back duration, ms (the 200–300 ms band of a native rubber-band). */
export const SETTLE_MS = 250;

/** Ease-out cubic on [0, 1]: fast off the stretch, gentle into the bound. */
export const easeOut = (t) => 1 - (1 - t) ** 3;

/**
 * The Camera a fraction `e` of the way from `a` to `b` (the zoom
 * geometrically, so the drawn scale moves evenly).
 * @param {Camera} a @param {Camera} b @param {number} e
 * @returns {Camera}
 */
export function lerpCamera(a, b, e) {
  const zoom = a.zoom > 0 && b.zoom > 0 ? a.zoom * (b.zoom / a.zoom) ** e : b.zoom;
  return { zoom, panX: a.panX + (b.panX - a.panX) * e, panY: a.panY + (b.panY - a.panY) * e };
}

/** True when `a` and `b` are the same Camera. @param {Camera} a @param {Camera} b */
export const sameCamera = (a, b) => a.zoom === b.zoom && a.panX === b.panX && a.panY === b.panY;

/** The running settle's frame request and identity, or null. @type {{ id: unknown, token: object } | null} */
let run = null;

const now = () => globalThis.performance?.now?.() ?? Date.now();

/** Stop a running settle where it is (a new gesture, a refit, a scene load). */
export function cancelSettle() {
  if (run) globalThis.cancelAnimationFrame?.(/** @type {number} */ (run.id));
  run = null;
}

/** True while a settle runs. */
export const settling = () => run !== null;

/**
 * Ease from `from` to `to`, calling `write` with each frame's Camera and
 * last with `to` exactly. A running settle is replaced; `from` equal to
 * `to` writes nothing.
 * @param {Camera} from @param {Camera} to @param {(cam: Camera) => void} write
 */
export function settleTo(from, to, write) {
  cancelSettle();
  if (sameCamera(from, to)) return;
  const raf = globalThis.requestAnimationFrame;
  if (typeof raf !== 'function') {
    write({ ...to });
    return;
  }
  const t0 = now();
  const token = {};
  const step = () => {
    if (run?.token !== token) return;
    const t = Math.min(1, (now() - t0) / SETTLE_MS);
    if (t >= 1) {
      run = null;
      write({ ...to });
    } else {
      write(lerpCamera(from, to, easeOut(t)));
      run = { id: raf(step), token };
    }
  };
  run = { id: raf(step), token };
}
