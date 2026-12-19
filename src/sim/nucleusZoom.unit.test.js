/** Unit examples for the nucleon zoom (subatomic-expansion task 15.20). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { nucleusLayout } from "./nucleusLayout.js";
import {
  nucleonAtPoint,
  nucleonCanvasPoint,
  nucleonZoomModel,
  nucleonZoomPhase,
} from "./nucleusZoom.js";

const flavours = (model) => model.valence.map((q) => q.flavour).join("");

test("a proton shows uud and a neutron shows udd with all colour charges", () => {
  const proton = nucleonZoomModel("proton");
  const neutron = nucleonZoomModel("neutron");
  assert.equal(flavours(proton), "uud");
  assert.equal(flavours(neutron), "udd");
  assert.deepEqual(
    proton.valence.map((q) => q.colour),
    ["red", "green", "blue"],
  );
});

test("each displayed sea pair has one quark and its same-flavour antiquark", () => {
  for (const pair of nucleonZoomModel("proton").sea) {
    assert.equal(pair.quark.flavour, pair.antiquark.flavour);
    assert.equal(pair.quark.anti, false);
    assert.equal(pair.antiquark.anti, true);
  }
});

test("Reduced_Motion fixes the sea and flux phase", () => {
  assert.equal(nucleonZoomPhase(100, true), nucleonZoomPhase(900, true));
  assert.notEqual(nucleonZoomPhase(100, false), nucleonZoomPhase(900, false));
});

test("nucleon hit testing uses the projected marker position", () => {
  const layout = nucleusLayout(1, 1);
  const canvas = {
    getBoundingClientRect: () => ({ left: 20, top: 30, width: 280, height: 160 }),
  };
  const proton = layout.nucleons.find((point) => point.kind === "proton");
  const at = nucleonCanvasPoint(canvas, layout, proton);
  assert.equal(nucleonAtPoint(canvas, layout, at.x, at.y), proton);
  assert.equal(nucleonAtPoint(canvas, layout, -100, -100), null);
});
