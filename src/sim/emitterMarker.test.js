/**
 * The Emitter_Markers from the Emitter_Read (subatomic-expansion task 15.11;
 * Req 54.1, 54.2, 54.4; design Component 29, OD32), on the vendored
 * Wasm_Build's scene meta:
 * - each of the six photon-kick scenes has one Light_Source on its box's left
 *   face, centred, with the photon energy, wavelength, band and label of its
 *   ignition, and that energy and source code are what the kernel's
 *   Photolysis_Record holds when the ignition fires (task 15.13 reads both);
 * - neutron_activation's beam marker sits at the kernel origin, isotropic,
 *   labelled with its kind, its kT at the kernel's bath and its source;
 *   beam_target's (task 15.14) at its origin, directed along +x;
 * - every other catalog scene has no marker.
 * **Validates: Requirements 54.1, 54.2, 54.4**
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as kernel from "../vendor/wasm-kernel/wasm_kernel.js";
import { EXPERIMENT_CATALOG } from "../data/experimentCatalog.js";
import { PHOTOLYSIS_F, PHOTOLYSIS_STRIDE } from "./simProtocolTracks.js";
import { HC_EV_NM } from "./particlePalette.js";
import { beamEmitter, emitterMarkers, lightCode, lightSource, lightSourceAt } from './emitterMarker.js'; // prettier-ignore

const WASM = fileURLToPath(
  new URL("../vendor/wasm-kernel/wasm_kernel_bg.wasm", import.meta.url),
);
kernel.initSync({ module: readFileSync(WASM) });
const meta = (/** @type {string} */ id) =>
  JSON.parse(kernel.wasm_get_scene_meta(id));
const boxOf = (/** @type {any} */ m) => [m.width_pm, m.height_pm, m.depth_pm];

/** The six photon-kick scenes: title, detail, the Photolysis_Record source, band. */
const LIGHTS = {
  ozone: [
    "UV lamp · 121.6 nm",
    "10.2 eV photons (984 kJ/mol) · origin illustrative",
    1,
    "uv",
  ],
  knallgas_3d_ign: [
    "UV lamp · 199.4 nm",
    "6.22 eV photons (600 kJ/mol) · origin illustrative",
    1,
    "uv",
  ],
  h2_cl2: [
    "UV lamp · 332.3 nm",
    "3.73 eV photons (360 kJ/mol) · origin illustrative",
    1,
    "uv",
  ],
  knallgas: [
    "UV flash · 199.4 nm",
    "6.22 eV photons (600 kJ/mol) · with the Spark · origin illustrative",
    2,
    "uv",
  ],
  knallgas_3d: [
    "UV flash · 199.4 nm",
    "6.22 eV photons (600 kJ/mol) · with the Spark · origin illustrative",
    2,
    "uv",
  ],
  h2_f2: [
    "Blue flash · 478.5 nm",
    "2.59 eV photons (250 kJ/mol) · with the Spark · origin illustrative",
    2,
    "visible",
  ],
};

test("each photon-kick scene has one Light_Source on the left face, centred, with its photon", () => {
  for (const [id, [title, detail, source, band]] of Object.entries(LIGHTS)) {
    const m = meta(id);
    const [W, H, D] = boxOf(m);
    const list = emitterMarkers(m.ignition, [W, H, D], { bathK: m.bath_temp });
    assert.equal(list.length, 1, id);
    const l = /** @type {any} */ (list[0]);
    assert.deepEqual([l.type, l.x, l.y, l.z], ['light', 0, H / 2, 0], `${id}: the left face, centred`); // prettier-ignore
    assert.deepEqual(lightSourceAt([W, H, D]), { x: 0, y: H / 2, z: 0 });
    assert.deepEqual(
      [l.title, l.detail, l.label],
      [title, detail, `${title} · ${detail}`],
      id,
    );
    assert.deepEqual([l.source, lightCode(m.ignition), l.band, l.kj], [source, source, band, m.ignition.energy_kj], id); // prettier-ignore
    assert.ok(Math.abs(l.nm * l.eV - HC_EV_NM) < 1e-9, `${id}: λ = hc/E`);
    assert.match(l.colour, /^rgb\(\d+ \d+ \d+\)$/, id);
    assert.equal(l.style, band === 'uv' ? 'dash' : 'solid', `${id}: the Particle_Palette's line style`); // prettier-ignore
  }
  // Ozone's 984 kJ/mol is Lyman-α.
  const o = /** @type {any} */ (
    lightSource(meta("ozone").ignition, [2400, 2400, 2400])
  );
  assert.equal(o.nm.toFixed(2), "121.57");
});

test("the kernel kicks with the Light_Source’s energy and source code when the ignition fires", () => {
  for (const id of Object.keys(LIGHTS)) {
    kernel.wasm_init();
    assert.ok(kernel.wasm_load_scene(id), id);
    const l = /** @type {any} */ (
      lightSource(meta(id).ignition, boxOf(meta(id)))
    );
    assert.ok(kernel.wasm_fire_ignition(), `${id}: fires`);
    kernel.step_frame();
    const rows = Array.from(kernel.get_photolysis_hits());
    assert.ok(rows.length >= PHOTOLYSIS_STRIDE, `${id}: kicked`);
    for (let o = 0; o < rows.length; o += PHOTOLYSIS_STRIDE) {
      const [e, s] = [
        rows[o + PHOTOLYSIS_F.E_KJ],
        rows[o + PHOTOLYSIS_F.SOURCE],
      ];
      assert.deepEqual(
        [e, s],
        [l.kj, l.source],
        `${id}: hit ${o / PHOTOLYSIS_STRIDE}`,
      );
    }
  }
});

test("neutron_activation’s beam marker: at the kernel origin, isotropic, its kT at the bath", () => {
  const m = meta("neutron_activation");
  const [b] = /** @type {any[]} */ (emitterMarkers(m.ignition, boxOf(m), { bathK: m.bath_temp, frame: 100 })); // prettier-ignore
  assert.deepEqual([b.type, b.x, b.y, b.z, b.dir, b.kind, b.particle, b.since], ['beam', 60, 600, 0, null, 'n-thermal', 'neutron', 10]); // prettier-ignore
  assert.equal(m.bath_temp, 298);
  assert.deepEqual(
    [b.title, b.detail],
    ["Thermal neutrons · 25.7 meV", "moderated source"],
  );
  assert.equal(b.label, "Thermal neutrons · 25.7 meV · moderated source");
  assert.equal(beamEmitter(m.ignition, { bathK: 0 })?.title, 'Thermal neutrons · 25.3 meV', '293.6 K at 0 K'); // prettier-ignore
  const fast = { ...m.ignition, mode: "ambe" };
  assert.equal(
    beamEmitter(fast)?.label,
    "Fast neutrons · mean 4.2 MeV · ²⁴¹Am-Be",
  );
  const p = { type: 'beam', mode: 'mono', el_a: 5, energy_kj: 5000, frames: 4, pos: [1, 2, 3], dir: [1, 0, 0] }; // prettier-ignore
  assert.deepEqual([beamEmitter(p)?.label, beamEmitter(p)?.dir], ['Protons · 5 MeV · accelerator', [1, 0, 0]]); // prettier-ignore
  assert.equal(
    lightSource(m.ignition, boxOf(m)),
    null,
    "a beam is no Light_Source",
  );
});
test("beam_target’s beam marker: at the kernel origin, along +x (task 15.14)", () => {
  const m = meta("beam_target");
  const [b] = /** @type {any[]} */ (emitterMarkers(m.ignition, boxOf(m), { bathK: m.bath_temp, frame: 100 })); // prettier-ignore
  assert.deepEqual([b.type, b.x, b.y, b.z, b.dir, b.kind, b.since], ['beam', 60, 600, 0, [1, 0, 0], 'n-thermal', 10]); // prettier-ignore
  assert.equal(b.label, "Thermal neutrons · 25.7 meV · moderated source");
  assert.equal(lightSource(m.ignition, boxOf(m)), null);
});

test("xray_tube’s beam marker names its 100 keV electron gun (task 7.6)", () => {
  const m = meta("xray_tube");
  const [b] = /** @type {any[]} */ (emitterMarkers(m.ignition, boxOf(m), { bathK: m.bath_temp, frame: 10 })); // prettier-ignore
  assert.deepEqual(
    [b.type, b.particle, b.kind, b.since],
    ["beam", "electron", "beta-", 0],
  );
  assert.deepEqual([b.x, b.y, b.z, b.dir], [850, 600, -45, m.ignition.dir.map((v) => v / Math.hypot(...m.ignition.dir))]); // prettier-ignore
  assert.equal(b.label, "Electrons · 100 keV · electron gun");
});

test("no marker for a scene without a source", () => {
  const marked = new Set([
    ...Object.keys(LIGHTS),
    "neutron_activation",
    "beam_target",
    "xray_tube",
  ]);
  const none = EXPERIMENT_CATALOG.filter((e) => !marked.has(e.id));
  assert.ok(none.length > 30, `${none.length} scenes`);
  for (const e of none) {
    const m = meta(e.id);
    assert.deepEqual(emitterMarkers(m.ignition, boxOf(m)), [], `${e.id} (${m.ignition?.type} ${m.ignition?.mode})`); // prettier-ignore
  }
  assert.deepEqual(emitterMarkers(undefined, [1, 1, 1]), []);
  assert.deepEqual(emitterMarkers({ type: 'spark', mode: 'discharge', energy_kj: 0 }, [1, 1, 1]), []); // prettier-ignore
  assert.equal(
    lightSource({ type: "photolysis", energy_kj: 0 }, [1, 1, 1]),
    null,
    "no photon energy",
  );
});
