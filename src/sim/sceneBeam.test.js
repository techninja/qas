/**
 * The marker of a scene's own nucleon source (subatomic-expansion task 3.33):
 * the vendored Wasm_Build's scene meta of neutron_activation carries the
 * source's point and direction, and `sceneBeamSource` turns it into the
 * drawn source, its burst ring timed by the kernel's `every`. A scene
 * without a beam has none.
 * **Validates: Requirements 33.4, 17.1**
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as kernel from "../vendor/wasm-kernel/wasm_kernel.js";
import { sceneBeamSource } from "./sceneBeam.js";
import { sourceKind } from "./radiationSources.js";

const WASM = fileURLToPath(
  new URL("../vendor/wasm-kernel/wasm_kernel_bg.wasm", import.meta.url),
);
kernel.initSync({ module: readFileSync(WASM) });
const meta = (/** @type {string} */ id) =>
  JSON.parse(kernel.wasm_get_scene_meta(id));

test("neutron_activation’s meta places its thermal neutron source; the marker follows it", () => {
  const ig = meta("neutron_activation").ignition;
  assert.deepEqual(
    [ig.type, ig.mode, ig.el_a, ig.count, ig.frames, ig.pos, ig.dir],
    ["beam", "thermal", 4, 1, 45, [60, 600, 0], [0, 0, 0]],
  );
  const s = sceneBeamSource(ig, 0);
  assert.deepEqual(s, {
    x: 60,
    y: 600,
    z: 0,
    dir: null,
    kind: "n-thermal",
    since: 0,
  });
  assert.equal(sourceKind(s?.kind ?? "")?.glyph, "n");
  assert.equal(
    sceneBeamSource(ig, 100)?.since,
    10,
    "frames since the burst at 90",
  );
});

test("xray_tube keeps its electron beam kind and normalized aim", () => {
  const ig = meta("xray_tube").ignition;
  const s = sceneBeamSource(ig, 10);
  const n = Math.hypot(...ig.dir);
  assert.deepEqual(
    [ig.el_a, ig.mode, ig.energy_kj, ig.frames],
    [1, "mono", 100, 1],
  );
  assert.deepEqual(s, { x: 850, y: 600, z: -45, dir: ig.dir.map((v) => v / n), kind: 'beta-', since: 0 }); // prettier-ignore
  assert.equal(sourceKind(s?.kind ?? "")?.glyph, "β⁻");
});

test("a collimated proton beam keeps its unit direction and its preset kind; no beam, no marker", () => {
  const ig = {
    type: "beam",
    mode: "mono",
    el_a: 5,
    energy_kj: 20000,
    frames: 4,
    pos: [1, 2, 3],
    dir: [0, 3, 4],
  };
  assert.deepEqual(sceneBeamSource(ig, 6), {
    x: 1,
    y: 2,
    z: 3,
    dir: [0, 0.6, 0.8],
    kind: "p-20",
    since: 2,
  });
  for (const id of ["atom_builder", "knallgas", "tritium_decay"]) {
    const m = meta(id);
    assert.equal(sceneBeamSource(m.ignition, 10), null, id);
    assert.equal(
      "pos" in m.ignition,
      false,
      `${id}: only a beam has a position`,
    );
  }
  assert.equal(sceneBeamSource(undefined, 0), null);
});
