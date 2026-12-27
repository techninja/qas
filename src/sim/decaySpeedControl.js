/**
 * The Decay_Speed_Control (subatomic-expansion task 13.5; Req 42.1, 42.2,
 * 42.8, 9.4, 23.3; design Component 24): a 44 px menu button, "Decay ×10¹²"
 * or "Decay · Auto ×7.8×10⁹", that opens a menu of the presets, Auto and,
 * for a scene with its own clock, "Scene ×…"; under it the shortest-lived
 * Decaying_Nuclide present, the half-life it shows at 1× and, while the
 * factor is not 1, an Illustrative_Marker with the reason. Shown while the
 * Subatomic_Layer is on.
 *
 * `mountDecaySpeed(host)` is reusable: every mount draws the one shared
 * state (`decaySpeedState.js`), so the Inspector's composition section and
 * the Radiation_Analysis header (task 13.17) show the same choice. A choice
 * sends one `decayScale` Command through the state.
 * @module sim/decaySpeedControl
 */
import { choose, speedView, subscribe } from '#sim/decaySpeedState.js';
import { buttonText, checkedKey, choices, noteView } from '#sim/decaySpeed.js';
import { fullTierStatus, loadFullTier } from '#sim/nuclideFull.js';
import { subatomicOn } from '#sim/wasmBridgeComp.js';

let mounts = 0;

/** Set an attribute only when it changed. @param {Element} el @param {string} k @param {string} v */
function set(el, k, v) {
  if (el.getAttribute(k) !== v) el.setAttribute(k, v);
}

const MARKUP =
  '<button type="button" class="decay-speed-btn" aria-haspopup="menu" aria-expanded="false">' +
  '<span class="decay-speed-label"></span><span aria-hidden="true"> ▾</span></button>' +
  '<div class="decay-speed-menu" role="menu" aria-label="Decay speed" hidden></div>' +
  '<p class="decay-speed-note"><span class="decay-speed-text"></span> ' +
  '<span class="illustrative-tag" role="note" hidden>illustrative</span></p>';

/**
 * @typedef {{ el: HTMLElement, render: () => void, open: (on: boolean) => void,
 *   destroy: () => void }} DecaySpeedMount
 */

/**
 * Mount a Decay_Speed_Control in `host`, before `before` (else at the end).
 * Returns the element, `render` (also run on every state change and by
 * `refresh` callers when the layer switches), `open` and `destroy`.
 * @param {HTMLElement} host
 * @param {{ before?: Element | null }} [o]
 * @returns {DecaySpeedMount}
 */
export function mountDecaySpeed(host, { before = null } = {}) {
  const el = document.createElement('div');
  el.className = 'decay-speed';
  el.innerHTML = MARKUP;
  const q = (/** @type {string} */ sel) => /** @type {HTMLElement} */ (el.querySelector(sel));
  const [btn, menu, text, tag] = ['button', '[role=menu]', '.decay-speed-text', '.illustrative-tag'].map(q); // prettier-ignore
  menu.id = `decaySpeedMenu${++mounts}`;
  btn.setAttribute('aria-controls', menu.id);
  host.insertBefore(el, before && before.parentNode === host ? before : null);
  let scene = /** @type {number | null | undefined} */ (undefined);
  const items = () => /** @type {HTMLElement[]} */ ([...menu.querySelectorAll('[role=menuitemradio]')]); // prettier-ignore

  function render() {
    const v = speedView();
    if (el.hidden === subatomicOn()) el.hidden = !subatomicOn();
    // NUBASE2020's half-life text for the note: fetch the page data once (task 11.6).
    if (v.shortest && fullTierStatus() === 'idle') void loadFullTier('decaySpeed').then(render);
    if (scene !== v.sceneFactor) {
      scene = v.sceneFactor;
      menu.replaceChildren(
        ...choices(scene).map(({ key, text: label }) => {
          const b = document.createElement('button');
          Object.assign(b, { type: 'button', className: 'decay-speed-item', textContent: label });
          b.setAttribute('role', 'menuitemradio');
          b.dataset.decayChoice = key;
          return b;
        }),
      );
    }
    const on = checkedKey(v);
    for (const b of items()) set(b, 'aria-checked', String(b.dataset.decayChoice === on));
    const label = buttonText(v);
    const span = q('.decay-speed-label');
    if (span.textContent !== label) span.textContent = label;
    set(btn, 'aria-label', label.replace('Decay', 'Decay speed'));
    const note = noteView(v);
    if (text.textContent !== note.text) text.textContent = note.text;
    if (tag.hidden === note.illustrative) tag.hidden = !note.illustrative;
    set(tag, 'title', note.why);
    set(tag, 'aria-label', `illustrative: ${note.why}`);
  }

  /** Close on a press outside the control. @param {Event} e */
  const outside = (e) => !el.contains(/** @type {Node} */ (e.target)) && open(false);
  /** @param {boolean} on */
  function open(on) {
    if (menu.hidden === !on) return;
    menu.hidden = !on;
    btn.setAttribute('aria-expanded', String(on));
    if (on) {
      document.addEventListener('pointerdown', outside, true);
      (items().find((b) => b.getAttribute('aria-checked') === 'true') ?? items()[0])?.focus();
    } else document.removeEventListener('pointerdown', outside, true);
  }

  btn.addEventListener('click', () => open(menu.hidden));
  menu.addEventListener('click', (e) => {
    const b = /** @type {HTMLElement | null} */ (e.target)?.closest?.('[data-decay-choice]');
    if (!b) return;
    open(false);
    btn.focus();
    void choose(String(/** @type {HTMLElement} */ (b).dataset.decayChoice));
  });
  menu.addEventListener('keydown', (e) => {
    const list = items();
    const k = list.indexOf(/** @type {HTMLElement} */ (document.activeElement));
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (e.key === 'Escape') {
      open(false);
      btn.focus();
    } else if (step) list[(k + step + list.length) % list.length]?.focus();
    else return;
    e.preventDefault();
  });
  const off = subscribe(render);
  render();
  return {
    el,
    render,
    open,
    destroy() {
      off();
      open(false);
      el.remove();
    },
  };
}
