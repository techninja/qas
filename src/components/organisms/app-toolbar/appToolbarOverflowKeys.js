/**
 * Toolbar_Overflow model (Requirement 29, design § 22; split from
 * appToolbarOverflow.js, which re-exports it and does the measuring). Pure.
 *
 * - `overflowKeys` picks the fewest controls to move, least used first
 *   (`OVERFLOW_ORDER`; a control missing from the order, a new one, moves
 *   before the ranked ones). Pause and the Tools never move, except the two
 *   Push/pull instruments (`LOOSE_TOOLS`). The non-Tool controls move first;
 *   a control of an Interaction_Context (Fit_View) moves only after all of
 *   them, so each context group stays whole while the rest makes room (task
 *   29.1, design §31; on a phone row Fit_View goes). Last, only on a phone
 *   row, the Optical_Tweezer and then the AFM_Tip move (task 30.1): the
 *   fine-force instruments give way so the Build group's Tools stay whole on
 *   the row and the Force_Hand, the Slingshot, and Explore stay with them.
 *   Edit_Undo (`undo`, task 30.2), the one Build control that may move,
 *   ranks after them, so the Build group splits only where nothing else can.
 *   The Radiation Tools (subatomic task 3.13) are loose too and rank first
 *   of the context controls, after the Radiation_Analysis toggle (`analysis`,
 *   task 13.17) and the Cloud_Chamber_View toggle (`chamber`, task 3.28),
 *   then the Geiger_Counter and the Radioactive_Source: on a
 *   phone row the whole Radiation group goes into the "more" menu before
 *   Fit_View, and on a tablet it stays whole while any non-Tool control can
 *   make room.
 *   The Brand_Button (task 29.2) moves after every other non-Tool control
 *   and before Fit_View, so only a phone row loses it; it then leads the
 *   "more" menu. The Panels_Menu item (`panes`, shown only while a panel is
 *   closed, task 29.3) ranks right after the Hide_All_Toggle.
 * - `rowWidth` is the width of a bar holding a row of buttons.
 * - `tabStops` gives the roving tab stops of the row and the popover.
 * @module components/organisms/app-toolbar/appToolbarOverflowKeys
 */
import { TOOLBAR_BUTTONS } from "#utils/toolbarItems.js";
import { contextOf } from "#utils/toolbarContexts.js";

/** Focus key and popover key of the more button. */
export const MORE_KEY = "more";
/** Id of the Toolbar_Overflow popover (`aria-controls` of the more button). */
export const MORE_ID = "toolbarMore";

/** The order controls move into the overflow: the first key moves first. */
export const OVERFLOW_ORDER = Object.freeze(
  "labels autohide developer clouds panels panes fullscreen audio clear reset spark cold hot lab step analysis chamber spectrometer geiger photon electron source brand fit tweezer afm undo".split(
    " ",
  ),
);

/** The Tools that may move into the overflow, last of all (tasks 30.1, subatomic 3.13). */
export const LOOSE_TOOLS = Object.freeze([
  "photon",
  "electron",
  "spectrometer",
  "geiger",
  "source",
  "tweezer",
  "afm",
]);

/** @typedef {{ key: string, kind?: string, sep?: boolean }} RowItem */
/**
 * Row geometry, CSS px: `avail` the width the bar may take, `base` the bar
 * without its tool buttons (border, padding, handle, status), `unit` one
 * button, `gap` between buttons, `sep` the margin before a group.
 * @typedef {{ avail: number, base: number, unit: number, gap: number, sep: number }} RowMetrics
 */

/** Pause and the Tools but LOOSE_TOOLS stay on the row (design § 22, §30). @param {RowItem} it */
const pinned = (it) =>
  (it.kind === "tool" && !LOOSE_TOOLS.includes(it.key)) || it.key === "pause";

/** A context control ranks after every other control. @param {string} key */
const rank = (key) =>
  OVERFLOW_ORDER.indexOf(key) +
  (contextOf(key) || key === "brand" ? OVERFLOW_ORDER.length + 1 : 0);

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
  const order = items
    .filter((it) => !pinned(it))
    .sort((a, b) => rank(a.key) - rank(b.key));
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
  const over = overflow ? overflow.split(" ") : [];
  const row = TOOLBAR_BUTTONS.map((b) => b.key).filter(
    (k) => !over.includes(k),
  );
  if (over.length) row.push(MORE_KEY);
  const overKey = over.includes(focusKey) ? MORE_KEY : row[0];
  return {
    row: row.includes(focusKey) ? focusKey : overKey,
    pop: over.includes(focusKey) ? focusKey : (over[0] ?? ""),
  };
}
