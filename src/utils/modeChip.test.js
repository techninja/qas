/**
 * The Mode_Chip face (canvas-first-ui tasks 30.1, 30.2; Req 37.11, 37.12;
 * design §30): "Placing" and the chosen element's symbol in the Build tint
 * while the Place_Tool is active, "Erasing" in warning red while the
 * Erase_Tool is, hidden for every other Tool, and the same face whatever the
 * Toolbar's autohide state, since it reads none. (The full Property 53 run
 * is task 30.3.)
 * **Validates: Requirements 37.11, 37.12**
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { TOOL_IDS } from "#sim/trapToolRegistry.js";
import { contextOf } from "#utils/toolbarContexts.js";
import {
  ERASING_TINT,
  HIDDEN_FACE,
  LAYER_OFF_TINT,
  modeChipFace,
} from "#utils/modeChip.js";
import { UI_ICONS } from "#utils/uiIcons.js";

test('the Place_Tool shows "Placing" and the element, in the Build tint', () => {
  assert.deepEqual(modeChipFace("place", "O"), {
    shown: true,
    text: "Placing O",
    icon: "place",
    tint: "#34d399",
  });
  assert.equal(
    contextOf("place")?.key,
    "build",
    "the Place_Tool is a Build Tool",
  );
  assert.equal(modeChipFace("place", "Na").text, "Placing Na");
  assert.equal(
    modeChipFace("place", "").text,
    "Placing",
    "no element chosen yet",
  );
  assert.equal(UI_ICONS.place, "map-pin-plus", "the icon resolves");
});

test('the Erase_Tool shows "Erasing" in warning red, whatever element is armed (task 30.2)', () => {
  const erasing = {
    shown: true,
    text: "Erasing",
    icon: "erase",
    tint: "#f87171",
  };
  assert.equal(ERASING_TINT, "#f87171");
  for (const el of ["", "O", "Na"])
    assert.deepEqual(modeChipFace("erase", el), erasing, el);
  assert.deepEqual(modeChipFace("erase"), erasing, "no element given");
  assert.equal(
    contextOf("erase")?.key,
    "build",
    "the Erase_Tool is a Build Tool",
  );
  assert.notEqual(
    ERASING_TINT,
    contextOf("erase")?.tint,
    "red, not the Build tint",
  );
  assert.equal(UI_ICONS.erase, "eraser", "the icon resolves");
});

test('the Radiation Tools show "Emitting α" and "Counting", or the layer off (subatomic 3.13)', () => {
  const tint = contextOf("source")?.tint;
  assert.equal(contextOf("geiger")?.key, "radiation");
  assert.deepEqual(
    modeChipFace("source", "O", { source: "α", layerOn: true }),
    {
      ...{ shown: true, text: "Emitting α", icon: "source", tint },
    },
  );
  assert.equal(
    modeChipFace("source", "", { source: "β⁻" }).text,
    "Emitting β⁻",
    "on by default",
  );
  assert.equal(modeChipFace("source").text, "Emitting", "no source given");
  assert.equal(
    modeChipFace("photon", "", { photon: "589 nm" }).text,
    "Emitting 589 nm",
  );
  assert.equal(
    modeChipFace("electron", "", { electron: "100 keV" }).text,
    "Firing 100 keV e⁻",
  );
  assert.deepEqual(modeChipFace("geiger", "O", { source: "α" }), {
    ...{ shown: true, text: "Counting", icon: "geiger", tint },
  });
  assert.deepEqual(modeChipFace("spectrometer"), {
    ...{ shown: true, text: "Measuring spectrum", icon: "spectrometer", tint },
  });
  for (const id of ["photon", "electron", "source", "geiger", "spectrometer"]) {
    const off = {
      shown: true,
      text: "Subatomic layer off",
      icon: id,
      tint: LAYER_OFF_TINT,
    };
    assert.deepEqual(
      modeChipFace(id, "O", { source: "γ", layerOn: false }),
      off,
      id,
    );
  }
  assert.deepEqual(
    [
      UI_ICONS.photon,
      UI_ICONS.electron,
      UI_ICONS.source,
      UI_ICONS.geiger,
      UI_ICONS.spectrometer,
    ],
    ["flashlight", "scan-line", "radiation", "activity", "scan-line"],
  );
  assert.equal(
    modeChipFace("place", "O", { layerOn: false }).text,
    "Placing O",
    "layer-free",
  );
});

test("every other Tool hides it (37.12), and the autohide state never changes the face", () => {
  const shows = [
    "place",
    "erase",
    "photon",
    "electron",
    "source",
    "geiger",
    "spectrometer",
  ];
  for (const id of TOOL_IDS.filter((t) => !shows.includes(t))) {
    assert.deepEqual(modeChipFace(id, "O"), HIDDEN_FACE, id);
  }
  assert.deepEqual(modeChipFace("bogus", "O"), HIDDEN_FACE);
  // The face takes no Toolbar state: a shown or autohidden bar gives the same face.
  const call = /** @type {any} */ (modeChipFace);
  for (const autohide of [true, false]) {
    for (const shown of [true, false]) {
      assert.deepEqual(
        call("place", "C", { autohide, shown }),
        modeChipFace("place", "C"),
      );
      assert.deepEqual(
        call("erase", "C", { autohide, shown }),
        modeChipFace("erase", "C"),
      );
      assert.deepEqual(call("hand", "C", { autohide, shown }), HIDDEN_FACE);
    }
  }
  assert.equal(Object.isFrozen(HIDDEN_FACE), true);
});
