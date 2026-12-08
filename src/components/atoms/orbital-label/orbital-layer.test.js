/**
 * Browser tests for the sandbox's orbital clouds layer (canvas-first-ui task
 * 15.2, Req 21.2, 21.5, 21.6; design §11 "Renderer selection",
 * `sandboxOrbitals.js`):
 * - without WebGPU it draws the splat Canvas fallback up to the atom
 *   threshold, the Canvas_LOD above it (orbital-layer-lod.test.js), and the
 *   glow with the "Gaussian Splats" toggle off; the label only with clouds;
 * - a lost WebGPU device hands the very next frame to the Canvas path,
 *   without a reload, and is logged once. The headless test browser has no
 *   WebGPU that can present, so a stand-in renderer reports the loss through
 *   the `onLost` callback (or the `lost()` reason) that splatGpu.js drives
 *   from `device.lost`; the fallback it switches to is the real one;
 * - with clouds drawn (the real kernel, mol_h2o, `renderSimulation`), the
 *   cloud canvas sits behind #simCanvas and takes no pointer events, picking
 *   still hits the atom, the atoms draw no core over the cloud (their text
 *   only, task 21.5) and their bodies again without it, and the Selection
 *   ring is still drawn on #simCanvas on top.
 */
import { expect } from '@open-wc/testing';
import SimState from '#store/SimState.js';
import { createSplatRenderer } from '#sim/splat/splatRenderer.js';
import { buildLobeInstances } from '#sim/splat/splatLobes.js';
import { buildInstances } from '#sim/splat/splatInstances.js';
import { CANVAS_SPLAT_MAX_ATOMS, splatClouds } from '#sim/splat/splatChoice.js';
import { lastAtomPass } from '#sim/rendererAtomPass.js';
import { lastCloudOverlay } from '#sim/rendererCloudLabels.js';
import { createOrbitalLayer } from '#pages/sandbox/sandboxOrbitals.js';
import { viewTransform } from '#sim/renderTransform.js';
import { ATOM_STRIDE, BOND_STRIDE } from '#sim/simProtocolLayout.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { initWasm, stepPhysicsWasm, wasmLoadScene, wasmSetPaused } from '#sim/wasmBridge.js';
import { lastView, pickAtom } from '#sim/renderPick.js';
import { lastDrawnSelection } from '#sim/rendererSelection.js';
import { parallax } from '#sim/rendererAtoms.js';

const [W, H] = [400, 300];
const BOX = [2000, 1200, 600];

/** A water molecule at the box centre, with sqe-dsf-like partial charges. */
function water() {
  const atoms = [
    ['O', 1000, 600, -0.8],
    ['H', 1096, 600, 0.4],
    ['H', 975, 693, 0.4],
  ];
  const a = new Float64Array(3 * ATOM_STRIDE);
  atoms.forEach(([s, x, y, q], k) =>
    a.set([k + 1, EL_SYMBOLS.indexOf(String(s)), 1, +q, +x, +y, 0, 0, 0, 0, NaN], k * ATOM_STRIDE),
  );
  const b = new Float64Array(2 * BOND_STRIDE);
  b.set([1, 2, 459, 96, 2.2, 1, 3, 459, 96, 2.2]);
  return { nAtoms: 3, atoms: a, nBonds: 2, bonds: b, box: BOX };
}
const view = (/** @type {HTMLCanvasElement} */ c) => ({
  xf: viewTransform(c, { ppm: 1, box: BOX, focus: [1000, 600, 0] }),
  radius: Infinity,
});
/** Pixels with visible alpha on a 2D canvas. @param {HTMLCanvasElement} c */
function painted(c) {
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 8) n++;
  return n;
}
/** `n` stand-in atoms: the layer reads only the count of SimState.atoms. @param {number} n */
const atoms = (n) => {
  SimState.atoms = /** @type {any} */ (Array.from({ length: n }, (_, i) => ({ id: i + 1 })));
};

/** A stand-in WebGPU renderer; the fallback built after its loss is the real one. */
function standIn() {
  const s = { onLost: (/** @type {string} */ _r) => {}, why: '', destroyed: 0 };
  /** @type {any} */
  const create = async (/** @type {HTMLCanvasElement} */ canvas, /** @type {any} */ opts) => {
    if ('gpu' in opts) return createSplatRenderer(canvas, opts);
    s.onLost = opts.onLost;
    return {
      supported: true,
      kind: 'webgpu',
      reason: '',
      adapter: { vendor: 'stand-in' },
      lost: () => s.why,
      draw: () => (s.why ? 0 : 6),
      resize() {},
      destroy: () => void s.destroyed++,
    };
  };
  return { s, create };
}

describe('orbital clouds layer: renderer selection and fallback', () => {
  /** @type {HTMLDivElement} */ let host;
  /** @type {HTMLCanvasElement} */ let sim;
  const layers = () => [...host.querySelectorAll('canvas.orbital-layer')];
  const shown = () => layers().filter((c) => c.style.visibility !== 'hidden');
  const label = () => host.querySelector('orbital-label');
  beforeEach(() => {
    host = document.createElement('div');
    host.style.cssText = `position:relative;isolation:isolate;width:${W}px;height:${H}px`;
    sim = Object.assign(document.createElement('canvas'), { width: W, height: H });
    host.append(sim);
    document.body.append(host);
  });
  afterEach(() => {
    host.remove();
    SimState.atoms = [];
    SimState.showGaussian = true;
  });
  const opts = () => ({
    sim,
    render: () => {},
    snapshot: water,
    view: () => view(sim),
  });
  /**
   * Records the real splat Canvas fallback draws for the water in Combined_Mode, the default
   * (task 23.5): the Orbitals_Mode lobes (task 21.5) and the Density_Mode backdrop.
   */
  const drawnByCanvas = () =>
    buildLobeInstances(water(), view(sim)).count +
    buildInstances(water(), view(sim), { mode: 'density', compact: true, display: true }).count;

  it('without WebGPU: splat canvas up to the threshold, glow above it or toggled off; label only with clouds', async () => {
    const layer = createOrbitalLayer({ ...opts(), gpu: undefined });
    atoms(3);
    expect(layer.frame(), 'the canvas glow until a splat renderer is built').to.equal('canvas');
    await layer.ready();
    expect(layer.frame()).to.equal('splat-canvas');
    expect(layer.state().fallback?.reason).to.match(/navigator\.gpu/);
    const n = drawnByCanvas();
    expect([layer.state().drawn, splatClouds(), shown().length]).to.deep.equal([n, true, 1]);
    expect(label(), 'illustrative label while clouds draw').to.not.equal(null);
    expect(painted(shown()[0])).to.be.greaterThan(500);

    atoms(CANVAS_SPLAT_MAX_ATOMS + 1); // the Canvas_LOD while its budget holds (orbital-layer-lod)
    expect(layer.frame()).to.equal('splat-canvas');
    expect([layer.state().drawn, splatClouds(), shown().length]).to.deep.equal([n, true, 1]);
    expect(label()).to.not.equal(null);
    atoms(CANVAS_SPLAT_MAX_ATOMS);
    expect(layer.frame()).to.equal('splat-canvas');
    expect(label()).to.not.equal(null);

    SimState.showGaussian = false;
    expect(layer.frame()).to.equal('canvas');
    expect([splatClouds(), shown().length, label()]).to.deep.equal([false, 0, null]);
    layer.destroy();
    expect(layers()).to.have.length(0);
  });

  it('a lost WebGPU device: the next frame is drawn on the Canvas path, logged once', async () => {
    const { s, create } = standIn();
    const logs = /** @type {string[]} */ ([]);
    const layer = createOrbitalLayer({ ...opts(), create, log: (m) => logs.push(m) });
    await layer.ready();
    atoms(3);
    expect(layer.frame()).to.equal('webgpu');
    expect([layer.state().drawn, splatClouds(), shown().length]).to.deep.equal([6, true, 1]);
    expect(label()).to.not.equal(null);
    const gpuCanvas = shown()[0];

    s.why = 'simulated device loss'; // device.lost resolved: splatGpu.js stops and calls onLost
    s.onLost(s.why);
    expect([s.destroyed, gpuCanvas.isConnected]).to.deep.equal([1, false]);
    expect(layer.frame(), 'the very next frame').to.equal('canvas');
    expect([splatClouds(), label()]).to.deep.equal([false, null]);
    await layer.ready();
    expect(layer.frame(), 'then the splat Canvas fallback').to.equal('splat-canvas');
    expect(layer.state().drawn).to.equal(drawnByCanvas());
    expect(painted(shown()[0])).to.be.greaterThan(500);
    expect(label()).to.not.equal(null);

    s.onLost('a second event');
    layer.frame();
    expect(logs).to.have.length(1);
    expect(logs[0]).to.match(/simulated device loss.*Canvas renderer/);
    expect(layer.state().lost).to.equal('simulated device loss');
    layer.destroy();
  });

  it('a device that reports lost() without the callback also falls back at the next frame', async () => {
    const { s, create } = standIn();
    const logs = /** @type {string[]} */ ([]);
    const layer = createOrbitalLayer({ ...opts(), create, log: (m) => logs.push(m) });
    await layer.ready();
    atoms(3);
    expect(layer.frame()).to.equal('webgpu');
    s.why = 'no drawing context';
    expect(layer.frame()).to.equal('canvas');
    await layer.ready();
    expect(layer.frame()).to.equal('splat-canvas');
    expect(logs).to.deep.equal([
      '[qas] orbital clouds: no drawing context; switched to the Canvas renderer',
    ]);
    layer.destroy();
  });
});

describe('orbital clouds layer: the 2D overlay pass stays on top', () => {
  const [PW, PH] = [800, 560];
  /** @type {HTMLElement} */ let box;
  before(async () => {
    await initWasm();
  });
  afterEach(() => {
    box?.remove();
    Object.assign(SimState, { showGaussian: true, showMolLabels: true, selectedAtomId: null });
    SimState.selectedMoleculeIds = new Set();
  });

  it('cloud canvas behind #simCanvas, pickable atoms, see-through core, Selection ring on top', async () => {
    box = document.createElement('main');
    box.style.cssText = `position:fixed;left:0;top:0;width:${PW}px;height:${PH}px;isolation:isolate`;
    box.innerHTML = `<div id="canvasContainer" style="position:absolute;inset:0;overflow:hidden">
      <canvas id="simCanvas" width="${PW}" height="${PH}" style="display:block;width:100%;height:100%"></canvas></div>`;
    document.body.append(box);
    const sim = /** @type {HTMLCanvasElement} */ (document.getElementById('simCanvas'));
    const layer = createOrbitalLayer({ sim, gpu: undefined });
    await layer.ready();
    expect(await wasmLoadScene('mol_h2o')).to.not.equal(null);
    wasmSetPaused(true);
    stepPhysicsWasm();
    SimState.showMolLabels = false; // keep the molecule name off the probed core
    const o = /** @type {any} */ (SimState.atoms.find((a) => a.symbol === 'O')).id;
    const hs = SimState.atoms.filter((a) => a.symbol === 'H').map((a) => a.id);

    expect(layer.frame()).to.equal('splat-canvas');
    expect(layer.state().drawn).to.be.greaterThan(0);
    const cloud = /** @type {HTMLElement} */ (sim.previousElementSibling);
    expect(cloud.classList.contains('orbital-layer')).to.equal(true);
    const cs = getComputedStyle(cloud);
    expect([cs.zIndex, cs.pointerEvents, cs.visibility]).to.deep.equal(['-1', 'none', 'visible']);
    expect(painted(/** @type {HTMLCanvasElement} */ (cloud))).to.be.greaterThan(1000);
    const v = lastView().byId.get(o);
    const r = sim.getBoundingClientRect();
    expect(
      document.elementFromPoint(r.left + v._sx, r.top + v._sy),
      'a press reaches #simCanvas',
    ).to.equal(sim);
    expect(pickAtom(v._sx, v._sy)?.id).to.equal(o);

    /**
     * Alpha of #simCanvas inside the O core, 7 px from its centre (outside its Nucleus_Marker)
     * in the direction farthest from the bonds and, over the clouds, from the O's label.
     */
    const coreAlpha = () => {
      const by = lastView().byId;
      const a = by.get(o);
      const [px, py] = splatClouds() ? [0, 0] : parallax(a.z ?? 0);
      const avoid = hs.map((h) => Math.atan2(by.get(h)._sy - a._sy, by.get(h)._sx - a._sx));
      const label = lastCloudOverlay().boxes.find((b) => b.id === o && b.kind === 'atom');
      if (splatClouds() && label) avoid.push(Math.atan2(label.y - a._sy, label.x - a._sx));
      let [best, clear] = [0, -1];
      for (let i = 0; i < 64; i++) {
        const t = (i / 64) * 2 * Math.PI;
        const c = Math.min(...avoid.map((u) => Math.abs(Math.atan2(Math.sin(t - u), Math.cos(t - u))))); // prettier-ignore
        if (c > clear) [best, clear] = [t, c];
      }
      const [x, y] = [a._sx + px + 7 * Math.cos(best), a._sy + py + 7 * Math.sin(best)];
      const g = /** @type {CanvasRenderingContext2D} */ (sim.getContext('2d'));
      return g.getImageData(Math.round(x), Math.round(y), 1, 1).data[3];
    };
    const withClouds = coreAlpha();
    const drawnWith = { ...lastAtomPass() };
    SimState.showGaussian = false;
    expect(layer.frame()).to.equal('canvas');
    const without = coreAlpha();
    expect(without, 'opaque core without clouds').to.be.greaterThan(150);
    expect(withClouds, 'no core over the cloud (task 21.5)').to.be.below(0.15 * without);
    expect(
      [drawnWith.clouds, drawnWith.body, drawnWith.symbol],
      'text only over the clouds',
    ).to.deep.equal([true, 0, 3]);
    expect(
      [lastAtomPass().clouds, lastAtomPass().body],
      'the bodies are back without them',
    ).to.deep.equal([false, 3]);

    SimState.showGaussian = true;
    SimState.selectedMoleculeIds = new Set([o, ...hs]);
    SimState.selectedAtomId = o;
    expect(layer.frame()).to.equal('splat-canvas');
    const [ring] = lastDrawnSelection().rings;
    expect([ring?.id, ring?.kind]).to.deep.equal([o, 'marked']);
    const g = /** @type {CanvasRenderingContext2D} */ (sim.getContext('2d'));
    let cyan = 0;
    for (let k = 0; k < 24; k++) {
      const t = (k / 24) * 2 * Math.PI;
      const x = Math.round(ring.x + ring.r * Math.cos(t));
      const y = Math.round(ring.y + ring.r * Math.sin(t));
      const [R, G, B, A] = g.getImageData(x, y, 1, 1).data;
      if (A > 150 && B > 150 && G > 120 && R < 120) cyan++;
    }
    expect(cyan, 'the ring is drawn on #simCanvas, over the cloud canvas').to.be.at.least(16);
    wasmSetPaused(false);
    layer.destroy();
  });
});
