/**
 * The Track_Renderer on a real canvas, end to end (subatomic-expansion task
 * 3.28; Req 34.3–34.9, 18.3). The real Wasm kernel runs atom_builder (layer
 * on) in the Sim_Worker; one particle of a kind is fired along +x above the
 * atoms and the run steps one frame; its Track_Delivery fills the page's
 * Track_Buffer and `renderSimulation` draws the Cloud_Chamber_View (only the
 * tracks and the box outline on near-black), read back pixel by pixel:
 * - α: thick (the most lit pixels per px of track), short and straight, and
 *   brightening toward its end (the Bragg peak), yellow-green at the start;
 * - proton: medium; e⁻ (β): thin, long and wiggly, teal at 100 keV;
 * - e⁺: thin, ending in the annihilation flash; photons and neutrons: none;
 * - the view on hides the atoms, off draws them under the tracks;
 * - paused, the tracks hold; running, they are gone 2 s after.
 * **Validates: Requirements 34.3, 34.4, 34.5, 34.6, 34.7, 34.8, 34.9, 18.3**
 */
import { expect } from '@open-wc/testing';
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { initWasm, stepPhysicsWasm, wasmLoadScene, wasmReady } from '#sim/wasmBridge.js';
import { onTrackDelivery } from '#sim/snapshotTick.js';
import { renderSimulation } from '#sim/renderer.js';
import { lastView } from '#sim/renderPick.js';
import { CHAMBER_BG, ingestTracks, pageTracks, trackPassStats } from '#sim/rendererTracks.js';
import { SEG, SEG_STRIDE, ringSpan } from '#sim/trackBuffer.js';
import { fitScene } from '#pages/sandbox/sandboxFieldFit.js';

const [W, H] = [800, 560];
const Y = 1050; // pm: above atom_builder's atoms (y 380–800)
let canvas, off;
/** @type {ReturnType<typeof pixels>} the chamber before the shot */
let base;
const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
/** Draw one frame of the newest Snapshot, as the page's loop does. */
function draw() {
  stepPhysicsWasm();
  renderSimulation();
}
/** Fire one particle of `kind` with `ke` keV from (150, Y) along +x and step one frame. */
async function shoot(kind, ke) {
  await wasmLoadScene('atom_builder');
  SimState.paused = true;
  draw();
  fitScene(canvas, true); // the whole box on the canvas, as a Lab_Gallery load frames it
  draw();
  base = pixels(); // the chamber with no track yet: the box outline and the legend, left out
  bridge.client.send('particle', { kind, x: 150, y: Y, z: 0, dx: 1, dy: 0, dz: 0, ke });
  await bridge.client.step(1); // its Track_Delivery is posted before the reply
  await sleep(20);
  draw();
  return pageTracks();
}
/** Luma of every canvas pixel, and its RGB. */
function pixels() {
  const { data } = canvas.getContext('2d').getImageData(0, 0, W, H);
  const luma = (/** @type {number} */ x, /** @type {number} */ y) => {
    const i = 4 * (y * W + x);
    return 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  };
  const rgb = (x, y) => Array.from(data.subarray(4 * (y * W + x), 4 * (y * W + x) + 3));
  return { luma, rgb };
}
/** The pixels lit (luma > 24) within 90 px of the shot's row that the empty chamber leaves dark. */
function lit() {
  const { luma } = pixels();
  const row = Math.round(lastView().project(150, Y, 0)[1]);
  const pts = [];
  for (let y = Math.max(0, row - 90); y < Math.min(H, row + 90); y++)
    for (let x = 0; x < W; x++)
      if (luma(x, y) > 24 && base.luma(x, y) <= 24) pts.push({ x, y, l: luma(x, y) });
  return pts;
}
/**
 * The drawn track: its x extent, its y spread, its core width (the median over
 * its columns of the rows at least half the column's peak luma, so the glow is
 * left out), and the peak luma and colour near its start and its end.
 */
function measure() {
  const pts = lit();
  const { luma, rgb } = pixels();
  const xs = pts.map((p) => p.x);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const my = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  const sd = Math.sqrt(pts.reduce((s, p) => s + (p.y - my) ** 2, 0) / pts.length);
  const peakAt = (/** @type {number} */ x) =>
    pts.filter((p) => p.x === x).reduce((a, p) => (p.l > a.l ? p : a), { x, y: -1, l: 0 });
  const widths = [];
  for (let x = x0 + 4; x <= x1 - 4; x++) {
    const p = peakAt(x);
    if (p.l < 40) continue;
    let w = 0;
    for (let y = p.y - 8; y <= p.y + 8; y++) if (y >= 0 && y < H && luma(x, y) >= p.l / 2) w++;
    widths.push(w);
  }
  widths.sort((a, b) => a - b);
  const near = (x) => [-2, -1, 0, 1, 2].map((d) => peakAt(x + d)).reduce((a, p) => (p.l > a.l ? p : a)); // prettier-ignore
  const [s, e] = [near(x0 + 6), near(x1 - 12)];
  return { x0, x1, sd, width: widths[widths.length >> 1] ?? 0, start: { l: s.l, rgb: rgb(s.x, s.y) }, end: { l: e.l, rgb: rgb(e.x, e.y) } }; // prettier-ignore
}
/** The straightness of the buffer's track: end-to-end distance over path length, box pm. */
function straightness(b) {
  const d = /** @type {Float32Array} */ (b.data);
  const { first, n } = ringSpan(b);
  let path = 0;
  const at = (i, k) => d[((first + i) % b.cap) * SEG_STRIDE + k];
  for (let i = 0; i < n; i++) path += Math.hypot(at(i, SEG.X1) - at(i, SEG.X0), at(i, SEG.Y1) - at(i, SEG.Y0)); // prettier-ignore
  return Math.hypot(at(n - 1, SEG.X1) - at(0, SEG.X0), at(n - 1, SEG.Y1) - at(0, SEG.Y0)) / path;
}

before(async () => {
  await initWasm();
  expect(wasmReady()).to.equal(true);
  const host = document.createElement('div');
  host.innerHTML = `<div id="canvasContainer" style="position:fixed;left:0;top:0;width:${W}px;height:${H}px">
    <canvas id="simCanvas" width="${W}" height="${H}" style="display:block;width:${W}px;height:${H}px"></canvas></div>`;
  document.body.append(host);
  canvas = document.getElementById('simCanvas');
  off = onTrackDelivery((d) => ingestTracks(d));
  SimState.view = { mode: 'ortho', locality: 1, cloudChamber: true };
});
after(() => {
  off();
  SimState.paused = false;
  SimState.view = { mode: 'ortho', locality: 1 };
});

describe('Track_Renderer per particle kind (real kernel, real canvas)', () => {
  let alpha, proton, electron;
  it('α: thick, short, straight, brightening to its Bragg peak; yellow-green at the start', async () => {
    const b = await shoot('alpha', 5485.56);
    expect(b.count, 'segments of the α').to.be.within(4, 40);
    alpha = { ...measure(), straight: straightness(b) };
    expect(alpha.straight, 'straight').to.be.above(0.99);
    expect(alpha.end.l, `brighter near its end: ${alpha.start.l} → ${alpha.end.l}`).to.be.above(alpha.start.l); // prettier-ignore
    const [r, g, bl] = alpha.start.rgb;
    expect(g > bl && r > bl, `yellow-green ${alpha.start.rgb}`).to.equal(true);
  });

  it('proton: medium; e⁻ (β): thin, long and wiggly, teal at 100 keV', async () => {
    await shoot('proton', 2000);
    proton = measure();
    const b = await shoot('electron', 100);
    electron = { ...measure(), straight: straightness(b) };
    expect(electron.x1 - electron.x0, 'long').to.be.above(alpha.x1 - alpha.x0);
    expect(electron.straight, 'wiggly').to.be.below(0.97);
    expect(electron.sd, 'its y spread').to.be.above(2 * alpha.sd);
    const widths = [alpha.width, proton.width, electron.width];
    expect(alpha.width >= 3 && electron.width <= 2, `core widths α, p, e: ${widths}`).to.equal(true); // prettier-ignore
    expect(alpha.width >= proton.width && proton.width >= electron.width, `${widths}`).to.equal(true); // prettier-ignore
    const [r, g, bl] = electron.start.rgb;
    expect(g > r && bl > r, `teal ${electron.start.rgb}`).to.equal(true);
  });

  it('e⁺: a thin track ending in the annihilation flash; photons and neutrons leave none', async () => {
    const b = await shoot('positron', 20);
    expect([b.count > 0, b.nFlash]).to.deep.equal([true, 1]);
    expect(trackPassStats().flashes, 'the flash is drawn').to.equal(1);
    // A glowing disc, not just a 1 px line, lights the pixels within 8 px of the stop point.
    const [fx, fy] = lastView().project(b.flashes[0], b.flashes[1], 0);
    const disc = lit().filter((p) => Math.hypot(p.x - fx, p.y - fy) <= 8);
    expect(disc.length, `${disc.length} lit pixels about (${fx}, ${fy})`).to.be.above(80);
    const { rgb } = pixels();
    const [r, , bl] = rgb(Math.round(fx), Math.round(fy));
    expect(r >= bl, `warm white at its centre ${rgb(Math.round(fx), Math.round(fy))}`).to.equal(true); // prettier-ignore
    for (const [kind, ke] of [
      ['photon', 661.657],
      ['neutron', 1000],
    ]) {
      const n = await shoot(kind, ke);
      expect([n.count, n.ingested], kind).to.deep.equal([0, 0]);
    }
  });

  it('the view on hides the atoms on a near-black chamber; off draws them under the tracks', async () => {
    await shoot('alpha', 5485.56);
    const atom = lastView().atoms[0];
    const px = () => Array.from(canvas.getContext('2d').getImageData(Math.round(atom._sx), Math.round(atom._sy), 1, 1).data); // prettier-ignore
    const bg = [3, 5, 9, 255];
    expect(px(), `no atom at ${atom._sx}, ${atom._sy}`).to.deep.equal(bg);
    expect(CHAMBER_BG).to.equal('#030509');
    SimState.view.cloudChamber = false;
    draw();
    expect(px(), 'the atom drawn').to.not.deep.equal(bg);
    expect(trackPassStats().segments, 'the tracks over the atoms').to.be.above(0);
    SimState.view.cloudChamber = true;
  });

  it('paused, the tracks hold; running, they are gone 2 s later', async function () {
    this.timeout(12000);
    await shoot('electron', 100);
    await sleep(2300);
    draw();
    expect(trackPassStats().segments, 'held while paused').to.be.above(5);
    // The fade clock runs; the worker stays paused (no mirror call unpauses it), so no new track.
    SimState.paused = false;
    renderSimulation();
    const at = trackPassStats().at;
    await sleep(1200);
    renderSimulation();
    expect(trackPassStats().at, 'still fading at 1.2 s').to.be.above(at);
    const later = trackPassStats().at;
    await sleep(1000);
    renderSimulation();
    expect(trackPassStats().at, 'no pass drawn after t_max').to.equal(later);
    SimState.paused = true;
  });
});
