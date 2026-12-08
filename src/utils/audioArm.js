/**
 * The Audio_Arm's first-gesture listener (canvas-first-ui task 32.1; design
 * §35; Req 42.3, 42.4): on a load the stored `ui.audio.arm` arms, a one-shot
 * listener waits for the first user gesture on the page and then starts
 * audio. It holds no Web Audio itself, so nothing creates an AudioContext
 * before that gesture.
 *
 * - It listens for ARM_EVENTS on the target (the page's window) in the
 *   capture phase and passively, and never calls `preventDefault` or
 *   `stopPropagation`: the gesture still reaches its target and does what
 *   the user meant (a Tool tap, a Camera pan or pinch, a shortcut key).
 * - It starts on the first event that carries user activation (`activates`,
 *   the HTML activation-triggering input events): a mouse pointerdown, a
 *   touch or pen pointerup, or a keydown other than Escape, and, where the
 *   browser reports it, only while `navigator.userActivation.isActive`. A
 *   touch pointerdown grants no activation yet, so a touch starts on its
 *   pointerup, where the browser lets a new AudioContext run.
 * - `skip(e)` leaves an event to its own handler, neither starting nor
 *   disarming (the page skips the Audio toggle, whose click starts audio).
 * - It removes its listeners before it calls `start`, so it runs once; the
 *   returned cancel removes them without starting.
 * @module utils/audioArm
 */

/** The events that can carry the first gesture. */
export const ARM_EVENTS = Object.freeze(['pointerdown', 'pointerup', 'keydown']);

/** Capture, so no handler that stops the event hides it; passive, so it cancels nothing. */
const OPTS = Object.freeze({ capture: true, passive: true });

/**
 * Which ARM_EVENTS carry user activation (HTML: activation-triggering input events).
 * @type {Readonly<Record<string, (e: any) => boolean>>}
 */
const ACTIVATING = Object.freeze({
  pointerdown: (e) => e.pointerType === 'mouse',
  pointerup: (e) => e.pointerType !== 'mouse',
  keydown: (e) => e.key !== 'Escape',
});

/**
 * Whether `e` may start audio: an activation-triggering input event, while
 * the browser's user activation, where it reports one, is active.
 * @param {Event & { pointerType?: string, key?: string }} e
 * @param {{ userActivation?: { isActive: boolean } } | undefined} [nav]
 */
export function activates(e, nav = globalThis.navigator) {
  return Boolean(ACTIVATING[e.type]?.(e)) && (nav?.userActivation?.isActive ?? true);
}

/**
 * Call `start` once, on the first gesture on `target` that `activates`
 * and that `skip` does not leave to its own handler.
 * @param {EventTarget} target - The page's window.
 * @param {(e: Event) => void} start
 * @param {(e: Event) => boolean} [skip]
 * @returns {() => void} cancel: remove the listeners without starting
 */
export function onFirstGesture(target, start, skip = () => false) {
  const cancel = () => {
    for (const type of ARM_EVENTS) target.removeEventListener(type, on, OPTS);
  };
  /** @param {Event} e */
  function on(e) {
    if (skip(e) || !activates(e)) return;
    cancel();
    start(e);
  }
  for (const type of ARM_EVENTS) target.addEventListener(type, on, OPTS);
  return cancel;
}
