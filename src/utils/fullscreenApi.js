/**
 * Fullscreen API wrapper (Requirement 25, design § 14): one shape over the
 * standard Fullscreen API and the WebKit-prefixed form iPadOS Safari
 * exposes. Pure: it reads and calls only what `doc` and the element passed
 * to `request` provide, so a plain object can stand in for a document.
 *
 * - Standard when `doc.fullscreenEnabled` is true: `requestFullscreen`,
 *   `exitFullscreen`, `fullscreenElement`, `fullscreenchange`.
 * - Else WebKit when `doc.webkitFullscreenEnabled` is true:
 *   `webkitRequestFullscreen`, `webkitExitFullscreen`,
 *   `webkitFullscreenElement`, `webkitfullscreenchange`.
 * - Else unsupported (iPhone Safari has no element fullscreen; neither has
 *   a frame without `allow="fullscreen"`): `supported` is false, `isActive()`
 *   is false, there are no events, and `request`/`exit` reject.
 *
 * `request` and `exit` always return a Promise. The prefixed calls return
 * nothing or throw, so a throw (or a missing method) becomes a rejection.
 * A prefixed request the browser refuses without throwing fires
 * `webkitfullscreenerror` (`errorEvents`); the standard request rejects
 * its promise instead, so `errorEvents` is empty there.
 * @module utils/fullscreenApi
 */

/**
 * @typedef {{ enabled: string, element: string, request: string, exit: string,
 *   change: readonly string[], error: readonly string[] }} ApiNames
 */
/**
 * @typedef {object} FullscreenApi
 * @property {boolean} supported - Element fullscreen is available.
 * @property {boolean} prefixed - The WebKit-prefixed form is in use.
 * @property {() => boolean} isActive - An element is in fullscreen.
 * @property {(el: Element) => Promise<void>} request - Put `el` in fullscreen.
 * @property {() => Promise<void>} exit - Leave fullscreen.
 * @property {readonly string[]} changeEvents - Document events fired on enter and exit.
 * @property {readonly string[]} errorEvents - Document events fired on a refused prefixed request.
 */

/** @type {ApiNames} */
const STANDARD = Object.freeze({
  enabled: 'fullscreenEnabled',
  element: 'fullscreenElement',
  request: 'requestFullscreen',
  exit: 'exitFullscreen',
  change: Object.freeze(['fullscreenchange']),
  error: Object.freeze([]),
});

/** @type {ApiNames} */
const WEBKIT = Object.freeze({
  enabled: 'webkitFullscreenEnabled',
  element: 'webkitFullscreenElement',
  request: 'webkitRequestFullscreen',
  exit: 'webkitExitFullscreen',
  change: Object.freeze(['webkitfullscreenchange']),
  error: Object.freeze(['webkitfullscreenerror']),
});

/** @type {readonly string[]} */
const NONE = Object.freeze([]);

/**
 * `obj[name]()` as a Promise: a missing method or a throw rejects.
 * @param {any} obj @param {string} name
 * @returns {Promise<void>}
 */
function call(obj, name) {
  try {
    if (typeof obj?.[name] !== 'function') throw new TypeError(`${name} is not available`);
    return Promise.resolve(obj[name]()).then(() => undefined);
  } catch (err) {
    return Promise.reject(err);
  }
}

/** @returns {Promise<void>} */
const unsupported = () => Promise.reject(new Error('Fullscreen is not supported'));

/**
 * The Fullscreen API of `doc`, standard first, then WebKit-prefixed.
 * @param {any} doc - A Document, or an object with the same fullscreen members.
 * @returns {FullscreenApi}
 */
export function fullscreenApi(doc) {
  const names = [STANDARD, WEBKIT].find((n) => doc?.[n.enabled] === true);
  if (!names) {
    return {
      supported: false,
      prefixed: false,
      isActive: () => false,
      request: unsupported,
      exit: unsupported,
      changeEvents: NONE,
      errorEvents: NONE,
    };
  }
  return {
    supported: true,
    prefixed: names === WEBKIT,
    isActive: () => Boolean(doc[names.element]),
    request: (el) => call(el, names.request),
    exit: () => call(doc, names.exit),
    changeEvents: names.change,
    errorEvents: names.error,
  };
}
