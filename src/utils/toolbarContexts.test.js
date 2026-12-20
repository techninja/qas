/**
 * Interaction_Contexts and Toolbar_Labels (canvas-first-ui task 29.1): the
 * contexts are Explore, Push/pull, and Build in that order with their labels
 * and tints; every Tool is in exactly one context and a non-Tool control in
 * none (Fit_View is the Explore context's control); the row draws the groups
 * in the Toolbar's item order with a separator before each later group; an
 * empty context draws nothing; every tint is at least 3:1 against the bar;
 * and every item has a short Toolbar_Label that fits a 44 px button.
 *
 * **Validates: Requirements 38.1, 38.9, 38.10, 38.11, 38.19**
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CONTEXTS,
  contextGroups,
  contextOf,
  rowItems,
} from "./toolbarContexts.js";
import { ITEM_TEXT, itemText } from "./toolbarText.js";
import { TOOLBAR_ITEMS } from "./toolbarItems.js";
import { TOOL_IDS } from "#sim/trapToolRegistry.js";

const keys = (/** @type {{ key: string }[]} */ items) =>
  items.map((i) => i.key);

test("the contexts are Explore, Push/pull, and Build, in order, with their labels and tints", () => {
  assert.deepEqual(
    CONTEXTS.map((c) => [c.key, c.label, c.tint, [...c.items]]),
    [
      ["explore", "Explore", "#60a5fa", ["explore", "fit"]],
      [
        "pushpull",
        "Push/pull",
        "#fb923c",
        ["tweezer", "afm", "hand", "slingshot"],
      ],
      ["build", "Build", "#34d399", ["place", "erase", "undo"]],
      [
        "radiation",
        "Radiation",
        "#facc15",
        [
          "photon",
          "electron",
          "source",
          "geiger",
          "spectrometer",
          "chamber",
          "analysis",
        ],
      ], // subatomic 5.6
    ],
  );
  assert.ok(
    Object.isFrozen(CONTEXTS) &&
      CONTEXTS.every((c) => Object.isFrozen(c.items)),
  );
});

test("every Tool is in exactly one context; a non-Tool control is in none (Req 38.11)", () => {
  for (const id of TOOL_IDS) {
    const holding = CONTEXTS.filter((c) => c.items.includes(id));
    assert.equal(holding.length, 1, id);
    assert.equal(contextOf(id), holding[0]);
  }
  const inContext = TOOLBAR_ITEMS.filter((it) => contextOf(it.key)).map(
    (it) => it.key,
  );
  assert.deepEqual(inContext, [
    ...["explore", "fit", "tweezer", "afm", "hand", "slingshot"],
    ...[
      "place",
      "erase",
      "undo",
      "photon",
      "electron",
      "source",
      "geiger",
      "spectrometer",
      "chamber",
      "analysis",
    ],
  ]);
  for (const k of ["lab", "pause", "developer", "bogus", "", null])
    assert.equal(contextOf(k), null);
});

test("the row draws the groups in the item order, a separator before each later group", () => {
  const row = rowItems(TOOLBAR_ITEMS);
  assert.deepEqual(
    keys(row),
    keys(TOOLBAR_ITEMS),
    "drawn order = roving order",
  );
  assert.deepEqual(
    row.filter((it) => it.sep).map((it) => it.key),
    [
      "explore",
      "tweezer",
      "place",
      "photon",
      "lab",
      "hot",
      "reset",
      "audio",
      "developer",
    ],
    "the Explore group is set off from the Brand_Button that leads (task 29.2)",
  );
  const { lead, groups, rest } = contextGroups(TOOLBAR_ITEMS);
  assert.deepEqual([keys(lead), contextOf("brand")], [["brand"], null]);
  assert.deepEqual(
    groups.map((g) => [g.ctx.key, keys(g.items)]),
    [
      ["explore", ["explore", "fit"]],
      ["pushpull", ["tweezer", "afm", "hand", "slingshot"]],
      ["build", ["place", "erase", "undo"]],
      [
        "radiation",
        [
          "photon",
          "electron",
          "source",
          "geiger",
          "spectrometer",
          "chamber",
          "analysis",
        ],
      ],
    ],
    "Build holds Place (task 30.1), Erase, and Undo (task 30.2); Radiation its Tools (3.13), the chamber (3.28) and the analysis (13.17)",
  );
  assert.equal(rest[0].key, "lab");
  // Out-of-order input is drawn in context order; the given items are not changed.
  const shuffled = [
    { key: "lab" },
    { key: "afm" },
    { key: "erase" },
    { key: "explore" },
  ];
  assert.deepEqual(keys(rowItems(shuffled)), [
    "explore",
    "afm",
    "erase",
    "lab",
  ]);
  assert.deepEqual(
    keys(rowItems([...shuffled, { key: "brand" }])).slice(0, 2),
    ["brand", "explore"],
  );
  assert.deepEqual(
    rowItems(shuffled).map((it) => Boolean(it.sep)),
    [false, true, true, false],
  );
  assert.equal(/** @type {any} */ (shuffled[1]).sep, undefined);
});

/** WCAG relative luminance of an sRGB colour given as #rrggbb or [r, g, b]. */
function luminance(/** @type {string | number[]} */ c) {
  const rgb =
    typeof c === "string"
      ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
      : c;
  const lin = rgb.map((v) =>
    (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

test("each tint is at least 3:1 against the bar background (WCAG 1.4.11, Req 38.19)", () => {
  const bar = luminance([2, 6, 23]); // app-toolbar.css .tb background
  for (const c of CONTEXTS) {
    const ratio = (luminance(c.tint) + 0.05) / (bar + 0.05);
    assert.ok(ratio >= 3, `${c.label} ${c.tint}: ${ratio.toFixed(2)}:1`);
  }
});

test("every item has a short Toolbar_Label; pause and fullscreen follow their state (Req 38.1)", () => {
  for (const it of TOOLBAR_ITEMS) {
    const text = itemText(it.key);
    assert.match(text, /^\S{1,8}$/, `${it.key}: "${text}"`);
  }
  for (const k of ["move", "more", "show"]) assert.ok(ITEM_TEXT[k], k);
  assert.deepEqual(
    [itemText("pause"), itemText("pause", { paused: true })],
    ["Pause", "Play"],
  );
  assert.deepEqual(
    [itemText("fullscreen"), itemText("fullscreen", { fullscreen: true })],
    ["Full", "Exit"],
  );
  assert.deepEqual([itemText("bogus"), itemText("toString")], ["", ""]);
});
