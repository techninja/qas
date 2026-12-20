/**
 * Interaction_Contexts (canvas-first-ui task 29.1; Req 38.9–38.11, 38.19;
 * design §31): the labelled, tinted Toolbar groups that hold the Tools
 * and their controls, in the order Explore, Push/pull, Build, Radiation. Each Tool
 * belongs to exactly one context. `contextOf` is null for a non-Tool control
 * (Lab, temperature, Spark, reset and clear, audio, pause and step,
 * the drawer, the view toggles), which follows the groups in its existing
 * `sep` group. The Build context holds the Place_Tool, the Erase_Tool and
 * Edit_Undo (tasks 30.1, 30.2). The Radiation context (subatomic-expansion
 * task 3.13, Req 17.1) holds the Radioactive_Source, the Geiger_Counter,
 * the Cloud_Chamber_View toggle (task 3.28, Req 34.9) and the
 * Radiation_Analysis toggle (task 13.17, Req 44.1), in the yellow of the
 * radiation trefoil; its other instruments come with
 * their tasks (a key with no item is skipped, and an empty group is not drawn).
 * The `LEAD_KEYS` items, the Brand_Button (task 29.2, Req 39.1), come before
 * the groups, at the start of the Toolbar, with a separator after them.
 *
 * Tints (defaults to confirm): each is at least 3:1 against the bar's
 * near-black background (WCAG 1.4.11) and never the only cue, since the
 * group's caption, its accessible name, and each icon carry the context too.
 * Pure.
 * @module utils/toolbarContexts
 */

/** @typedef {{ key: string, label: string, tint: string, items: readonly string[] }} ToolbarContext */
/** @typedef {{ key: string, sep?: boolean }} KeyedItem */

/** @type {readonly ToolbarContext[]} */
export const CONTEXTS = Object.freeze(
  [
    {
      key: "explore",
      label: "Explore",
      tint: "#60a5fa",
      items: ["explore", "fit"],
    },
    {
      key: "pushpull",
      label: "Push/pull",
      tint: "#fb923c",
      items: ["tweezer", "afm", "hand", "slingshot"],
    },
    {
      key: "build",
      label: "Build",
      tint: "#34d399",
      items: ["place", "erase", "undo"],
    },
    {
      key: "radiation",
      label: "Radiation",
      tint: "#facc15",
      items: [
        "photon",
        "electron",
        "source",
        "geiger",
        "spectrometer",
        "chamber",
        "analysis",
      ],
    },
  ].map((c) => Object.freeze({ ...c, items: Object.freeze(c.items) })),
);

/** The items drawn before the context groups: the Brand_Button. */
export const LEAD_KEYS = Object.freeze(["brand"]);

/** @param {string} key */
const isLead = (key) => LEAD_KEYS.includes(key);

/**
 * The Interaction_Context holding the item `key`, or null for a non-Tool control.
 * @param {unknown} key
 * @returns {ToolbarContext | null}
 */
export const contextOf = (key) =>
  CONTEXTS.find((c) => c.items.includes(/** @type {string} */ (key))) ?? null;

/**
 * `items` split into the lead (the `LEAD_KEYS` items), the context groups,
 * in CONTEXTS order and each in its context's order, leaving out a context
 * with no item, and the rest, the lead and the rest in their given order.
 * @template {KeyedItem} T
 * @param {readonly T[]} items
 * @returns {{ lead: T[], groups: { ctx: ToolbarContext, items: T[] }[], rest: T[] }}
 */
export function contextGroups(items) {
  const groups = CONTEXTS.map((ctx) => ({
    ctx,
    items: ctx.items.flatMap((k) => items.filter((it) => it.key === k)),
  })).filter((g) => g.items.length > 0);
  const lead = items.filter((it) => isLead(it.key));
  return {
    lead,
    groups,
    rest: items.filter((it) => !contextOf(it.key) && !isLead(it.key)),
  };
}

/**
 * The row in its drawn order, the lead, the context groups, then the rest,
 * with `sep` set on the first item of each group after the lead or another
 * group (its separator), so the Toolbar_Overflow measures the row as drawn.
 * @template {KeyedItem} T
 * @param {readonly T[]} items
 * @returns {T[]}
 */
export function rowItems(items) {
  const { lead, groups, rest } = contextGroups(items);
  const mid = groups.flatMap(({ items: g }, i) =>
    g.map((it, j) =>
      (i > 0 || lead.length > 0) && j === 0 ? { ...it, sep: true } : it,
    ),
  );
  return [...lead, ...mid, ...rest];
}
