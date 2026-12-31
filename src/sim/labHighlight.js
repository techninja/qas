/**
 * Reveal_Target: given a highlight key and the Toolbar layout, return the
 * best DOM element to ring — the item itself, its collapsed Accordion_Group
 * header, the More button, or the Toolbar_Handle.
 * Design Component 15 / guided-labs task 3.17.
 * @module sim/labHighlight
 */

/**
 * Find the best element to highlight for `key` in the Toolbar.
 * Returns null when nothing is found.
 * @param {string} key  toolbar item key or 'beam' for the Beam_Control
 * @param {{ toolbar?: Element, handle?: Element }} layout
 * @returns {Element | null}
 */
export function revealTarget(key, layout) {
  const { toolbar, handle } = layout ?? {};
  if (!toolbar) return handle ?? null;

  if (key === 'beam') {
    // Beam_Control: look for the beam on/off control, else the toolbar item
    const beamControl = toolbar.querySelector('[data-beam-control]');
    if (beamControl && _visible(beamControl)) return beamControl;
    // Fall through to normal item lookup
  }

  // Try the item button directly
  const item = toolbar.querySelector(`[data-key="${key}"]`);
  if (item && _visible(item)) return item;

  // Try a collapsed Accordion_Group header that contains this key
  const group = toolbar.querySelector(`[data-context-key="${key}"]`);
  if (group && _visible(group)) return group;

  // Try the More / overflow button
  const more = toolbar.querySelector('[data-toolbar-more]');
  if (more && _visible(more)) return more;

  // Fall back to the Toolbar_Handle
  return handle ?? null;
}

/** True when `el` is in the DOM and not hidden. */
function _visible(el) {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}
