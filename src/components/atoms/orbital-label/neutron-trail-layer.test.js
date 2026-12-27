/**
 * The neutron trail on a real canvas, end to end (subatomic-expansion task
 * 15.12; Req 55.1, 55.2). The real Wasm kernel runs atom_builder (layer on,
 * the Decay_Clock at 1, so a free neutron lives its 609.8 s) in the
 * Sim_Worker. A thermal neutron (25.3 meV, 3.3 pm a frame) is fired along +x
 * above the atoms and the run steps one frame at a time, each Snapshot
 * mirrored as the page does, and `renderSimulation` draws the whole box at
 * the two tablet viewports, 1024 × 768 and 768 × 1024:
 * - the normal view draws the neutron's ring and, behind it, a trail of its
 *   recent path that reads back as lit pixels along its row, at least 30 px
 *   long and brighter near the ring than at its tail;
 * - the Cloud_Chamber_View draws no neutron track (the Track_Buffer holds
 *   none) and no trail, and its legend's last line says why.
 * **Validates: Requirements 55.1, 55.2**
 */
import { expect } from '@open-wc/testing';
import { setViewport } from '@web/test-runner-commands';
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { initWasm, stepPhysicsWasm, wasmLoadScene, wasmReady } from '#sim/wasmBridge.js';
import { onSnapshot, onTrackDelivery } from '#sim/snapshotTick.js';
import { renderSimulation } from '#sim/renderer.js';
import { lastView } from '#sim/renderPick.js';
import { ingestTracks, pageTracks } from '#sim/rendererTracks.js';
import { clearParticles, mirrorParticles, mirroredParticles } from '#sim/particleMirror.js';
import { neutronTrailStats } from '#sim/rendererParticles.js';
import { NEUTRAL_TEXT } from '#sim/rendererTracksLegend.js';
import { fitScene } from '#pages/sandbox/sandboxFieldFit.js';

const [X0, Y, FRAMES] = [700, 1050, 40]; // pm: above atom_builder's atoms (y 380–800)
const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
let canvas, host, offs;
/** Mirror the newest Snapshot and draw it, as the page's loop does. */
function draw() {
  stepPhysicsWasm();
  renderSimulation();
}
/** Step one frame and draw it once its Snapshot is mirrored. */
async function stepDraw() {
  const f = mirroredParticles().frame;
  await bridge.client.step(1);
  for (let k = 0; k < 40 && !(mirroredParticles().frame > f); k++) {
    await sleep(5);
    stepPhysicsWasm();
  }
  renderSimulation();
}
/** Luma of the canvas pixel (x, y) as seen over black: the normal view's canvas is transparent. */
function lumaOf() {
  const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  return (/** @type {number} */ x, /** @type {number} */ y) => {
    const i = 4 * (Math.round(y) * canvas.width + Math.round(x));
    return ((0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) * data[i + 3]) / 255;
  };
}
/** The brightest luma over rows y − 2 … y + 2 at column x. */
const peak = (luma, x, y) => Math.max(...[-2, -1, 0, 1, 2].map((d) => luma(x, y + d)));

before(async () => {
  await initWasm();
  expect(wasmReady()).to.equal(true);
  offs = [onSnapshot((s) => s && mirrorParticles(s)), onTrackDelivery((d) => ingestTracks(d))];
});
after(() => {
  offs.forEach((off) => off());
  host?.remove();
  SimState.paused = false;
  SimState.view = { mode: 'ortho', locality: 1 };
  return setViewport({ width: 800, height: 600 });
});

describe('the neutron trail (real kernel, real canvas)', () => {
  for (const [w, h] of [
    [1024, 768],
    [768, 1024],
  ]) {
    it(`${w}×${h}: a thermal neutron leaves a readable trail; the chamber draws no neutron track`, async function () {
      this.timeout(30000);
      await setViewport({ width: w, height: h });
      host?.remove();
      host = document.createElement('div');
      host.innerHTML = `<div id="canvasContainer" style="position:fixed;left:0;top:0;width:${w}px;height:${h}px">
        <canvas id="simCanvas" width="${w}" height="${h}" style="display:block;width:${w}px;height:${h}px"></canvas></div>`;
      document.body.append(host);
      canvas = document.getElementById('simCanvas');
      SimState.view = { mode: 'ortho', locality: 1 };
      await wasmLoadScene('atom_builder');
      SimState.paused = true;
      clearParticles();
      draw();
      fitScene(canvas, true); // the whole box on the canvas, as a Lab_Gallery load frames it
      draw();
      const [base, ingested] = [lumaOf(), pageTracks().ingested];
      bridge.client.send('particle', { kind: 'neutron', x: X0, y: Y, z: 0, dx: 1, dy: 0, dz: 0, ke: 2.53e-5 }); // prettier-ignore
      for (let k = 0; k < FRAMES; k++) await stepDraw();
      const { buf, n } = mirroredParticles();
      expect([n, buf[1]], 'one neutron in flight').to.deep.equal([1, 4]);
      const x = buf[2];
      expect(x - X0, 'it drifted 3.3 pm a frame').to.be.within(3.2 * (FRAMES - 1), 3.4 * FRAMES);
      const stats = neutronTrailStats();
      expect([stats.ids, stats.segments], 'a trail point a frame').to.deep.equal([1, FRAMES - 1]);
      // Read back along its row: lit behind the ring, from the ring's edge to the oldest point.
      const view = lastView();
      const [hx, hy] = view.project(x, Y, 0);
      const tx = view.project(x - 3.3 * (FRAMES - 2), Y, 0)[0];
      const luma = lumaOf();
      const cols = [];
      for (let c = Math.ceil(tx); c <= Math.floor(hx) - 6; c++) cols.push(peak(luma, c, hy) - peak(base, c, hy)); // prettier-ignore
      const lit = cols.filter((d) => d > 16).length;
      expect(hx - tx, `the trail spans ${(hx - tx).toFixed(1)} px`).to.be.above(30);
      expect(lit, `${lit} of ${cols.length} columns lit`).to.be.at.least(0.9 * cols.length);
      expect(cols.at(-1), `brighter near the ring (${cols.at(-1)}) than at its tail (${cols[0]})`).to.be.above(cols[0]); // prettier-ignore
      expect(peak(luma, hx + 3, hy) - peak(base, hx + 3, hy), 'the ring').to.be.above(60);
      // The Cloud_Chamber_View: no neutron track, no trail, and the legend says why.
      expect(pageTracks().ingested, 'no track vertex for a neutron').to.equal(ingested);
      const texts = [];
      const fillText = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (s, ...a) {
        texts.push(String(s));
        return fillText.call(this, s, ...a);
      };
      SimState.view = { mode: 'ortho', locality: 1, cloudChamber: true };
      try {
        renderSimulation();
      } finally {
        CanvasRenderingContext2D.prototype.fillText = fillText;
      }
      const dark = lumaOf();
      const bright = [];
      for (let c = Math.ceil(tx) - 4; c <= Math.floor(hx) + 6; c++) bright.push(peak(dark, c, hy));
      expect(Math.max(...bright), 'nothing drawn along the neutron’s path').to.be.at.most(24);
      expect(texts, 'the legend’s neutron line').to.include('neutrons: neutral, no track');
      expect(NEUTRAL_TEXT).to.equal('neutrons: neutral, no track');
      SimState.view = { mode: 'ortho', locality: 1 };
    });
  }
});
