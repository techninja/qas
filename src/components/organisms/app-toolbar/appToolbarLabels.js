/**
 * Toolbar_Labels (canvas-first-ui task 29.1; Req 38.1, 38.2, 38.8, 38.10;
 * design §31): the short text under each Toolbar icon (`#utils/toolbarText.js`)
 * and each Interaction_Context's caption. They show by default where the
 * Primary_Pointer is coarse, since a touch has no hover to read a tooltip,
 * and hide where it is fine, unless the persisted `ui.toolbar.labels`
 * setting says otherwise. The Labels toggle on the bar (or in its "more"
 * menu) flips what shows and saves it. The labels are decoration beside the
 * accessible names, which do not change when a label shows (Req 38.8).
 * @module components/organisms/app-toolbar/appToolbarLabels
 */
import { persist } from './appToolbarMove.js';

/** @typedef {{ fine?: boolean }} PointerProfile  the Primary_Pointer, read once (`devicePointer`) */

/**
 * Whether the Toolbar_Labels show: the stored setting when it is a boolean
 * (Req 38.2), else on for a coarse Primary_Pointer and off for a fine one
 * (Req 38.1). A profile that cannot tell counts as fine, as `primaryPointerFine` does.
 * @param {PointerProfile | null | undefined} profile
 * @param {unknown} stored  `ui.toolbar.labels`: true, false, or absent (null)
 * @returns {boolean}
 */
export const labelsShown = (profile, stored) =>
  typeof stored === 'boolean' ? stored : profile?.fine === false;

/**
 * The Labels toggle: store the opposite of what shows and save `ui.toolbar`.
 * @param {HTMLElement & { labels: boolean, labelsPref: boolean | null } & Record<string, any>} host
 */
export function toggleLabels(host) {
  host.labelsPref = !host.labels;
  persist(/** @type {any} */ (host));
}
