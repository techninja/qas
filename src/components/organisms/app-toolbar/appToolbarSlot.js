/**
 * Light-DOM slots for the Toolbar. Light DOM has no `<slot>`, so the
 * host's own children are moved into the popover container
 * (`[data-tb-pop]`) that opens under the bar from the spawn button:
 *
 *   <app-toolbar><div data-tb-popover="spawn">…spawn controls…</div></app-toolbar>
 *
 * Hybrids clears the host on the first render, so children present at
 * connect are held until the container exists (as in floatingPanelSlot.js).
 *
 * `placeOverflow` moves the overflowed buttons (`host.overflow`) between
 * their row slot (`[data-tb-slot]`) and the Toolbar_Overflow popover
 * (`[data-tb-more]`). The button element itself moves, never a copy, so
 * page bindings on it (the Lab_Gallery opener) and its focus survive.
 * Hybrids keeps updating it: its template only holds node references.
 * @module components/organisms/app-toolbar/appToolbarSlot
 */

/** @type {WeakMap<HTMLElement, Set<Node>>} Content waiting for the container. */
const pending = new WeakMap();

/** @param {Node} n */
const isContent = (n) =>
  n instanceof Element
    ? !n.hasAttribute('data-tb-root')
    : n.nodeType !== Node.TEXT_NODE || !!n.textContent?.trim();

/**
 * Move the host's content children into the popover, or hold them until it
 * has rendered.
 * @param {HTMLElement} host
 */
export function adopt(host) {
  const keep = pending.get(host) ?? new Set();
  for (const n of host.childNodes) if (isContent(n)) keep.add(n);
  const pop = host.querySelector(':scope > [data-tb-root] > [data-tb-pop]');
  if (!pop) {
    pending.set(host, keep);
    return;
  }
  pending.delete(host);
  if (keep.size) pop.append(...keep);
}

/**
 * Move `node` before `ref` in `parent`: `moveBefore` keeps focus and element
 * state where the browser has it, else a plain insert.
 * @param {Element} parent @param {Element} node @param {Node | null} ref
 */
function move(parent, node, ref) {
  const p = /** @type {any} */ (parent);
  try {
    if (p.moveBefore) return void p.moveBefore(node, ref);
  } catch {
    // Not movable atomically here: fall through to a plain insert.
  }
  parent.insertBefore(node, ref);
}

/**
 * Put each Toolbar button where `host.overflow` says: its row slot, or the
 * overflow popover in display order. Only buttons that change place move. A
 * focused button that lost focus by moving gets it back, or hands it to the
 * more button when it went into the closed popover.
 * @param {HTMLElement & { overflow: string }} host
 */
export function placeOverflow(host) {
  const root = host.querySelector(':scope > [data-tb-root]');
  const box = root?.querySelector(':scope > [data-tb-more]');
  if (!root || !box) return;
  const over = new Set(host.overflow.split(' ').filter(Boolean));
  const active = host.ownerDocument.activeElement;
  /** @type {Element | null} */
  let prev = null;
  let movedActive = false;
  for (const slot of root.querySelectorAll('[data-tb-slot]')) {
    const key = /** @type {HTMLElement} */ (slot).dataset.tbSlot;
    const btn =
      slot.querySelector(':scope > [data-toolbar-item]') ??
      box.querySelector(`:scope > [data-toolbar-item="${key}"]`);
    if (!btn) continue;
    const ref = prev ? prev.nextSibling : box.firstChild;
    if (over.has(key)) {
      if (btn !== ref) move(box, btn, ref);
      prev = btn;
    } else if (btn.parentNode !== slot) move(slot, btn, null);
    else continue;
    movedActive ||= btn === active;
  }
  if (!movedActive || host.ownerDocument.activeElement === active) return;
  const hidden = box.contains(active) && /** @type {HTMLElement} */ (box).hidden;
  const back = hidden ? root.querySelector('[data-tb-more-btn]') : active;
  /** @type {HTMLElement | null} */ (back)?.focus();
}
