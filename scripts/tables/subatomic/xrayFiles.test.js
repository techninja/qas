/* Xray_Table unit/source tests (task 7.1, Requirements 7.3, 7.4, 7.5). */
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { emitXrayInc } from "./emitXray.js";
import { parseXrayCsv } from "./parseXray.js";
import { XRAY_INC_PATH, XRAY_JSON_PATH, xrayCached } from "./sourcesXray.js";
import { xrayJsonFromSources } from "./xray.js";
import { validateXray } from "./xrayValidate.js";

const text = readFileSync(XRAY_JSON_PATH, "utf8");
const fresh = () => JSON.parse(text);

test("the booklet transcription parser preserves printed energy precision", () => {
  assert.deepEqual(
    parseXrayCsv("z,symbol,k_alpha1_ev,k_beta1_ev\n26,Fe,6403.84,7057.98\n"),
    [{ z: 26, symbol: "Fe", k_alpha1_ev: "6403.84", k_beta1_ev: "7057.98" }],
  );
  assert.throws(
    () =>
      parseXrayCsv("z,symbol,k_alpha1_ev,k_beta1_ev\n26,Fe,7057.98,6403.84\n"),
    /invalid K energies/,
  );
});

test("the committed Xray_Table is cited, flagged, monotonic, and follows Moseley", () => {
  const doc = fresh();
  assert.deepEqual(validateXray(doc), []);
  assert.deepEqual(doc.counts, { elements: 12, lines: 24 });
  const energies = doc.elements.map((element) =>
    Number(element.lines[0].energy_ev),
  );
  assert.ok(
    energies.every(
      (energy, index) => index === 0 || energy > energies[index - 1],
    ),
  );
  assert.ok(
    doc.elements
      .flatMap((element) => element.lines)
      .every(
        (line) =>
          line.energy_uncertainty_ev === null &&
          line.flags.includes("uncertainty_not_reported"),
      ),
  );
  const copper = doc.elements.find((element) => element.symbol === "Cu");
  assert.deepEqual(
    copper.lines.map((line) => line.energy_ev),
    ["8047.78", "8905.29"],
  );
});

test("the Rust include is exactly the JSON projection", () => {
  const doc = fresh();
  const inc = readFileSync(XRAY_INC_PATH, "utf8");
  assert.equal(inc, emitXrayInc(doc));
  assert.match(inc, /pub const XRAY_ROWS: usize = 12;/);
  assert.match(inc, /\(29, 8047\.78, 8905\.29\), \/\/ Cu/);
});

test(
  "the cached booklet source regenerates the committed JSON",
  { skip: !xrayCached() },
  () => {
    assert.equal(xrayJsonFromSources(), text);
  },
);
