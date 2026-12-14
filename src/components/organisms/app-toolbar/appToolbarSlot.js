/**
 * Light-DOM slots for the Toolbar. Light DOM has no `<slot>`, so the
 * host's own children are moved into their popovers by their
 * `data-tb-popover` key: `brand` into the About_Sheet's body
 * (`[data-tb-about-body]`, appToolbarBrand.js, task 29.2), `panes` into the
 * Panels_Menu (`[data-tb-panes]`, task 29.3), `place` into the
 * Element_Palette (`[data-tb-palette]`, task 30.1), and `source` into the
 * Radioactive_Source's palette (`[data-tb-source]`, subatomic task 3.13):
 *
 *   <app-toolbar><div data-tb-popover="place">…palette…</div></app-toolbar>
 *
 * Any other content child (the retired Spawn popover's key, task 34.1) has
 * no popover: it is dropped with one console warning naming its key.
 * Hybrids clears the host on the first render, so children present at
 * connect are held until the containers exist (as in floatingPanelSlot.js).
 *
 * `placeOverflow` moves the overflowed buttons (`host.overflow`) between
 * their row slot (`[data-tb-slot]`) and the Toolbar_Overflow popover
 * (`[data-tb-more]`). The button element itself moves, never a copy, so
 * page bindings on it (the Lab_Gallery opener) and its focus survive.
 * Hybrids keeps updating it: its template only holds node references. A
 * button whose slot is gone (an item no longer shown) leaves the popover.
 * @module components/organisms/app-toolbar/appToolbarSlot
 */

/** @type {WeakMap<HTMLElement, Set<Node>>} Content waiting for the container. */
const pending = new WeakMap();

/** The toolbar's own top-level elements: the bar, the Toolbar_Handle, and the tooltip. */
const OWN = '[data-tb-root], [data-tb-tab], [data-tb-tip]';

/** @param {Node} n */
const isContent = (n) =>
  n instanceof Element ? !n.matches(OWN) : n.nodeType !== Node.TEXT_NODE || !!n.textContent?.trim();

/** @param {Node} n */
const popoverOf = (n) => (n instanceof Element ? n.getAttribute('data-tb-popover') : null);

/**
 * Move the host's content children into their popover, or hold them until
 * the popovers have rendered: `brand` into the About_Sheet, `panes` into
 * the Panels_Menu (task 29.3), `place` into the Element_Palette (task
 * 30.1), `source` into the source palette (subatomic task 3.13). Any other
 * child is removed, with one warning naming its key.
 * @param {HTMLElement} host
 */
export function adopt(host) {
  const keep = pending.get(host) ?? new Set();
  for (const n of host.childNodes) if (isContent(n)) keep.add(n);
  const root = host.querySelector(':scope > [data-tb-root]');
  const about = root?.querySelector(':scope > [data-tb-about] > [data-tb-about-body]');
  const panes = root?.querySelector(':scope > [data-tb-panes]');
  const place = root?.querySelector(':scope > [data-tb-palette]');
  const source = root?.querySelector(':scope > [data-tb-source]');
  if (!about || !panes || !place || !source) {
    pending.set(host, keep);
    return;
  }
  pending.delete(host);
  /** @type {Record<string, Element>} */
  const into = { brand: about, panes, place, source };
  for (const n of keep) {
    const key = popoverOf(n);
    const box = key !== null && Object.hasOwn(into, key) ? into[key] : null;
    if (box) box.append(n);
    else {
      n.parentNode?.removeChild(n);
      console.warn(`[app-toolbar] no popover for data-tb-popover="${key ?? ''}": content dropped`);
    }
  }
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
  const slots = [...root.querySelectorAll('[data-tb-slot]')];
  // An item that stopped showing (the Panels_Menu once no panel is closed) lost its
  // slot while its button sat in the popover: drop that orphan.
  const keys = new Set(slots.map((s) => /** @type {HTMLElement} */ (s).dataset.tbSlot));
  for (const b of box.querySelectorAll(':scope > [data-toolbar-item]'))
    if (!keys.has(/** @type {HTMLElement} */ (b).dataset.toolbarItem)) b.remove();
  /** @type {Element | null} */
  let prev = null;
  let movedActive = false;
  for (const slot of slots) {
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
