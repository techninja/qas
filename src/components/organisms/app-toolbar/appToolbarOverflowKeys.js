/**
 * Toolbar_Overflow model (Requirement 29, design § 22; split from
 * appToolbarOverflow.js, which re-exports it and does the measuring). Pure.
 *
 * - `overflowKeys` picks the fewest controls to move, least used first
 *   (`OVERFLOW_ORDER`; a control missing from the order, a new one, moves
 *   before the ranked ones). The Tools and pause never move.
 * - `rowWidth` is the width of a bar holding a row of buttons.
 * - `tabStops` gives the roving tab stops of the row and the popover.
 * @module components/organisms/app-toolbar/appToolbarOverflowKeys
 */
import { TOOLBAR_BUTTONS } from '#utils/toolbarItems.js';

/** Focus key and popover key of the more button. */
export const MORE_KEY = 'more';
/** Id of the Toolbar_Overflow popover (`aria-controls` of the more button). */
export const MORE_ID = 'toolbarMore';

/** The order controls move into the overflow: the first key moves first. */
export const OVERFLOW_ORDER = Object.freeze(
  'autohide developer clouds panels fullscreen audio clear reset spark cold hot spawn lab step'.split(
    ' ',
  ),
);

/** @typedef {{ key: string, kind?: string, sep?: boolean }} RowItem */
/**
 * Row geometry, CSS px: `avail` the width the bar may take, `base` the bar
 * without its tool buttons (border, padding, handle, status), `unit` one
 * button, `gap` between buttons, `sep` the margin before a group.
 * @typedef {{ avail: number, base: number, unit: number, gap: number, sep: number }} RowMetrics
 */

/** The Tools and pause stay on the row (design § 22). @param {RowItem} it */
const pinned = (it) => it.kind === 'tool' || it.key === 'pause';

/** @param {string} key */
const rank = (key) => OVERFLOW_ORDER.indexOf(key);

/**
 * Width of a bar holding `row`, plus the more button (a new group) when `more`.
 * @param {readonly RowItem[]} row @param {boolean} more @param {RowMetrics} m
 */
export function rowWidth(row, more, m) {
  const n = row.length + (more ? 1 : 0);
  const seps = row.filter((it, i) => i > 0 && it.sep).length + (more ? 1 : 0);
  return m.base + n * m.unit + Math.max(0, n - 1) * m.gap + seps * m.sep;
}

/**
 * Keys of the controls that move into the Toolbar_Overflow, in display
 * order: none when the whole row fits, else the fewest by `OVERFLOW_ORDER`
 * that let the rest and the more button fit. When even that does not fit,
 * every control but the pinned ones moves.
 * @param {readonly RowItem[]} items - In display order.
 * @param {RowMetrics} m
 * @returns {string[]}
 */
export function overflowKeys(items, m) {
  if (rowWidth(items, false, m) <= m.avail) return [];
  const order = items.filter((it) => !pinned(it)).sort((a, b) => rank(a.key) - rank(b.key));
  const out = new Set();
  for (const it of order) {
    out.add(it.key);
    if (
      rowWidth(
        items.filter((x) => !out.has(x.key)),
        true,
        m,
      ) <= m.avail
    )
      break;
  }
  return items.filter((it) => out.has(it.key)).map((it) => it.key);
}

/**
 * The roving tab stops: `row` is `focusKey` when it is on the row (or is the
 * more button), the more button when `focusKey` is in the overflow, else the
 * first row button; `pop` is `focusKey` when it is in the overflow, else its
 * first control ('' with no overflow).
 * @param {string} focusKey @param {string} overflow - Space-separated keys.
 * @returns {{ row: string, pop: string }}
 */
export function tabStops(focusKey, overflow) {
  const over = overflow ? overflow.split(' ') : [];
  const row = TOOLBAR_BUTTONS.map((b) => b.key).filter((k) => !over.includes(k));
  if (over.length) row.push(MORE_KEY);
  const overKey = over.includes(focusKey) ? MORE_KEY : row[0];
  return {
    row: row.includes(focusKey) ? focusKey : overKey,
    pop: over.includes(focusKey) ? focusKey : (over[0] ?? ''),
  };
}
