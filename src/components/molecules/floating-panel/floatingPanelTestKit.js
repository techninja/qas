/**
 * Shared browser-test helpers for <floating-panel>: its stylesheets, a
 * 600 × 400 mount layer at the viewport origin (like #panelLayer), and
 * pointer helpers that press at an element's centre.
 * @module components/molecules/floating-panel/floatingPanelTestKit
 */
import { sendMouse } from '@web/test-runner-commands';
import './floating-panel.js';

export const KEY = 'ui.panel.t';
export const LAYER = { width: 600, height: 400 };
export const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
export const settle = async () => (await frame(), frame());
export const stored = () => JSON.parse(localStorage.getItem(KEY) ?? 'null');
export const $ = (el, sel) => el.querySelector(sel);
export const root = (el) => $(el, '[data-fp-root]');
export const box = (el) => el.getBoundingClientRect();
/** The panel stylesheets, in components.css order. */
export const PANEL_CSS = [
  './floating-panel.css',
  './floating-panel-states.css',
  './floating-panel-head.css',
];

/** Load the panel stylesheets (and any extra ones) once. @param {string[]} [extra] */
export async function loadStyles(extra = []) {
  for (const href of [...PANEL_CSS, ...extra]) {
    const link = Object.assign(document.createElement('link'), { rel: 'stylesheet' });
    link.href = new URL(href, import.meta.url).href;
    document.head.append(link);
    await new Promise((r) => (link.onload = r));
  }
}

/** @type {HTMLElement | null} */
let layer = null;

/**
 * Mount panels in a fresh layer; returns the first one.
 * @param {string} [attrs] @param {string} [content] @param {string} [more] - Extra markup.
 */
export async function mount(attrs = '', content = '<p class="c">hello</p>', more = '') {
  layer?.remove();
  layer = document.createElement('div');
  layer.style.cssText = `position:fixed;inset:0 auto auto 0;width:${LAYER.width}px;height:${LAYER.height}px`;
  layer.innerHTML = `<floating-panel panel-id="t" label="Inspector" ${attrs}>${content}</floating-panel>${more}`;
  document.body.append(layer);
  await settle();
  return /** @type {any} */ (layer.querySelector('floating-panel'));
}

export function unmount() {
  layer?.remove();
  layer = null;
  localStorage.removeItem(KEY);
}

/** The centre of `el`, in whole viewport px. @param {Element} el @returns {[number, number]} */
export function centre(el) {
  const r = box(el);
  return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)];
}

/**
 * Press at `el`'s centre, move by each [dx, dy] in turn, and release.
 * @param {Element} el @param {[number, number][]} moves @param {() => unknown} [during]
 */
export async function drag(el, moves, during) {
  const [sx, sy] = centre(el);
  await sendMouse({ type: 'move', position: [sx, sy] });
  await sendMouse({ type: 'down' });
  for (const [dx, dy] of moves) await sendMouse({ type: 'move', position: [sx + dx, sy + dy] });
  await settle();
  await during?.();
  await sendMouse({ type: 'up' });
  await settle();
}
