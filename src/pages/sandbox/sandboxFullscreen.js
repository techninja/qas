/**
 * Sandbox Fullscreen_Toggle binding (task 19.9; Req 25, design § 14).
 *
 * - `bindFullscreen(tb)` shows the toolbar's Fullscreen_Toggle only where
 *   `fullscreenApi` finds the standard or the WebKit-prefixed API (Req 25.1,
 *   25.2), and mirrors `isActive()` into `tb.fullscreen` on every change
 *   event, however fullscreen was entered or left (the toggle, Escape, the
 *   browser's own controls), so the icon and accessible name follow (25.8).
 * - `toggleFullscreen(tb)` requests fullscreen for `document.documentElement`
 *   (so the Toolbar, panels, and drawer stay visible) or exits it (25.3,
 *   25.4). The toolbar runs it inside the click, so the request keeps the
 *   user activation the browser asks for. A refused request warns and leaves
 *   the toggle on its not-fullscreen face (25.9).
 * - The canvas: entering or leaving fullscreen resizes the viewport and so
 *   #canvasContainer, and the ResizeObserver in sandboxCanvas.js
 *   (`watchResize`) resizes and redraws the canvas after that layout and
 *   before the paint (Req 25.8, 1.6). Nothing here resizes it again.
 * @module pages/sandbox/sandboxFullscreen
 */
import { fullscreenApi } from '#utils/fullscreenApi.js';

/** @typedef {import('#utils/fullscreenApi.js').FullscreenApi} FullscreenApi */
/** @typedef {HTMLElement & { fullscreen: boolean, fullscreenSupported: boolean }} FullscreenHost */

/** @param {string} what @param {unknown} [err] */
const warn = (what, err) =>
  console.warn(`[qas] fullscreen ${what} refused`, /** @type {any} */ (err)?.message ?? err ?? '');

/**
 * Enter fullscreen for the page root, or leave it, then mirror the result.
 * @param {FullscreenHost} tb - The `<app-toolbar>`.
 * @param {FullscreenApi} [api]
 * @returns {Promise<boolean>} false, with a warning, when the browser refused
 */
export function toggleFullscreen(tb, api = fullscreenApi(tb.ownerDocument)) {
  const leaving = api.isActive();
  const run = leaving ? api.exit() : api.request(tb.ownerDocument.documentElement);
  /** @param {boolean} ok */
  const mirror = (ok) => {
    tb.fullscreen = api.isActive();
    return ok;
  };
  return run.then(
    () => mirror(true),
    (err) => {
      warn(leaving ? 'exit' : 'request', err);
      return mirror(false);
    },
  );
}

/**
 * Show the Fullscreen_Toggle where supported and keep its face in step with
 * the page. Returns the cleanup.
 * @param {FullscreenHost} tb - The `<app-toolbar>`.
 * @param {FullscreenApi} [api]
 */
export function bindFullscreen(tb, api = fullscreenApi(tb.ownerDocument)) {
  const doc = tb.ownerDocument;
  const sync = () => {
    tb.fullscreen = api.isActive();
  };
  // A prefixed request the browser refuses without throwing (iPadOS Safari).
  const refused = () => {
    warn('request');
    sync();
  };
  tb.fullscreenSupported = api.supported;
  for (const t of api.changeEvents) doc.addEventListener(t, sync);
  for (const t of api.errorEvents) doc.addEventListener(t, refused);
  sync();
  return () => {
    for (const t of api.changeEvents) doc.removeEventListener(t, sync);
    for (const t of api.errorEvents) doc.removeEventListener(t, refused);
  };
}
