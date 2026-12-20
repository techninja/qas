/**
 * Photon_Source and Electron_Gun command records preserve the selected
 * energy and direction, with a null photon direction representing an
 * isotropic lamp. **Validates: Requirements 17.2, 17.3**
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  electronEmission,
  photonEmission,
} from "./sandboxFieldRadiationEmit.js";

const at = { x: 10, y: 20, z: 30 };

test("a photon command uses zero direction for an isotropic lamp", () => {
  assert.deepEqual(photonEmission(at, null, 589), {
    x: 10,
    y: 20,
    z: 30,
    dx: 0,
    dy: 0,
    dz: 0,
    wavelength: 589,
  });
});

test("an electron command preserves its aimed direction and energy", () => {
  assert.deepEqual(electronEmission(at, [0.6, 0.8, 0], 100), {
    x: 10,
    y: 20,
    z: 30,
    dx: 0.6,
    dy: 0.8,
    dz: 0,
    ke: 100,
  });
});
