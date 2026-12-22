/**
 * Lab_Gallery keyboard handling (split from lab-gallery.js): Escape closes,
 * Tab and Shift+Tab wrap inside the open dialog, and the arrow, Home and End
 * keys move focus between the cards' Stage buttons.
 * @module components/organisms/lab-gallery/labGalleryKeys
 */

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';
const CARD = '.lab-card-stage';
/** Arrow key → card step. */
const STEP = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** Rendered focusable elements inside `root`, in DOM (tab) order. */
export const focusables = (root) =>
  [...root.querySelectorAll(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);

/** Keep Tab focus inside the dialog by wrapping at its first and last control. */
function trapTab(root, event) {
  const list = focusables(root);
  if (!list.length) return;
  const active = root.ownerDocument.activeElement;
  const first = list[0];
  const last = list[list.length - 1];
  const target = event.shiftKey
    ? (active === first || active === root || !root.contains(active)) && last
    : (active === last || !root.contains(active)) && first;
  if (!target) return;
  event.preventDefault();
  target.focus();
}

/** Move focus from one card's Stage button to the next, previous, first or last. */
function moveCard(root, event) {
  const cards = [...root.querySelectorAll(CARD)];
  const i = cards.indexOf(event.target);
  if (i < 0) return;
  const n = cards.length;
  const next =
    event.key === 'Home' ? 0 : event.key === 'End' ? n - 1 : (i + STEP[event.key] + n) % n;
  event.preventDefault();
  cards[next].focus();
}

/**
 * `keydown` on the dialog. Stops propagation so page shortcuts (Shift+D,
 * Shift+B) do not fire while the user types in the search field.
 * @param {{ open: boolean }} host @param {KeyboardEvent} event
 */
export function onGalleryKey(host, event) {
  event.stopPropagation();
  const root = /** @type {HTMLElement} */ (event.currentTarget);
  if (event.key === 'Escape') {
    event.preventDefault();
    host.open = false;
  } else if (event.key === 'Tab') trapTab(root, event);
  else if (event.key in STEP || event.key === 'Home' || event.key === 'End') moveCard(root, event);
}

/**
 * Document-level Escape, for when focus is outside the dialog (for example
 * on the page header). Returns the disconnect function for hybrids `connect`.
 * @param {{ open: boolean, ownerDocument: Document }} host
 */
export function bindDocumentEscape(host) {
  const doc = host.ownerDocument;
  const onKey = (/** @type {KeyboardEvent} */ e) => {
    if (host.open && e.key === 'Escape') host.open = false;
  };
  doc.addEventListener('keydown', onKey);
  return () => doc.removeEventListener('keydown', onKey);
}
