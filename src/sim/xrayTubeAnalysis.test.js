/**
 * The real xray_tube scene through the Sim_Worker core: its Radiation_Delivery
 * feeds one shared Energy/Spectrum accumulator with the Cu lines and a
 * bremsstrahlung continuum. **Validates: Requirements 16.4, 16.5, 18.2, 48.1**
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as kernel from "../vendor/wasm-kernel/wasm_kernel.js";
import { createSimCore } from "./simCore.js";
import { createRadiationStore, ingestRadiation } from "./radiationIngest.js";
import {
  N_BINS,
  binOf,
  createHistogram,
  syncHistogram,
} from "./radiationHistogram.js";
import { photonBand } from "./particlePalette.js";
import {
  photonCount,
  seriesTotal,
  wavelengthSeries,
} from "./radiationSpectrum.js";

const WASM = fileURLToPath(
  new URL("../vendor/wasm-kernel/wasm_kernel_bg.wasm", import.meta.url),
);
const out = kernel.initSync({ module: readFileSync(WASM) });
const [PHOTON, CU_KA_KEV, CU_KB_KEV] = [0, 8.04778, 8.90529];

test("xray_tube delivers its continuum and Cu lines to Energy and Spectrum", () => {
  const c = createSimCore(kernel, () => out.memory);
  c.submit({ type: "loadScene", id: "xray_tube", idBase: 1000 });
  const s = createRadiationStore();
  for (let frame = 0; frame < 360; frame++) {
    c.submit({ type: "step", n: 1 });
    const delivery = c.snapshot().tracks;
    if (delivery) ingestRadiation(s, delivery);
  }
  const h = createHistogram();
  syncHistogram(h, s, {
    frames: Infinity,
    since: { epoch: s.epoch, frame: 0 },
    now: s.frame,
  });
  const occupied = [];
  for (let bin = 0; bin < N_BINS; bin++)
    if (h.counts[PHOTON * N_BINS + bin]) occupied.push(bin);
  assert.ok(
    h.counts[binOf(CU_KA_KEV)] > 0,
    "Cu Kα reaches the Energy_Histogram",
  );
  assert.ok(
    h.counts[binOf(CU_KB_KEV)] > 0,
    "Cu Kβ reaches the Energy_Histogram",
  );
  assert.ok(
    occupied.length > 5,
    `bremsstrahlung occupies ${occupied.length} energy bins`,
  );
  const wavelengths = wavelengthSeries(h);
  assert.equal(
    seriesTotal(wavelengths),
    photonCount(h),
    "Spectrum projects the same photon counts",
  );
  assert.equal(
    photonBand(CU_KA_KEV * 1e3).name,
    "X-ray",
    "the non-visible palette labels the line",
  );
  assert.equal(photonBand(CU_KB_KEV * 1e3).name, "X-ray");
});
