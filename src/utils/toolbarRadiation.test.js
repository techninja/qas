/**
 * The Radiation context's Toolbar items (subatomic-expansion tasks 3.13,
 * 3.28 and 13.17; Req 17.1, 17.8, 34.9, 44.1): the Radioactive_Source and the
 * Geiger_Counter are Tools in the Radiation group after Build, followed by
 * the Cloud_Chamber_View toggle and the Radiation_Analysis toggle, with
 * short labels and resolving icons; the source opens its palette by the
 * TOOL_POPOVERS rule (and another Tool closes it); each toggle is pressed
 * while its flag is on (`cloudChamber`, `analysisOpen`); while `radiationWhy`
 * is set the first three are disabled with the reason in their name (the
 * canvas-first-ui task 31.2 pattern) and the analysis toggle, whose panel
 * says the layer is off, is not; nothing else is.
 * **Validates: Requirements 17.1, 17.8, 34.9, 44.1**
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { ITEM_BY_KEY, TOOLBAR_ITEMS, toolbarFace } from "./toolbarItems.js";
import {
  ANALYSIS_ITEM,
  CHAMBER_ITEM,
  ELECTRON_ITEM,
  GEIGER_ITEM,
  PHOTON_ITEM,
  SOURCE_ITEM,
  SPECTROMETER_ITEM,
} from "./toolbarRadiation.js";
import { RADIATION_ITEMS, radiationFace } from "./toolbarRadiation.js";
import {
  SOURCE_PALETTE_ID,
  TOOL_POPOVERS,
  toolPopover,
  toolPopoverId,
} from "./toolbarPlace.js";
import { contextOf } from "./toolbarContexts.js";
import { itemText } from "./toolbarText.js";
import { UI_ICONS } from "./uiIcons.js";

const VIEW = { tool: 'hand', audio: false, paused: false, autohide: false, popover: '', drawerOpen: false }; // prettier-ignore
const WHY = "This scene has the subatomic layer off";
const TOGGLES = [CHAMBER_ITEM, ANALYSIS_ITEM];

test("the two Tools, the chamber toggle and the analysis toggle follow Build in the Radiation group", () => {
  const keys = TOOLBAR_ITEMS.map((it) => it.key);
  assert.deepEqual(keys.slice(keys.indexOf("undo"), keys.indexOf("undo") + 8), [
    "undo",
    "photon",
    "electron",
    "source",
    "geiger",
    "spectrometer",
    "chamber",
    "analysis",
  ]);
  assert.deepEqual(RADIATION_ITEMS, [
    PHOTON_ITEM,
    ELECTRON_ITEM,
    SOURCE_ITEM,
    GEIGER_ITEM,
    SPECTROMETER_ITEM,
    CHAMBER_ITEM,
    ANALYSIS_ITEM,
  ]);
  for (const it of RADIATION_ITEMS) {
    assert.deepEqual(
      [it.kind, contextOf(it.key)?.label, ITEM_BY_KEY[it.key]],
      [TOGGLES.includes(it) ? "toggle" : "tool", "Radiation", it],
    );
    assert.ok(Object.hasOwn(UI_ICONS, it.icon), it.icon);
  }
  assert.deepEqual(
    [
      "photon",
      "electron",
      "source",
      "geiger",
      "spectrometer",
      "chamber",
      "analysis",
    ].map((k) => itemText(k)),
    ["Light", "Electron", "Source", "Geiger", "Spectra", "Tracks", "Analysis"],
  );
  assert.match(SOURCE_ITEM.label, /^Radioactive source: pick α, β or γ/);
  assert.equal(
    CHAMBER_ITEM.label,
    "Cloud chamber view: show only the particle tracks",
  );
  assert.equal(
    ANALYSIS_ITEM.label,
    "Radiation analysis panel: energy, detector, tracks and spectrum",
  );
  assert.equal(UI_ICONS.analysis, "chart-column");
  assert.equal(UI_ICONS.spectrometer, "scan-line");
});

test("the source opens its palette by the TOOL_POPOVERS rule; another Tool closes it", () => {
  assert.deepEqual(TOOL_POPOVERS, {
    place: "toolbarPalette",
    photon: SOURCE_PALETTE_ID,
    electron: SOURCE_PALETTE_ID,
    source: SOURCE_PALETTE_ID,
  });
  assert.deepEqual(
    [
      toolPopoverId("photon"),
      toolPopoverId("electron"),
      toolPopoverId("source"),
      toolPopoverId("geiger"),
    ],
    [SOURCE_PALETTE_ID, SOURCE_PALETTE_ID, SOURCE_PALETTE_ID, null],
  );
  const host = { popover: "" };
  toolPopover(host, "source");
  assert.equal(host.popover, "source");
  assert.deepEqual(
    toolbarFace(SOURCE_ITEM, { ...VIEW, tool: "source", popover: "source" }),
    {
      ...{
        icon: "source",
        label: SOURCE_ITEM.label,
        disabled: false,
        pressed: true,
        expanded: true,
      },
    },
  );
  toolPopover(host, "place");
  assert.equal(host.popover, "place", "one Tool palette for another");
  toolPopover(host, "geiger");
  assert.equal(host.popover, "", "a Tool with none closes it");
  host.popover = "brand";
  toolPopover(host, "geiger");
  assert.equal(host.popover, "brand", "any other popover stays");
  assert.equal(toolbarFace(GEIGER_ITEM, VIEW).expanded, undefined);
});

test("each toggle is pressed while its flag is on, and never selects a Tool", () => {
  const off = toolbarFace(CHAMBER_ITEM, VIEW);
  assert.deepEqual(off, { icon: 'chamber', label: CHAMBER_ITEM.label, disabled: false, pressed: false }); // prettier-ignore
  assert.equal(
    toolbarFace(CHAMBER_ITEM, { ...VIEW, cloudChamber: true }).pressed,
    true,
  );
  assert.equal(
    toolbarFace(SOURCE_ITEM, { ...VIEW, cloudChamber: true }).pressed,
    false,
  );
  assert.equal(toolPopoverId("chamber"), null);
  assert.equal(UI_ICONS.chamber, "line-squiggle");
  const a = (/** @type {object} */ v) =>
    toolbarFace(ANALYSIS_ITEM, { ...VIEW, ...v }).pressed;
  assert.deepEqual([a({}), a({ analysisOpen: true }), a({ cloudChamber: true })], [false, true, false]); // prettier-ignore
  assert.equal(
    toolbarFace(CHAMBER_ITEM, { ...VIEW, analysisOpen: true }).pressed,
    false,
  );
  assert.equal(toolPopoverId("analysis"), null);
});

test("while radiationWhy is set the layer items are disabled and say why; the analysis toggle and the rest are not", () => {
  const off = { ...VIEW, radiationWhy: WHY };
  for (const it of [
    PHOTON_ITEM,
    ELECTRON_ITEM,
    SOURCE_ITEM,
    GEIGER_ITEM,
    SPECTROMETER_ITEM,
    CHAMBER_ITEM,
  ]) {
    const f = toolbarFace(it, off);
    assert.deepEqual(
      [f.disabled, f.label],
      [true, `${it.label}, unavailable. ${WHY}`],
    );
    assert.equal(toolbarFace(it, VIEW).disabled, false);
  }
  assert.deepEqual(toolbarFace(ANALYSIS_ITEM, off), { icon: 'analysis', label: ANALYSIS_ITEM.label, disabled: false, pressed: false }); // prettier-ignore
  const others = TOOLBAR_ITEMS.filter((i) => !RADIATION_ITEMS.includes(i));
  for (const it of others)
    assert.equal(
      toolbarFace(it, { ...off, paused: true, canUndo: true }).disabled,
      false,
      it.key,
    );
  const f = { icon: "x", label: "L", disabled: false };
  assert.equal(
    radiationFace(f, "hand", off),
    f,
    "another item is left as it was",
  );
});
