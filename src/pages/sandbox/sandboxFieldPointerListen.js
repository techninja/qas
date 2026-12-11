/**
 * The sim canvas's DOM listeners (split from sandboxFieldPointer.js at
 * canvas-first-ui checkpoint 35, design §17 method; Req 6.9, 6.10, 8.8,
 * 37.8): Pointer Events to the pointer router, a Shift+pointerdown to the
 * placer, and the wheel to the Camera.
 * One input model (task 19.3, Req 6.9, 6.10): only Pointer Events, wheel,
 * and `contextmenu` (suppressed, so a secondary-button drag aims, Req 8.8)
 * are bound, `touch-action: none` is set on the canvas itself, and nothing
 * reads `pointerType`, so a mouse, pen, or touch drag sends the same Commands.
 * Shift+click places the armed element at the cursor under any Tool (Req 37.8).
 * @module pages/sandbox/sandboxFieldPointerListen
 */
import { cameraWheel } from '#pages/sandbox/sandboxFieldCamera.js';
import { canvasPoint } from '#pages/sandbox/sandboxFieldPointerGeom.js';

/** @typedef {{ x: number, y: number }} Pt canvas px */

/**
 * Bind pointer down/move/up/cancel, `contextmenu`, and wheel on the sim canvas.
 * @param {HTMLCanvasElement} sim
 * @param {ReturnType<typeof import('#pages/sandbox/sandboxFieldRoute.js').createPointerRouter>} router
 * @param {(p: Pt) => unknown} place  the page placer, for Shift+click
 */
export function listenPointer(sim, router, place) {
  // The browser must not take touch or pen drags for scrolling or zoom.
  sim.style.touchAction = 'none';
  sim.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const p = canvasPoint(sim, e);
    if (e.shiftKey) return void place(p);
    sim.setPointerCapture?.(e.pointerId);
    // The event time, not the handling time, so a long frame cannot stretch the Gesture_Window.
    router.down(e.pointerId, p, e.button, e.timeStamp);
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
      cameraWheel(e, canvasPoint(sim, e), sim);
    },
    { passive: false },
  );
}
