/**
 * The Emitter_Markers on a real canvas (subatomic-expansion task 15.11; Req
 * 54.1, 54.4; design Component 29, OD32), at 1024 × 768 and 768 × 1024: the
 * real Wasm kernel loads each scene in the Sim_Worker, `syncSceneState` frames
 * it at the Zoom_Fit as a Lab_Gallery pick does, and `renderSimulation` draws
 * it, read back from the canvas:
 * - ozone (Subatomic_Layer off) draws its UV lamp at full strength, its
 *   window on the box's left face, centred, glowing violet, in 2D and 3D;
 *   h2_cl2 and knallgas_3d theirs too, labelled with their wavelength;
 * - neutron_activation draws its moderated source at the kernel's origin,
 *   dimmed with "· stopped" once the Scene_Beam_Switch stops it;
 * - each housing and label lies on the canvas, clear of the Toolbar band,
 *   the Scale_Bar, the Orientation_Gizmo and the rate HUD;
 * - a scene without a source draws none.
 * **Validates: Requirements 54.1, 54.4**
 */
import { expect } from '@open-wc/testing';
import { setViewport } from '@web/test-runner-commands';
import SimState from '#store/SimState.js';
import { initWasm, stepPhysicsWasm, wasmLoadScene, wasmReady } from '#sim/wasmBridge.js';
import { syncSceneState } from '#sim/experimentSync.js';
import { renderSimulation } from '#sim/renderer.js';
import { lastView } from '#sim/renderPick.js';
import { subatomicOn } from '#sim/wasmBridgeComp.js';
import { lastEmitters, loadedLightSource } from '#sim/rendererEmitter.js';
import { SCALE_BAR, scaleBarLayout } from '#sim/renderScaleBar.js';
import { gizmoBox } from '#sim/rendererGizmo.js';
import { setSceneBeam } from '#pages/sandbox/sandboxFieldBeamControl.js';

const TABLETS = [[1024, 768], [768, 1024]]; // prettier-ignore
let canvas, host;
/** Load `id` as a Lab_Gallery pick frames it, in `mode`, and draw it. */
async function show(/** @type {string} */ id, mode = 'ortho') {
  SimState.view = { mode, locality: 1 };
  const meta = await wasmLoadScene(id);
  syncSceneState(meta, false, { frame: true });
  stepPhysicsWasm();
  renderSimulation();
  return meta;
}
/** Whether the rects `a` and `b` overlap. */
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h; // prettier-ignore
/** The overlays a marker must keep clear of on a `w` × `h` canvas (px rects). */
function obstacles(w, h, persp) {
  const bar = scaleBarLayout(persp, w, h, 60, SCALE_BAR.maxPx);
  const g = gizmoBox(w, h);
  const list = { toolbar: { x: 0, y: 0, w, h: 80 }, scaleBar: bar, rateHud: { x: w - 340, y: h - 44, w: 340, h: 44 } }; // prettier-ignore
  return persp ? { ...list, gizmo: { x: g.x - g.w / 2, y: g.y - g.h / 2, w: g.w, h: g.h } } : list;
}
/** Every marker of the last draw on the canvas and clear of the overlays. */
function clearOfOverlays(w, h, persp) {
  for (const m of lastEmitters())
    for (const [part, r] of Object.entries({ body: m.body, label: m.labelRect })) {
      expect(r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h, `${part} ${JSON.stringify(r)} on the canvas`).to.equal(true); // prettier-ignore
      for (const [name, o] of Object.entries(obstacles(w, h, persp)))
        expect(overlap(r, o), `${m.type} ${part} clear of the ${name}`).to.equal(false);
    }
}
/** The RGBA at canvas px (x, y). */
const px = (x, y) => [...canvas.getContext('2d').getImageData(Math.round(x), Math.round(y), 1, 1).data]; // prettier-ignore
/** The pixels of the rect `r` drawn in the full Radiation tint (the beam label's title). */
function tinted(r) {
  const d = canvas.getContext('2d').getImageData(Math.round(r.x), Math.round(r.y), Math.round(r.w), Math.round(r.h)).data; // prettier-ignore
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] > 180 && d[i + 1] > 140 && d[i + 2] < 120) n++;
  return n;
}

before(async () => {
  await initWasm();
  expect(wasmReady()).to.equal(true);
});
afterEach(() => host?.remove());
after(async () => {
  SimState.view = { mode: 'ortho', locality: 1 };
  SimState.currentIgnition = null;
  await setViewport({ width: 800, height: 600 });
});

describe('Emitter_Markers (real kernel, real canvas)', () => {
  for (const [w, h] of TABLETS)
    it(`draws each scene's lamp and beam at ${w}×${h}`, async function () {
      this.timeout(60000);
      await setViewport({ width: w, height: h });
      host = document.createElement('div');
      host.innerHTML = `<canvas id="simCanvas" width="${w}" height="${h}" style="position:fixed;left:0;top:0;width:${w}px;height:${h}px"></canvas>`; // prettier-ignore
      document.body.append(host);
      canvas = document.getElementById('simCanvas');
      for (const mode of ['ortho', 'persp']) {
        const meta = await show('ozone', mode);
        expect(subatomicOn(), 'ozone loads with the layer off').to.equal(false);
        const [lamp] = lastEmitters();
        expect([lastEmitters().length, lamp.type, lamp.alpha, lamp.label]).to.deep.equal([1, 'light', 1, 'UV lamp · 121.6 nm · 10.2 eV photons (984 kJ/mol) · origin illustrative']); // prettier-ignore
        const at = lastView().project(0, meta.height_pm / 2, 0);
        expect(lamp.anchor, `${mode}: the window on the left face, centred`).to.deep.equal([at[0], at[1]]); // prettier-ignore
        expect(loadedLightSource()).to.include({ x: 0, y: meta.height_pm / 2, z: 0, kj: 984, source: 1 }); // prettier-ignore
        const [r, g, b] = px(lamp.anchor[0] - 2, lamp.anchor[1]);
        expect(b > g + 60 && r > g, `${mode}: a violet window ${[r, g, b]}`).to.equal(true);
        clearOfOverlays(w, h, mode === 'persp');
      }
      for (const [id, title] of [
        ['h2_cl2', 'UV lamp · 332.3 nm'],
        ['knallgas_3d', 'UV flash · 199.4 nm'],
      ])
        // prettier-ignore
        for (const mode of ['ortho', 'persp']) {
          await show(id, mode);
          expect(lastEmitters().map((m) => m.label.split(' · ').slice(0, 2).join(' · ')), `${id} ${mode}`).to.deep.equal([title]); // prettier-ignore
          clearOfOverlays(w, h, mode === 'persp');
        }
      await show('neutron_activation');
      expect(subatomicOn(), 'neutron_activation loads with the layer on').to.equal(true);
      const [on] = lastEmitters();
      expect([on.type, on.on, on.alpha, on.label]).to.deep.equal(['beam', true, 1, 'Thermal neutrons · 25.7 meV · moderated source']); // prettier-ignore
      const o = lastView().project(60, 600, 0);
      expect(on.anchor, 'the kernel origin').to.deep.equal([o[0], o[1]]);
      clearOfOverlays(w, h, false);
      const lit = tinted(on.labelRect);
      expect(lit, 'the title in the tint').to.be.above(30);
      expect(setSceneBeam(false, document, () => {})).to.equal(true);
      renderSimulation();
      const [off] = lastEmitters();
      expect([off.on, off.alpha, off.label]).to.deep.equal([false, 0.45, 'Thermal neutrons · 25.7 meV · moderated source · stopped']); // prettier-ignore
      expect(tinted(off.labelRect), `dimmed: ${tinted(off.labelRect)} of ${lit}`).to.be.below(lit / 3); // prettier-ignore
      setSceneBeam(true, document, () => {});
      await show('water_liquid');
      expect(lastEmitters(), 'no source, no marker').to.deep.equal([]);
    });
});
