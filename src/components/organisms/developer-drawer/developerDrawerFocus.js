/**
 * Where focus returns when the Developer_Drawer closes (task 31.1 fix; Req 15.4, 17.2). The
 * opener is the Toolbar's developer button, which sits in the closed Toolbar_Overflow on a
 * narrow row (at 768 px, and at 1280 px since task 30.2). There it is not rendered and cannot
 * take focus, so focusing it would drop focus to the document body. Focus then goes to the
 * rendered control that discloses the opener's container (the More button, whose
 * `aria-controls` names the overflow menu), else to a rendered control of the opener's
 * Toolbar row (its roving tab stop first).
 * @module components/organisms/developer-drawer/developerDrawerFocus
 */

/** Whether `el` is rendered: false inside a `hidden` or `display: none` ancestor. @param {Element} el */
const rendered = (el) => el.isConnected && el.getClientRects().length > 0;

/**
 * The element to focus in place of `opener`: the opener while it is rendered, else the control
 * that discloses it, else its Toolbar row; null when there is none.
 * @param {HTMLElement | null} opener
 * @returns {HTMLElement | null}
 */
export function focusTarget(opener) {
  if (!opener || rendered(opener)) return opener;
  const doc = opener.ownerDocument;
  for (let box = opener.parentElement; box; box = box.parentElement) {
    if (!box.id) continue;
    const ctl = doc.querySelector(`[aria-controls~="${CSS.escape(box.id)}"]`);
    if (ctl instanceof HTMLElement && rendered(ctl)) return ctl;
  }
  const row = opener.closest('app-toolbar')?.querySelector('[role="toolbar"]');
  const stops = row
    ? [...row.querySelectorAll('[tabindex="0"]'), ...row.querySelectorAll('button')]
    : [];
  return /** @type {HTMLElement | undefined} */ (stops.find(rendered)) ?? null;
}
