/**
 * The Photon_Rays from the Light_Source on a real canvas, end to end
 * (subatomic-expansion task 15.13; Req 56.3, 56.4; design Component 29), at
 * 1024 × 768 and 768 × 1024, in 2D and 3D. The real Wasm kernel runs each
 * scene paused in the Sim_Worker, framed as a Lab_Gallery pick frames it;
 * the light fires, the run steps one frame, and its Radiation_Delivery's
 * photolysis hits reach the page's lamp rays; `renderSimulation` draws the
 * normal view, read back against the frame before the light:
 * - ozone (Subatomic_Layer off), its photolysis armed at frame 10: 8 rays,
 *   each from the UV lamp's window to the midpoint of the O₂ it split, as
 *   the Snapshot of the firing frame placed it, dashed in the UV palette;
 * - knallgas_3d's photon-mode Spark (layer off): 32 rays from its UV flash;
 * - h2_f2's Spark: 6 rays, solid in the visible palette's 478.5 nm blue;
 * - with the layer on, the Cloud_Chamber_View draws none; the normal view does.
 * **Validates: Requirements 56.3, 56.4**
 */
import { expect } from '@open-wc/testing';
import { setViewport } from '@web/test-runner-commands';
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { initWasm, stepPhysicsWasm, wasmFireIgnition, wasmLoadScene, wasmReady } from '#sim/wasmBridge.js'; // prettier-ignore
import { syncSceneState } from '#sim/experimentSync.js';
import { onTrackDelivery } from '#sim/snapshotTick.js';
import { renderSimulation } from '#sim/renderer.js';
import { lastView } from '#sim/renderPick.js';
import { subatomicOn, wasmSetSubatomic } from '#sim/wasmBridgeComp.js';
import { ingestTracks } from '#sim/rendererTracks.js';
import { lampPassStats, pageLampRays } from '#sim/rendererTracksLamp.js';
import { LAMP, LAMP_STRIDE, lampRayPoints } from '#sim/photolysisRays.js';
import { PHOTOLYSIS_F, PHOTOLYSIS_STRIDE } from '#sim/simProtocolTracks.js';
import { lastEmitters } from '#sim/rendererEmitter.js';
import { mic } from '#sim/renderCull.js';

const TABLETS = [[1024, 768], [768, 1024]]; // prettier-ignore
const UV = (/** @type {number[]} */ [r, g, b]) => b > g + 60 && r > g;
const BLUE = (/** @type {number[]} */ [r, g, b]) => b > 180 && r < 90 && b > g + 50;
const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
/** @type {any} */
let canvas, host, offs, fired;
const pixels = () => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
/** Mirror the newest Snapshot and draw it, as the page's loop does. */
async function draw() {
  await sleep(30);
  stepPhysicsWasm();
  renderSimulation();
}
/**
 * Load `id` paused, framed in `mode`, step to the frame before its light
 * and draw it; fire the light (ozone's photolysis armed at frame 10, else
 * the scene's photon-mode Spark), step one frame and draw. Returns the
 * frame before's pixels.
 */
async function fire(/** @type {string} */ id, mode, before = () => {}) {
  [SimState.view, SimState.paused] = [{ mode, locality: 1 }, true];
  stepPhysicsWasm();
  const armed = id === 'ozone';
  const meta = await wasmLoadScene(id, armed ? { sparkAt: 10 } : {});
  syncSceneState(meta, false, { frame: true });
  await bridge.client.step(armed ? 10 : 2);
  await draw();
  const base = pixels();
  before();
  if (!armed) expect(await wasmFireIgnition()).to.equal('ignition');
  await bridge.client.step(1);
  await draw();
  return base;
}
/** The share of the points along ray `k` (15–85 %) drawn in `colour`, and new since `base`. */
function lit(k, base, colour) {
  const out = new Float32Array(8);
  expect(lampRayPoints(pageLampRays(), k, lastView(), out, 0), `ray ${k} placed`).to.equal(true);
  const [now, len] = [pixels(), Math.hypot(out[2] - out[0], out[3] - out[1])];
  let [on, n] = [0, 0];
  for (let d = 0.15 * len; d < 0.85 * len; d++, n++) {
    const [x, y] = [0, 1].map((a) => Math.round(out[a] + ((out[2 + a] - out[a]) * d) / len));
    if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) continue;
    const i = 4 * (y * canvas.width + x);
    const rgb = [now[i], now[i + 1], now[i + 2]];
    if (now[i + 3] > 60 && colour(rgb) && !colour([base[i], base[i + 1], base[i + 2]])) on++;
  }
  return { share: on / Math.max(1, n), out };
}
/** Each kept pair, its record and where the delivery's newest mirrored atoms put it. */
function check(nHits, colour, base, label) {
  const b = pageLampRays();
  expect([fired.n, b.n, lampPassStats().rays, lampPassStats().unplaced], `${label}: hits kept and drawn`).to.deep.equal([nHits, nHits, nHits, 0]); // prettier-ignore
  const [anchor, box] = [lastEmitters()[0].anchor, lastView().box];
  const shares = [];
  for (let k = 0; k < nHits; k++) {
    const p = k * LAMP_STRIDE;
    const [ai, aj] = [fired.at.get(b.data[p + LAMP.I]), fired.at.get(b.data[p + LAMP.J])];
    expect(Boolean(ai && aj), `${label} ${k}: both atoms mirrored`).to.equal(true);
    const mid = [0, 1, 2].map((a) => ai[a] + mic(aj[a] - ai[a], box[a]) / 2);
    expect([0, 1, 2].map((a) => Math.round(b.data[p + LAMP.MX + a] * 100) / 100)).to.deep.equal(mid.map((m) => Math.round(m * 100) / 100)); // prettier-ignore
    const { share, out } = lit(k, base, colour);
    expect([out[0], out[1]].map(Math.round), `${label} ${k}: from the lamp's window`).to.deep.equal(anchor.map(Math.round)); // prettier-ignore
    shares.push(share);
  }
  const median = shares.sort((x, y) => x - y)[shares.length >> 1];
  return median;
}

before(async () => {
  await initWasm();
  expect(wasmReady()).to.equal(true);
  // Before the Track_Buffer's: the newest mirrored atoms of each kicked pair, as the delivery finds them.
  const seen = (d) => {
    if (!(d.nPhotolysis > 0)) return;
    const at = new Map(SimState.atoms.map((a) => [a.id, [a.x, a.y, a.z ?? 0]]));
    fired = { n: d.nPhotolysis, frame: SimState.simFrame, at, fired: d.photolysis[PHOTOLYSIS_F.FRAME] }; // prettier-ignore
    expect(d.photolysis.length >= d.nPhotolysis * PHOTOLYSIS_STRIDE).to.equal(true);
  };
  offs = [onTrackDelivery(seen), onTrackDelivery((d) => ingestTracks(d))];
});
afterEach(() => host?.remove());
after(async () => {
  offs.forEach((off) => off());
  [SimState.paused, SimState.view, SimState.currentIgnition] = [false, { mode: 'ortho', locality: 1 }, null]; // prettier-ignore
  await setViewport({ width: 800, height: 600 });
});

describe('Photon_Rays from the Light_Source (real kernel, real canvas)', () => {
  for (const [w, h] of TABLETS)
    it(`ozone, knallgas_3d and h2_f2 at ${w}×${h}; none in the chamber`, async function () {
      this.timeout(90000);
      await setViewport({ width: w, height: h });
      host = document.createElement('div');
      host.innerHTML = `<div id="canvasContainer" style="position:fixed;left:0;top:0;width:${w}px;height:${h}px">
        <canvas id="simCanvas" width="${w}" height="${h}" style="display:block;width:${w}px;height:${h}px"></canvas></div>`;
      document.body.append(host);
      canvas = document.getElementById('simCanvas');
      for (const mode of ['ortho', 'persp']) {
        const base = await fire('ozone', mode);
        expect(subatomicOn(), 'ozone keeps the layer off').to.equal(false);
        expect([fired.fired, fired.frame], 'fired at frame 10, placed from its Snapshot').to.deep.equal([10, 10]); // prettier-ignore
        const share = check(8, UV, base, `ozone ${mode}`);
        expect(share, `ozone ${mode}: dashed UV along each ray (median ${share})`).to.be.within(0.3, 0.9); // prettier-ignore
        const k3d = await fire('knallgas_3d', mode);
        const spark = check(32, UV, k3d, `knallgas_3d ${mode}`);
        expect(spark, `knallgas_3d ${mode}: dashed UV (median ${spark})`).to.be.within(0.25, 0.9);
      }
      const blue = check(6, BLUE, await fire('h2_f2', 'ortho'), 'h2_f2');
      expect(blue, `h2_f2: a solid blue line (median ${blue})`).to.be.above(0.6);
      // The layer on, so the Cloud_Chamber_View is in effect: no ray there; then the normal view.
      const base = await fire('ozone', 'ortho', () => wasmSetSubatomic(true));
      expect(subatomicOn(), 'the layer on').to.equal(true);
      SimState.view.cloudChamber = true;
      renderSimulation();
      const dark = [...Array(8).keys()].map((k) => lit(k, base, UV).share);
      expect(Math.max(...dark), `the chamber: ${dark}`).to.equal(0);
      SimState.view.cloudChamber = false;
      renderSimulation();
      expect(check(8, UV, base, 'ozone, layer on'), 'the normal view, layer on').to.be.above(0.3);
    });
});
