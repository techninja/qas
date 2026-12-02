/**
 * Light-DOM content slot for the Floating_Panel. Light DOM has no `<slot>`
 * (Clearstack rule; hybrids throws on one without Shadow DOM), so the host's
 * own children are moved into the panel body (`[data-fp-body]`).
 *
 * Hybrids clears the host on the first render, so children present at
 * connect are held until the body exists. Children appended later are moved
 * by the host's MutationObserver calling `adopt`.
 * @module components/molecules/floating-panel/floatingPanelSlot
 */

/** @type {WeakMap<HTMLElement, Set<Node>>} Content waiting for the body. */
const pending = new WeakMap();

/**
 * True for nodes that belong in the body: not the panel root, not
 * whitespace-only text.
 * @param {Node} n
 */
const isContent = (n) =>
  n instanceof Element
    ? !n.hasAttribute('data-fp-root')
    : n.nodeType !== Node.TEXT_NODE || !!n.textContent?.trim();

/**
 * Move the host's content children into the panel body, or hold them until
 * the body has rendered.
 * @param {HTMLElement} host
 */
export function adopt(host) {
  const keep = pending.get(host) ?? new Set();
  for (const n of host.childNodes) if (isContent(n)) keep.add(n);
  const body = host.querySelector(':scope > [data-fp-root] > [data-fp-body]');
  if (!body) {
    pending.set(host, keep);
    return;
  }
  pending.delete(host);
  if (keep.size) body.append(...keep);
}
