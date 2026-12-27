/**
 * Shared setup for the `<app-toolbar>` browser tests: the component CSS, a
 * 1280 × 700 mount layer at the viewport origin (like #toolbarMount on the
 * 1280 px viewport, where the full bar fits with no overflow), a
 * narrower layer and viewport (`mountAt`, `setWidth`), an in-memory
 * `ui.tool` store for the injected Trap tool, and timing helpers.
 * The toolbar's own `ui.toolbar` record uses the real local storage and is
 * removed by `unmount`.
 * @module components/organisms/app-toolbar/appToolbarTestKit
 */
import { resetMouse, setViewport } from '@web/test-runner-commands';
import { createTrapTool } from '#sim/trapTool.js';
import './app-toolbar.js';

export const LAYER = { width: 1280, height: 700 };
export const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));
export const settle = async () => (await frame(), frame());
/** @param {number} ms */
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const stored = () => JSON.parse(localStorage.getItem('ui.toolbar') ?? 'null');

/** In-memory Web Storage for `ui.tool`. */
export function memoryStorage() {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

/** Load the toolbar CSS and size the viewport (call from `before`). */
export async function setup() {
  await setViewport({ width: 1280, height: 800 });
  const load = (f) =>
    new Promise((ok, fail) => {
      const link = Object.assign(document.createElement('link'), {
        rel: 'stylesheet',
        onload: ok,
        onerror: fail,
      });
      link.href = new URL(`./${f}.css`, import.meta.url).href;
      document.head.append(link);
    });
  const sheets = [
    'app-toolbar',
    'app-toolbar-items',
    'app-toolbar-labels',
    'app-toolbar-tab',
    'app-toolbar-brand',
    'app-toolbar-palette',
    'app-toolbar-palette-centre',
    'app-toolbar-radiation',
    'app-toolbar-audio',
  ];
  await Promise.all(sheets.map(load)); // appended in components.css order
}

/** @type {HTMLElement | null} */
let layer = null;

/**
 * Mount a toolbar. `trapTool` is a real `createTrapTool` on `storage`;
 * `fullscreen` is `fullscreenSupported` (on by default, so every item renders).
 * @param {{ attrs?: string, content?: string, storage?: ReturnType<typeof memoryStorage>,
 *   fullscreen?: boolean }} [opts]
 */
export async function mount({
  attrs = '',
  content = '',
  storage = memoryStorage(),
  fullscreen = true,
} = {}) {
  layer?.remove();
  layer = document.createElement('div');
  layer.style.cssText = `position:fixed;inset:0 auto auto 0;width:${LAYER.width}px;height:${LAYER.height}px`;
  layer.innerHTML = `<app-toolbar ${attrs}>${content}</app-toolbar>`;
  const el = /** @type {any} */ (layer.querySelector('app-toolbar'));
  const trapTool = createTrapTool({ storage });
  Object.assign(el, { trapTool, fullscreenSupported: fullscreen });
  document.body.append(layer);
  await settle();
  return {
    el,
    trapTool,
    storage,
    root: /** @type {HTMLElement} */ (el.querySelector('[data-tb-root]')),
  };
}

/** True after `setWidth` changed the viewport; `unmount` restores it. */
let resized = false;

/**
 * Size the viewport and the mounted toolbar's layer to `width` px (like
 * #toolbarMount on that viewport), then let the overflow refit.
 * @param {HTMLElement} el - The `<app-toolbar>`. @param {number} width @param {number} [height]
 */
export async function setWidth(el, width, height = 1024) {
  await setViewport({ width, height });
  resized = true;
  /** @type {HTMLElement} */ (el.parentElement).style.width = `${width}px`;
  await settle();
}

/** `mount`, then `setWidth`. @param {number} width @param {Parameters<typeof mount>[0]} [opts] @param {number} [height] */
export async function mountAt(width, opts, height) {
  const m = await mount(opts);
  await setWidth(m.el, width, height);
  return m;
}

/** Remove the toolbar, its record, and any held mouse button; restore the viewport. */
export async function unmount() {
  layer?.remove();
  layer = null;
  localStorage.removeItem('ui.toolbar');
  localStorage.removeItem('ui.tool');
  await resetMouse();
  if (resized) await setViewport({ width: 1280, height: 800 });
  resized = false;
}

/** Keys of the toolbar buttons inside `el`, in DOM order. @param {Element} el */
export const keysIn = (el) =>
  [...el.querySelectorAll('[data-toolbar-item]')].map(
    (b) => /** @type {HTMLElement} */ (b).dataset.toolbarItem,
  );

/** @param {Element} root @param {string} key */
export const item = (root, key) =>
  /** @type {HTMLElement} */ (root.querySelector(`[data-toolbar-item="${key}"]`));

/** Record the `type` events the toolbar fires. @param {Element} el @param {string} type */
export function record(el, type) {
  /** @type {any[]} */
  const seen = [];
  el.addEventListener(type, (e) => seen.push(/** @type {CustomEvent} */ (e).detail));
  return seen;
}
