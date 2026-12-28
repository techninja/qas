/**
 * Tool_Gate faces: the lab restriction layer applied after radiationFace.
 * While a Guided_Lab runs, Restrictable_Items outside the allow list get
 * the explanatory disabled face; Always_Available_Items are untouched.
 * Design Component 15 / guided-labs task 3.17.
 * @module utils/toolbarLab
 */

/** @typedef {import('./toolbarItems.js').ItemFace} ItemFace */

/**
 * Toolbar item keys that a Guided_Lab may restrict.
 * Clear is included so a lab can restrict it while running.
 */
export const RESTRICTABLE = Object.freeze([
  'tweezer',
  'afm',
  'hand',
  'slingshot',
  'place',
  'erase',
  'undo',
  'source',
  'geiger',
  'hot',
  'cold',
  'spark',
  'clear',
]);

/**
 * Apply the lab Tool_Gate to face `f` of item `key`.
 * - `v.labAllow` null → return `f` unchanged (no lab running, Property 17).
 * - A Restrictable_Item outside the allow list → `ariaDisabled` face with
 *   the step's `why` or a default reason in the label.
 * - Every other item (Always_Available_Items, Beam_Control, etc.) → unchanged.
 * @param {ItemFace} f
 * @param {string} key
 * @param {{ labAllow: string[] | null, labWhy?: string }} v
 * @returns {ItemFace}
 */
export function labFace(f, key, v) {
  if (!v.labAllow) return f;
  if (!RESTRICTABLE.includes(key)) return f;
  if (v.labAllow.includes(key)) return f;
  const reason = v.labWhy ?? 'not needed for this step';
  return {
    ...f,
    disabled: false,
    ariaDisabled: true,
    label: `${f.label} (${reason})`,
  };
}
