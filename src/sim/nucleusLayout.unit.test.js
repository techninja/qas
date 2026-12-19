/** Unit examples for the Nucleus_View projected-sphere layout (task 15.18). */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_NUCLEON_MARKERS,
  NUCLEAR_RADIUS_FM,
  nucleusLayout,
  nucleusRadiusFm,
} from "./nucleusLayout.js";

const counts = (layout) =>
  layout.nucleons.reduce((out, p) => ((out[p.kind] += 1), out), {
    proton: 0,
    neutron: 0,
  });

test("the nuclear radius is 1.2 times the cube root of the mass number", () => {
  assert.equal(nucleusRadiusFm(1, 0), NUCLEAR_RADIUS_FM);
  assert.equal(nucleusRadiusFm(0, 0), 0);
  assert.ok(Math.abs(nucleusRadiusFm(8, 8) - 1.2 * Math.cbrt(16)) < 1e-12);
});

test("oxygen-16 has eight proton and eight neutron markers inside its sphere", () => {
  const layout = nucleusLayout(8, 8);
  assert.deepEqual(counts(layout), { proton: 8, neutron: 8 });
  assert.equal(layout.nucleons.length, 16);
  for (const point of layout.nucleons)
    assert.ok(
      Math.hypot(point.x, point.y, point.depth) <= layout.radiusFm + 1e-12,
    );
});

test("oganesson-294 draws every nucleon below the large-A marker cap", () => {
  const layout = nucleusLayout(118, 176);
  assert.deepEqual([layout.a, layout.shown, layout.omitted], [294, 294, 0]);
  assert.deepEqual(counts(layout), { proton: 118, neutron: 176 });
});

test("an out-of-table mass uses the representative marker cap", () => {
  const layout = nucleusLayout(200, 200);
  assert.deepEqual(
    [layout.shown, layout.omitted, layout.nucleons.length],
    [MAX_NUCLEON_MARKERS, 400 - MAX_NUCLEON_MARKERS, MAX_NUCLEON_MARKERS],
  );
});
