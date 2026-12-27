/**
 * Light-DOM content slot for the Developer_Drawer. Light DOM has no `<slot>`,
 * so the host's own children (the drawer sections in src/index.html) are
 * moved into the drawer body (`[data-dd-body]`), after the kernel sections
 * the drawer renders itself.
 *
 * Hybrids clears the host on the first render, so children present at
 * connect are held until the body exists (as in floatingPanelSlot.js). Both
 * steps run in the same render flush, before DOMContentLoaded on the page,
 * so the page bindings find every section id in the document.
 * @module components/organisms/developer-drawer/developerDrawerSlot
 */

/** @type {WeakMap<HTMLElement, Set<Node>>} Content waiting for the body. */
const pending = new WeakMap();

/**
 * True for nodes that belong in the body: not the drawer root, not
 * whitespace-only text.
 * @param {Node} n
 */
const isContent = (n) =>
  n instanceof Element
    ? !n.hasAttribute('data-dd-root')
    : n.nodeType !== Node.TEXT_NODE || !!n.textContent?.trim();

/**
 * Move the host's content children into the drawer body, or hold them until
 * the body has rendered.
 * @param {HTMLElement} host
 */
export function adopt(host) {
  const keep = pending.get(host) ?? new Set();
  for (const n of host.childNodes) if (isContent(n)) keep.add(n);
  const body = host.querySelector(':scope > [data-dd-root] [data-dd-body]');
  if (!body) {
    pending.set(host, keep);
    return;
  }
  pending.delete(host);
  if (keep.size) body.append(...keep);
}
