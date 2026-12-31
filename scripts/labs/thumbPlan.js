/**
 * Thumbnail capture plan: per catalog entry, the capture frame, whether to
 * arm the scene's ignition, and the hide-overlay style tag text.
 * No browser, no I/O.
 * @module scripts/labs/thumbPlan
 */

/** CSS that hides every overlay over the canvas layers. */
export const HIDE_OVERLAY_CSS =
  '#toolbarHost,#panelLayer,experiment-chip,experiment-details,' +
  'lab-picker,lab-coach,#modeChip,#speedBadge { display: none !important; }';

/** Default capture frame (1.5 s at 60 fps). */
const DEFAULT_FRAME = 90;

/**
 * Build the capture plan for a set of catalog entries.
 * @param {Array<{ id: string, trigger?: boolean, decayClock?: object }>} catalog
 * @param {string[]} [only]  when non-empty, restrict to these ids
 * @returns {Array<{ id: string, frame: number, autoTrigger: boolean, subatomic: boolean }>}
 */
export function buildPlan(catalog, only = []) {
  const ids = new Set(only);
  return catalog
    .filter((e) => !ids.size || ids.has(e.id))
    .map((e) => ({
      id: e.id,
      frame: DEFAULT_FRAME,
      autoTrigger: Boolean(e.trigger),
      subatomic: Boolean(e.decayClock || e.crossSection),
    }));
}

/**
 * Filter a plan to only the given ids.
 * @param {ReturnType<typeof buildPlan>} plan
 * @param {string[]} only
 */
export function filterPlan(plan, only) {
  if (!only.length) return plan;
  const ids = new Set(only);
  return plan.filter((p) => ids.has(p.id));
}
