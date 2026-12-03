/**
 * The focal-depth gauge's reading and input (canvas-first-ui task 14.2,
 * Req 9.3, 20.4): the Focal_Slab read from the view settings, and the
 * track's press and drag (Pointer Events with capture, so a mouse, pen, or
 * finger works the same), scroll (no modifier needed over the gauge) and
 * keys, and the thickness buttons. Every handler writes the view settings
 * only (`setSlabDepth`, `setSlabThickness`) and sends no Command (design
 * Property 10), then re-reads them so the gauge follows at once.
 * @module components/molecules/focal-depth-gauge/focalDepthGaugeInput
 */
import SimState from '#store/SimState.js';
import { focalSlab, setSlabDepth, setSlabThickness, viewSettings } from '#sim/renderView.js';
import { depthAtGauge, depthByKey, depthByWheel, stepThickness } from '#sim/focalDepth.js';

/** @typedef {{ depth: number, thickness: number, half: number, D: number }} GaugeReading */
/** @typedef {HTMLElement & { reading: GaugeReading | null }} GaugeHost */

/** The gauge's reading: null outside the 3D view (or for a box with no depth), else the slab. */
export function gaugeReading() {
  const D = SimState.domainDepth || 0;
  const s = focalSlab(viewSettings(), D);
  return s.active ? { depth: s.depth, thickness: s.thickness, half: s.half, D } : null;
}

/** @param {GaugeReading | null} a @param {GaugeReading | null} b */
const same = (a, b) =>
  a === b || Boolean(a && b && a.depth === b.depth && a.thickness === b.thickness && a.D === b.D);

/** Re-read the view settings into `host.reading` when they changed. @param {GaugeHost} host */
export function refresh(host) {
  const r = gaugeReading();
  if (!same(r, host.reading)) host.reading = r;
}

/** Pointers dragging the track. @type {Set<number>} */
const drags = new Set();

/** Focal depth under the pointer on `track`. @param {Element} track @param {PointerEvent} e */
function depthUnder(track, e, D) {
  const r = track.getBoundingClientRect();
  return depthAtGauge(r.height > 0 ? (e.clientY - r.top) / r.height : 0.5, D);
}

/** Press on the track: capture the pointer and move the focal depth under it. */
export function onPointerDown(/** @type {GaugeHost} */ host, /** @type {PointerEvent} */ e) {
  const r = host.reading;
  const track = /** @type {HTMLElement} */ (e.currentTarget);
  if (!r || (e.button ?? 0) !== 0) return;
  e.preventDefault();
  try {
    track.setPointerCapture(e.pointerId);
  } catch {
    // A synthetic event has no active pointer to capture; the drag still works over the track.
  }
  drags.add(e.pointerId);
  track.focus({ preventScroll: true });
  setSlabDepth(depthUnder(track, e, r.D));
  refresh(host);
}

/** Drag on the track: the focal depth follows the pointer. */
export function onPointerMove(/** @type {GaugeHost} */ host, /** @type {PointerEvent} */ e) {
  const r = host.reading;
  if (!r || !drags.has(e.pointerId)) return;
  setSlabDepth(depthUnder(/** @type {Element} */ (e.currentTarget), e, r.D));
  refresh(host);
}

/** Release or cancel: the drag ends. */
export function onPointerUp(/** @type {GaugeHost} */ _host, /** @type {PointerEvent} */ e) {
  drags.delete(e.pointerId);
}

/** Scroll over the gauge: move the focal depth, scroll down = deeper. */
export function onWheel(/** @type {GaugeHost} */ host, /** @type {WheelEvent} */ e) {
  const r = host.reading;
  if (!r) return;
  e.preventDefault();
  setSlabDepth(depthByWheel(r.depth, e, r.D));
  refresh(host);
}

/** Arrow, Page and Home/End keys on the focused track (`depthByKey`). */
export function onKey(/** @type {GaugeHost} */ host, /** @type {KeyboardEvent} */ e) {
  const r = host.reading;
  const z = r && !e.altKey && !e.ctrlKey && !e.metaKey ? depthByKey(r.depth, e.key, r.D) : null;
  if (z === null) return;
  e.preventDefault();
  setSlabDepth(z);
  refresh(host);
}

/** A thickness button: one step thicker (`dir` 1) or thinner (−1). @param {number} dir */
const thickness = (dir) => (/** @type {GaugeHost} */ host) => {
  const r = host.reading;
  if (!r) return;
  setSlabThickness(stepThickness(r.thickness, dir, r.D));
  refresh(host);
};
export const onThicker = thickness(1);
export const onThinner = thickness(-1);
