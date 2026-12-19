/** Unit examples for Nucleus_View transitions and Reduced_Motion (task 15.18). */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DECAY_COLUMNS,
  DECAY_FLAGS,
  DECAY_STRIDE,
} from "./simCoreDecayCmds.js";
import { CAPTURE_COLUMNS, CAPTURE_STRIDE } from "./simCoreCaptureCmds.js";
import {
  classifyNucleusChange,
  nucleusAnimation,
  nucleusAnimationFrame,
  radiationNucleusChange,
} from "./nucleusViewAnim.js";

const c = (z, n, ne = z) => ({ z, n, ne });
function row(columns, stride, values) {
  const out = new Float64Array(stride);
  for (const [name, value] of Object.entries(values))
    out[columns.indexOf(name)] = value;
  return out;
}

test("composition differences classify fly-ins, beta flips, alpha loss and electron-only changes", () => {
  const cases = [
    [c(8, 8), c(9, 8), "add-proton"],
    [c(8, 8), c(8, 9), "add-neutron"],
    [c(8, 8), c(9, 7), "beta-"],
    [c(8, 8), c(7, 9), "beta+"],
    [c(8, 8), c(6, 6), "alpha"],
    [c(8, 8, 8), c(8, 8, 9), "electron"],
  ];
  for (const [before, after, type] of cases)
    assert.equal(classifyNucleusChange(before, after).type, type);
});

test("decay and capture rows identify gamma, electron capture, breakup and incoming kind", () => {
  const decay = (values) => ({
    type: "decay",
    row: row(DECAY_COLUMNS, DECAY_STRIDE, {
      slot: 7,
      z0: 8,
      n0: 8,
      z1: 8,
      n1: 8,
      ...values,
    }),
  });
  assert.equal(radiationNucleusChange(decay({ mode: 4 })).type, "gamma");
  assert.equal(
    radiationNucleusChange(decay({ mode: 3, z1: 7, n1: 9 })).type,
    "ec",
  );
  assert.equal(
    radiationNucleusChange(
      decay({ mode: 5, n1: 7, flags: DECAY_FLAGS.BREAKUP }),
    ).type,
    "breakup",
  );
  const capture = {
    type: "capture",
    row: row(CAPTURE_COLUMNS, CAPTURE_STRIDE, {
      slot: 7,
      kind: 4,
      z0: 8,
      n0: 8,
      z1: 8,
      n1: 9,
    }),
  };
  assert.equal(radiationNucleusChange(capture).label, "neutron capture");
});

test("Reduced_Motion produces one settled frame instead of a timed transition", () => {
  const change = classifyNucleusChange(c(1, 0), c(1, 1));
  const moving = nucleusAnimation(change, 100, false);
  assert.deepEqual(nucleusAnimationFrame(moving, 460), {
    change,
    progress: 0.5,
    active: true,
  });
  const still = nucleusAnimation(change, 100, true);
  assert.deepEqual(nucleusAnimationFrame(still, 100), {
    change,
    progress: 1,
    active: false,
  });
});
