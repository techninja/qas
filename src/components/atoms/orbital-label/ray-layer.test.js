/**
 * Photon_Rays on a real canvas, end to end (subatomic-expansion task 3.29;
 * Req 35.2–35.5, 18.1, 18.2). The real Wasm kernel runs atom_builder (layer
 * on) in the Sim_Worker; one photon is fired along +x above the atoms and the
 * run steps one frame; its Track_Delivery fills the page's Track_Buffer and
 * `renderSimulation` draws the normal view, read back against the same frame
 * before the shot:
 * - a 661.657 keV γ: a straight double line in the γ palette's pale gold;
 * - a 2.1 eV (590 nm) photon: one line in its spectral orange;
 * - the squiggle on: a wave about the ray's row; the Cloud_Chamber_View: no ray.
 * **Validates: Requirements 35.2, 35.3, 35.5, 18.1, 18.2**
 */
import { expect } from '@open-wc/testing';
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { initWasm, stepPhysicsWasm, wasmLoadScene, wasmReady } from '#sim/wasmBridge.js';
import { onTrackDelivery } from '#sim/snapshotTick.js';
import { renderSimulation } from '#sim/renderer.js';
import { lastView } from '#sim/renderPick.js';
import { ingestTracks, trackPassStats } from '#sim/rendererTracks.js';
import { photonColour } from '#sim/particlePalette.js';
import { fitScene } from '#pages/sandbox/sandboxFieldFit.js';

const [W, H] = [800, 560];
const Y = 1050; // pm: above atom_builder's atoms (y 380–800)
let canvas, off;
const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
const rgba = () => canvas.getContext('2d').getImageData(0, 0, W, H).data;
function draw() {
  stepPhysicsWasm();
  renderSimulation();
}
/**
 * Fire one photon of `keV` from (150, Y) along +x, step one frame and draw;
 * returns the pixels that changed from the frame before, within 40 px of the
 * ray's row, right of its start and left of the key, as { x, y, rgb }.
 */
async function shoot(keV) {
  await wasmLoadScene('atom_builder');
  SimState.paused = true;
  draw();
  fitScene(canvas, true);
  draw();
  await sleep(450); // any ray of the load is gone (t_max 0.4 s)
  draw();
  const before = rgba();
  bridge.client.send('particle', { kind: 'photon', x: 150, y: Y, z: 0, dx: 1, dy: 0, dz: 0, ke: keV }); // prettier-ignore
  await bridge.client.step(1);
  await sleep(20);
  draw();
  const now = rgba();
  const [x0, row] = lastView().project(150, Y, 0).map(Math.round);
  const pts = [];
  for (let y = Math.max(0, row - 40); y < Math.min(H, row + 40); y++)
    for (let x = x0 + 4; x < W - 220; x++) {
      // (left of the ray key in the bottom-right corner, which shows with the first ray)
      const i = 4 * (y * W + x);
      const d = Math.abs(now[i] - before[i]) + Math.abs(now[i + 1] - before[i + 1]) + Math.abs(now[i + 2] - before[i + 2]) + Math.abs(now[i + 3] - before[i + 3]); // prettier-ignore
      // the line, not its dark casing: bright pixels only
      const top = Math.max(now[i], now[i + 1], now[i + 2]);
      if (d > 24 && now[i + 3] > 40 && top > 110) pts.push({ x, y, rgb: [now[i], now[i + 1], now[i + 2]] }); // prettier-ignore
    }
  return { pts, row };
}
/** The median of each channel over `pts`, over the brightest (the line lies dimmed on its casing). */
function median(pts) {
  const m = [0, 1, 2].map((k) => pts.map((p) => p.rgb[k]).sort((a, b) => a - b)[pts.length >> 1]);
  return m.map((c) => Math.round((255 * c) / Math.max(...m)));
}
/** The rows lit in a column `x` near its middle. */
const rowsAt = (pts, x) => [...new Set(pts.filter((p) => p.x === x).map((p) => p.y))].sort((a, b) => a - b); // prettier-ignore

before(async () => {
  await initWasm();
  expect(wasmReady()).to.equal(true);
  const host = document.createElement('div');
  host.innerHTML = `<div id="canvasContainer" style="position:fixed;left:0;top:0;width:${W}px;height:${H}px">
    <canvas id="simCanvas" width="${W}" height="${H}" style="display:block;width:${W}px;height:${H}px"></canvas></div>`;
  document.body.append(host);
  canvas = document.getElementById('simCanvas');
  off = onTrackDelivery((d) => ingestTracks(d));
  SimState.view = { mode: 'ortho', locality: 1 };
});
after(() => {
  off();
  SimState.paused = false;
  SimState.view = { mode: 'ortho', locality: 1 };
});

describe('Photon_Rays by energy (real kernel, real canvas)', () => {
  it('a 661.657 keV γ: a straight double line in the γ palette’s pale gold', async () => {
    const { pts, row } = await shoot(661.657);
    expect(trackPassStats().rays, 'its ray drawn').to.equal(1);
    expect(pts.length, 'lit pixels').to.be.above(200);
    const [r, g, b] = median(pts);
    const want = photonColour(661657).map((c, _, a) => Math.round((255 * c) / Math.max(...a)));
    expect(Math.abs(r - want[0]) + Math.abs(g - want[1]) + Math.abs(b - want[2]), `${[r, g, b]} vs ${want}`).to.be.below(40); // prettier-ignore
    const ys = rowsAt(pts, 400);
    expect(
      ys.every((y) => Math.abs(y - row) <= 3),
      `rows ${ys} about ${row}`,
    ).to.equal(true);
    expect(ys.length >= 2 && ys.at(-1) - ys[0] >= 2, `two lines: rows ${ys}`).to.equal(true);
  });

  it('a 2.1 eV photon: one line in its spectral orange', async () => {
    const { pts } = await shoot(0.0021);
    const [r, g, b] = median(pts);
    expect(r > 200 && g > 90 && g < 190 && b < 60, `590 nm orange ${[r, g, b]}`).to.equal(true);
    expect(rowsAt(pts, 400).length, 'one line').to.be.at.most(2);
  });

  it('the squiggle waves about the row; the Cloud_Chamber_View hides the ray', async () => {
    SimState.view.raySquiggle = true;
    const wave = await shoot(0.0021);
    const waveRows = wave.pts.filter((p) => Math.abs(p.y - wave.row) <= 8).map((p) => p.y);
    const spread = Math.max(...waveRows) - Math.min(...waveRows);
    expect(spread, 'a wave, 2 px each side').to.be.within(3, 8);
    SimState.view = { mode: 'ortho', locality: 1, cloudChamber: true };
    await shoot(661.657);
    expect([trackPassStats().rays, trackPassStats().legend], 'no ray in the chamber').to.deep.equal([0, false]); // prettier-ignore
    SimState.view = { mode: 'ortho', locality: 1 };
  });
});
