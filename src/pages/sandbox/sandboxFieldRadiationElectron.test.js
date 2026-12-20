/**
 * Electron_Gun energy selection (subatomic-expansion task 7.3; Req 17.3):
 * finite values round and clamp to the accessible picker range, invalid
 * values leave the choice alone, changes announce their energy, and the
 * Illustrative_Marker separates that input from the reduced transport,
 * cross-section and X-ray model. **Validates: Requirements 17.3, 23.1**
 */
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  ELECTRON_ENERGY_EVENT,
  ELECTRON_ENERGY_MAX,
  ELECTRON_ENERGY_MIN,
  ELECTRON_MODEL_WHY,
  electronEnergy,
  setElectronEnergy,
} from "./sandboxFieldRadiationElectron.js";

const doc = () => {
  const events = [];
  return { events, dispatchEvent: (event) => events.push(event) };
};

beforeEach(() => setElectronEnergy(100, doc()));

test("electron energy rounds and clamps to the 1–300 keV picker range", () => {
  const d = doc();
  assert.equal(setElectronEnergy(40.6, d), true);
  assert.equal(electronEnergy(), 41);
  setElectronEnergy(-5, d);
  assert.equal(electronEnergy(), ELECTRON_ENERGY_MIN);
  setElectronEnergy(1000, d);
  assert.equal(electronEnergy(), ELECTRON_ENERGY_MAX);
  assert.equal(setElectronEnergy("not an energy", d), false);
  assert.equal(electronEnergy(), ELECTRON_ENERGY_MAX);
});

test("the Electron_Gun marker separates input energy from illustrative cross sections and X-rays", () => {
  assert.match(
    ELECTRON_MODEL_WHY,
    /selected kinetic energy is used as entered/,
  );
  assert.match(ELECTRON_MODEL_WHY, /100 pm.*cross sections.*Range_Scale.*85:15 Kα\/Kβ.*uniform bremsstrahlung/); // prettier-ignore
  assert.match(
    ELECTRON_MODEL_WHY,
    /Xray_Table line energies.*sourced or equation-based/,
  );
});

test("electron energy changes dispatch the selected value", () => {
  const d = doc();
  setElectronEnergy(125, d);
  assert.deepEqual(
    d.events.map((event) => [event.type, event.detail.energy]),
    [[ELECTRON_ENERGY_EVENT, 125]],
  );
});
