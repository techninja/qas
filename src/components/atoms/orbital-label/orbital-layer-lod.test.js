/**
 * Browser tests for the Canvas_LOD of the orbital clouds layer (canvas-first-ui task 31.3,
 * Req 41.4–41.7; design §34; `sandboxOrbitals.js`, `sandboxOrbitalsLod.js`), without WebGPU and
 * with the real splat Canvas fallback:
 * - above `CANVAS_SPLAT_MAX_ATOMS` atoms, while the budget holds, the clouds draw for the
 *   `max` atoms nearest the Selection then the Camera focus and the rest are left to the glow
 *   (`cloudAtom`, `splatCloudSet`), the Cloud_Mode controls stay active, and a Selection
 *   joins the cloud set at once;
 * - with a budget no frame rate meets, the Canvas_LOD draws while it is measured, then logs
 *   the fall with its reason and draws the plain glow (no clouds, no label, the controls
 *   explanatory), and that verdict stands when the atoms cross the limit again.
 */
import { expect } from '@open-wc/testing';
import SimState from '#store/SimState.js';
import { buildLobeInstances } from '#sim/splat/splatLobes.js';
import { buildInstances } from '#sim/splat/splatInstances.js';
import { CANVAS_SPLAT_MAX_ATOMS as MAX, cloudAtom } from '#sim/splat/splatChoice.js';
import { splatCloudSet, splatClouds } from '#sim/splat/splatChoice.js';
import { LOD_BUDGET } from '#sim/splat/splatLodBudget.js';
import { createOrbitalLayer } from '#pages/sandbox/sandboxOrbitals.js';
import { viewTransform } from '#sim/renderTransform.js';
import { ATOM_STRIDE, BOND_STRIDE } from '#sim/simProtocolLayout.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';

const BOX = [2000, 1200, 600];
/** A water molecule at the box centre (ids 1–3), bonded. */
function water() {
  const at = [
    ['O', 1000, 600, -0.8],
    ['H', 1096, 600, 0.4],
    ['H', 975, 693, 0.4],
  ];
  const a = new Float64Array(3 * ATOM_STRIDE);
  at.forEach(([s, x, y, q], k) =>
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
/** `n` stand-in atoms, all at one point, so the nearest are the lowest ids. @param {number} n */
const atoms = (n) => {
  SimState.atoms = /** @type {any} */ (Array.from({ length: n }, (_, i) => ({ id: i + 1 })));
};
/** A Canvas_LOD budget no frame rate meets: it latches on its first measured frame. */
const OVER = { ...LOD_BUDGET, fps: Infinity, heavyFps: Infinity, warmup: 0, window: 1 };
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));

describe('orbital clouds layer: the Canvas_LOD', () => {
  /** @type {HTMLDivElement} */ let host;
  /** @type {HTMLCanvasElement} */ let sim;
  const shown = () =>
    [...host.querySelectorAll('canvas.orbital-layer')].filter((c) => c.style.visibility !== 'hidden'); // prettier-ignore
  const label = () => host.querySelector('orbital-label');
  beforeEach(() => {
    host = document.createElement('div');
    host.style.cssText = 'position:relative;isolation:isolate;width:400px;height:300px';
    sim = Object.assign(document.createElement('canvas'), { width: 400, height: 300 });
    host.append(sim);
    document.body.append(host);
  });
  afterEach(() => {
    host.remove();
    Object.assign(SimState, { atoms: [], showGaussian: true, selectedAtomId: null });
  });
  const opts = () => ({ sim, render: () => {}, snapshot: water, view: () => view(sim), gpu: undefined }); // prettier-ignore
  /** Records the real Canvas fallback draws for the water in Combined_Mode, the default. */
  const drawnByCanvas = () =>
    buildLobeInstances(water(), view(sim)).count +
    buildInstances(water(), view(sim), { mode: 'density', compact: true, display: true }).count;

  it('over the threshold: clouds for the nearest atoms and the Selection while the budget holds', async () => {
    const layer = createOrbitalLayer(opts());
    await layer.ready();
    atoms(MAX + 3);
    expect(layer.frame()).to.equal('splat-canvas');
    const s = layer.state();
    expect([s.lod, s.clouds, s.atoms - s.clouds, s.lodOver]).to.deep.equal([true, MAX, 3, '']);
    expect([splatClouds(), splatCloudSet()?.size]).to.deep.equal([true, MAX]);
    expect([cloudAtom(1), cloudAtom(MAX), cloudAtom(MAX + 1)]).to.deep.equal([true, true, false]);
    expect(s.drawn, 'the water (ids 1–3, in the set) drawn as clouds').to.equal(drawnByCanvas());
    expect([layer.canDrawClouds(), shown().length, label() !== null]).to.deep.equal([
      true,
      1,
      true,
    ]);
    SimState.selectedAtomId = MAX + 3; // the Selection joins the cloud set at once
    layer.frame();
    expect([cloudAtom(MAX + 3), cloudAtom(MAX), splatCloudSet()?.size]).to.deep.equal([true, false, MAX]); // prettier-ignore
    atoms(MAX);
    layer.frame();
    expect([layer.state().lod, splatCloudSet()], 'within the limit: every atom').to.deep.equal([false, null]); // prettier-ignore
    expect(cloudAtom(MAX)).to.equal(true);
    layer.destroy();
  });

  it('over its budget: measured, logged with the reason, then the plain glow, and it stays', async () => {
    const logs = /** @type {string[]} */ ([]);
    const layer = createOrbitalLayer({ ...opts(), lodBudget: OVER, log: (m) => logs.push(m) });
    await layer.ready();
    atoms(MAX + 1);
    expect([layer.frame(), layer.state().lod], 'the Canvas_LOD while measured').to.deep.equal(['splat-canvas', true]); // prettier-ignore
    await nextFrame();
    expect(layer.frame(), 'its first frame interval is measured over the budget').to.equal('splat-canvas'); // prettier-ignore
    expect(logs).to.have.length(1);
    expect(logs[0]).to.match(/^\[qas\] orbital clouds: plain glow, the Canvas_LOD is over its frame budget \(.+ fps < Infinity fps over 1 frames\); 65 atoms > CANVAS_SPLAT_MAX_ATOMS \(64\) and WebGPU absent: navigator\.gpu missing$/); // prettier-ignore
    expect(layer.frame()).to.equal('canvas');
    const s = layer.state();
    expect([s.drawn, s.lod, splatClouds(), shown().length, label()]).to.deep.equal([0, false, false, 0, null]); // prettier-ignore
    expect([layer.canDrawClouds(), s.lodOver]).to.deep.equal([false, logs[0].match(/\((.+ frames)\)/)?.[1]]); // prettier-ignore
    atoms(3);
    expect(layer.frame(), 'within the limit').to.equal('splat-canvas');
    atoms(MAX + 1);
    for (let i = 0; i < 3; i++) expect(layer.frame(), 'the verdict stands').to.equal('canvas');
    expect(logs).to.have.length(1);
    layer.destroy();
  });
});
