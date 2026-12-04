/**
 * Browser tests for the Splat_Renderer's feature detection and Canvas
 * fallback (canvas-first-ui tasks 15.1, 21.2 and 23.5, Req 21.2, 21.5,
 * 30.11, 31.20): without `navigator.gpu` it reports `supported: false` with
 * the reason, draws every record of the three Cloud_Modes with the Canvas 2D
 * fallback (Combined_Mode: the lobes over a faint density backdrop), and
 * shows the illustrative label until destroyed; where WebGPU is present but
 * unusable it still never throws.
 */
import { expect } from '@open-wc/testing';
import { createSplatRenderer } from '#sim/splat/splatRenderer.js';
import { buildInstances } from '#sim/splat/splatInstances.js';
import { buildLobeInstances } from '#sim/splat/splatLobes.js';
import { BACKDROP } from '#sim/splat/splatBackdrop.js';
import { viewTransform } from '#sim/renderTransform.js';
import { ATOM_STRIDE, BOND_STRIDE } from '#sim/simProtocolLayout.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';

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
/** Pixels with visible alpha, and the alpha at (x, y). @param {HTMLCanvasElement} c */
function painted(c, x = W / 2, y = H / 2) {
  const d = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')).getImageData(
    0,
    0,
    W,
    H,
  ).data;
  let n = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 8) n++;
  return { n, at: d[4 * (y * W + x) + 3] };
}

describe('Splat_Renderer feature detection and Canvas fallback', () => {
  /** @type {HTMLDivElement} */
  let host;
  /** @type {HTMLCanvasElement} */
  let c;
  beforeEach(() => {
    host = document.createElement('div');
    host.style.position = 'relative';
    c = Object.assign(document.createElement('canvas'), { width: W, height: H });
    host.append(c);
    document.body.append(host);
  });
  afterEach(() => host.remove());

  it('without navigator.gpu: supported false, Canvas fallback draws, label shown until destroy', async () => {
    const r = await createSplatRenderer(c, { gpu: undefined });
    expect(r.supported).to.equal(false);
    expect(r.kind).to.equal('canvas');
    expect(r.reason).to.match(/navigator\.gpu/);
    expect(host.querySelectorAll('orbital-label').length).to.equal(1);
    // Orbitals_Mode draws one record per lobe and phase (task 21.5), Density_Mode one per
    // Gaussian, and Combined_Mode both (task 23.5).
    const lobes = buildLobeInstances(water(), view(c)).count;
    const dens = buildInstances(water(), view(c), { mode: 'density', compact: true }).count;
    const want = { orbitals: lobes, density: dens, combined: lobes + dens };
    /** @type {Record<string, Uint8ClampedArray>} */
    const alpha = {};
    for (const mode of /** @type {const} */ (['density', 'orbitals', 'combined'])) {
      expect(r.draw(water(), view(c), mode), `${mode}: one per record`).to.equal(want[mode]);
      const p = painted(c);
      expect(p.n, mode).to.be.greaterThan(500);
      expect(p.at, `${mode}: the O cloud covers its nucleus`).to.be.greaterThan(40);
      const d = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')).getImageData(0, 0, W, H).data; // prettier-ignore
      alpha[mode] = d.filter((_, i) => i % 4 === 3);
    }
    // The backdrop shows where no lobe draws, faint: at most its opacity.
    let [extra, top] = [0, 0];
    alpha.combined.forEach((a, i) => {
      if (alpha.orbitals[i] > 2 || a <= 8) return;
      extra++;
      top = Math.max(top, a);
    });
    expect(extra, 'backdrop pixels outside the lobes').to.be.greaterThan(200);
    expect(top / 255, 'the backdrop stays faint').to.be.at.most(BACKDROP.alpha + 0.02);
    r.destroy();
    expect(host.querySelector('orbital-label')).to.equal(null);
  });

  it('detects a missing navigator.gpu by itself', async () => {
    Object.defineProperty(navigator, 'gpu', { value: undefined, configurable: true });
    try {
      const r = await createSplatRenderer(c, { label: false });
      expect(r.supported).to.equal(false);
      expect(r.reason).to.match(/absent/);
      expect(host.querySelector('orbital-label')).to.equal(null);
      r.destroy();
    } finally {
      delete (/** @type {any} */ (navigator).gpu);
    }
  });

  it('never throws where WebGPU is present but unusable, and draws either way', async () => {
    c.getContext('2d'); // a canvas already holding a 2D context cannot take WebGPU
    const r = await createSplatRenderer(c);
    expect(r.supported).to.equal(false);
    expect(r.reason).to.be.a('string').and.not.equal('');
    expect(r.draw(water(), view(c))).to.be.greaterThan(0);
    expect(painted(c).n).to.be.greaterThan(100);
    r.destroy();
  });
});
