/** Tool registry definitions and `ui.tool` persistence. */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_TOOL,
  EXPLORE_TOOL,
  SLINGSHOT_TOOL,
  TOOLS,
  TOOL_IDS,
  createTrapTool,
  toolDef,
  toolOf,
} from "#sim/trapTool.js";

const NN_PER_KJ_MOL_PM = 1.66;
const DT_FS = 0.25;
const { tweezer: T, afm: A, hand: H } = TOOLS;

function memoryStorage() {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

function withWarnings(fn) {
  const warnings = [];
  const warn = console.warn;
  console.warn = (...a) => warnings.push(a);
  try {
    return [fn(), warnings];
  } finally {
    console.warn = warn;
  }
}

test("registry: force caps, damping, and every selectable Tool", () => {
  assert.deepEqual(
    [DEFAULT_TOOL, T.name, A.name],
    ["tweezer", "Optical_Tweezer", "AFM_Tip"],
  );
  const pN = T.cap * NN_PER_KJ_MOL_PM * 1000;
  assert.ok(pN >= 1 && pN <= 60, `tweezer ${pN} pN`);
  assert.ok(A.cap >= 0.6 && A.cap <= 2.4, `AFM ${A.cap} kJ/mol/pm`);
  for (const t of [T, A]) assert.ok(t.k > 0 && Number.isFinite(t.k));
  assert.equal(toolOf("afm"), A);
  for (const bad of ["slingshot", "toString", "", null, 3])
    assert.equal(toolOf(bad), null);
  assert.deepEqual(
    [toolOf("hand"), H.name, H.label],
    [H, "Force_Hand", "Force hand"],
  );
  assert.ok(H.cap * NN_PER_KJ_MOL_PM >= 20);
  assert.ok(Math.sqrt(H.k / 1.008) * DT_FS <= 0.1);
  assert.equal(H.zeta, 1);
  assert.ok(!("zeta" in T) && !("zeta" in A));
  assert.deepEqual(TOOL_IDS, [
    ...["explore", "tweezer", "afm", "hand", "slingshot", "place", "erase"],
    ...["photon", "electron", "source", "geiger", "spectrometer"],
  ]);
  for (const [id, name] of [
    ["photon", "Photon_Source"],
    ["electron", "Electron_Gun"],
    ["source", "Radioactive_Source"],
    ["geiger", "Geiger_Counter"],
  ])
    assert.deepEqual([toolDef(id)?.name, toolOf(id)], [name, null]);
  assert.equal(toolDef("slingshot"), SLINGSHOT_TOOL);
  assert.deepEqual(
    [toolDef("explore"), toolOf("explore")],
    [EXPLORE_TOOL, null],
  );
  assert.deepEqual(
    [toolDef("place")?.name, toolOf("place")],
    ["Place_Tool", null],
  );
  assert.deepEqual(
    [toolDef("erase")?.name, toolDef("erase")?.label],
    ["Erase_Tool", "Erase"],
  );
  assert.equal(toolOf("erase"), null);
  assert.deepEqual([toolDef("hand"), toolDef("bogus")], [H, null]);
});

test("active Tool restores persisted ui.tool over its device fallback", () => {
  const s = memoryStorage();
  const tt = createTrapTool({ storage: s });
  assert.equal(tt.tool(), T);
  assert.equal(createTrapTool({ storage: s, fallback: "hand" }).tool(), H);
  assert.equal(
    createTrapTool({ storage: s, fallback: "slingshot" }).tool(),
    SLINGSHOT_TOOL,
  );
  assert.equal(s.map.has("ui.tool"), false);
  assert.equal(tt.selectTool("afm"), true);
  assert.deepEqual([tt.tool(), s.map.get("ui.tool")], [A, '"afm"']);
  assert.equal(createTrapTool({ storage: s, fallback: "slingshot" }).tool(), A);
  assert.equal(tt.selectTool("bogus"), false);
  for (const id of ["slingshot", "hand"]) {
    assert.equal(tt.selectTool(id), true);
    assert.equal(
      createTrapTool({ storage: s, fallback: "tweezer" }).tool().id,
      id,
    );
  }
  for (const raw of ['"bogus"', "42", "not json"]) {
    s.map.set("ui.tool", raw);
    const [tool, warnings] = withWarnings(() =>
      createTrapTool({ storage: s, fallback: "hand" }).tool(),
    );
    assert.deepEqual([tool, warnings.length], [H, 1], raw);
  }
});
