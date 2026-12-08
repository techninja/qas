/**
 * Browser tests for the Renderer_Readout (canvas-first-ui task 31.1, Req 41.1, 41.6; design
 * §34): the shipped `#rendererReadout` block of src/index.html in a Developer_Drawer
 * - shows each injected orbital-layer state: WebGPU available, lost with its reason, and
 *   absent (`navigator.gpu` missing; not a secure context), the kind drawn, the counts, and
 *   `crossOriginIsolated`;
 * - reads and repaints once per render frame, and only while its section and the drawer are
 *   open;
 * - and, on a real orbital layer without WebGPU, reads the layer's `state()` and logs the
 *   note once, on the fall from the Canvas_LOD (task 31.3) to the plain glow, not on every
 *   frame.
 */
import { expect } from '@open-wc/testing';
import SimState from '#store/SimState.js';
import { CANVAS_SPLAT_MAX_ATOMS as MAX } from '#sim/splat/splatChoice.js';
import { LOD_BUDGET } from '#sim/splat/splatLodBudget.js';
import { NO_ADAPTER, SECURE_HINT } from '#sim/splat/splatStatus.js';
import { createOrbitalLayer } from '#pages/sandbox/sandboxOrbitals.js';
import { READOUT_ID, watchReadout } from '#pages/sandbox/sandboxRendererReadout.js';
import './developer-drawer.js';

const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));
const frames = async (/** @type {number} */ n) => {
  for (let i = 0; i < n; i++) await frame();
};
/** An orbital-layer `state()`: the splat Canvas fallback on a secure page with `navigator.gpu`. */
const at = (/** @type {object} */ o = {}) => ({
  kind: 'splat-canvas',
  gpu: null,
  fallback: { reason: NO_ADAPTER },
  lost: '',
  drawn: 40,
  atoms: 45,
  max: MAX,
  splats: true,
  api: true,
  secure: true,
  isolated: false,
  ...o,
});
const NOT_ISOLATED = 'crossOriginIsolated: no, postMessage snapshots';
const ADAPTER = { vendor: 'apple', architecture: 'metal-3', description: '', fallback: false };

/** @type {HTMLElement} */ let layer;
/** @type {any} */ let drawer;
/** @type {HTMLDetailsElement} */ let details;
/** @type {HTMLElement} */ let el;
/** The shown fields of the readout. */
const shown = () => {
  const f = (/** @type {string} */ k) =>
    /** @type {HTMLElement} */ (el.querySelector(`[data-rr="${k}"]`));
  return {
    tone: el.dataset.tone,
    verdict: f('verdict').textContent,
    hint: f('hint').hidden ? null : f('hint').textContent,
    status: f('gpu').dataset.status,
    gpu: f('gpu').textContent,
    kind: f('kind').textContent,
    atoms: f('atoms').textContent,
    isolated: f('isolated').textContent,
  };
};

before(async () => {
  const html = await (await fetch('/src/index.html')).text();
  const shipped = new DOMParser().parseFromString(html, 'text/html');
  const section = shipped.getElementById(READOUT_ID)?.closest('details');
  expect(section?.dataset.ddSection, 'the shipped Renderer section').to.equal('renderer');
  localStorage.removeItem('ui.drawer');
  layer = document.createElement('div');
  layer.style.cssText = 'position:fixed;inset:0 auto auto 0;width:800px;height:700px';
  layer.innerHTML = '<developer-drawer id="rrDrawer"></developer-drawer>';
  drawer = layer.firstElementChild;
  drawer.append(document.importNode(/** @type {Element} */ (section), true));
  document.body.append(layer);
  await frames(2);
  el = /** @type {HTMLElement} */ (document.getElementById(READOUT_ID));
  details = /** @type {HTMLDetailsElement} */ (el.closest('details'));
  expect(drawer.contains(el)).to.equal(true);
});
after(() => {
  layer.remove();
  localStorage.removeItem('ui.drawer');
});
afterEach(async () => {
  drawer.open = false;
  details.open = true;
  await frames(2);
});

describe('Renderer_Readout', () => {
  it('shows WebGPU available, lost with its reason, and absent, with the kind and the counts', async () => {
    const gpu = { gpu: { adapter: ADAPTER }, fallback: null, isolated: true };
    let state = at({ kind: 'webgpu', ...gpu, atoms: 192 });
    const stop = watchReadout(el, () => state);
    drawer.open = true;
    await frames(3);
    expect(shown()).to.deep.equal({
      tone: 'clouds',
      verdict: 'Clouds on WebGPU',
      hint: null,
      status: 'available',
      gpu: 'available: apple metal-3',
      kind: 'webgpu (clouds on WebGPU), 40 splats',
      atoms: '192, over the Canvas cloud limit of 64; WebGPU: no limit',
      isolated: 'crossOriginIsolated: yes, SharedArrayBuffer snapshots',
    });
    state = at({ kind: 'canvas', fallback: { reason: 'GPU hung' }, lost: 'GPU hung', atoms: 192 });
    await frames(2);
    expect(shown()).to.deep.include({
      tone: 'glow',
      verdict: 'Plain glow: 192 atoms > 64 and WebGPU lost',
      status: 'lost',
      gpu: 'lost: device lost: GPU hung',
      kind: 'canvas (plain glow, no clouds)',
      isolated: NOT_ISOLATED,
    });
    state = at({ fallback: { reason: 'navigator.gpu is absent' }, api: false });
    await frames(2);
    expect(shown()).to.deep.equal({
      tone: 'clouds',
      verdict: 'Clouds on the Canvas: WebGPU absent',
      hint: null,
      status: 'absent',
      gpu: 'absent: navigator.gpu missing',
      kind: 'splat-canvas (clouds on the Canvas), 40 splats',
      atoms: '45, within the Canvas cloud limit of 64; WebGPU: no limit',
      isolated: NOT_ISOLATED,
    });
    state = at({ kind: 'canvas', atoms: 192, api: false, secure: false });
    await frames(2);
    expect([shown().gpu, shown().hint]).to.deep.equal([
      'absent: not a secure context (http)',
      SECURE_HINT,
    ]);
    stop();
  });

  it('refreshes at most once per frame, and only while its section and the drawer are open', async () => {
    let reads = 0;
    const stop = watchReadout(el, () => (reads++, at()));
    await frames(5);
    expect(reads, 'the drawer is closed').to.equal(0);
    drawer.open = true;
    await frames(2);
    reads = 0;
    await frames(6);
    expect(reads, 'one read per frame').to.be.within(5, 7);
    details.open = false;
    await frames(2);
    let was = reads;
    await frames(5);
    expect(reads, 'the section is closed').to.equal(was);
    details.open = true;
    await frames(3);
    expect(reads, 'opened again').to.be.above(was);
    drawer.open = false;
    await frames(2);
    was = reads;
    await frames(5);
    expect(reads, 'the drawer closed around an open section').to.equal(was);
    drawer.open = true;
    await frames(2);
    stop();
    was = reads;
    await frames(4);
    expect(reads, 'disconnected').to.equal(was);
  });

  it('reads a real layer without WebGPU and logs the note once, on the fall from the Canvas_LOD to the glow', async () => {
    const sim = Object.assign(document.createElement('canvas'), { width: 200, height: 150 });
    layer.append(sim);
    const logs = /** @type {string[]} */ ([]);
    const orbitals = createOrbitalLayer({
      sim,
      gpu: undefined,
      render: () => {},
      snapshot: () => null,
      view: () => null,
      log: (m) => logs.push(m),
      // A Canvas_LOD budget that latches on its first measured frame (task 31.3).
      lodBudget: { ...LOD_BUDGET, fps: Infinity, heavyFps: Infinity, warmup: 0, window: 1 },
    });
    const atoms = (/** @type {number} */ n) => {
      SimState.atoms = /** @type {any} */ (Array.from({ length: n }, (_, i) => ({ id: i + 1 })));
    };
    try {
      atoms(MAX + 128);
      expect(orbitals.frame(), 'before the WebGPU check settles').to.equal('canvas');
      expect(logs, 'no note while WebGPU is still being checked').to.deep.equal([]);
      await orbitals.ready();
      expect(orbitals.frame(), 'the Canvas_LOD while it is measured').to.equal('splat-canvas');
      expect(orbitals.state()).to.deep.include({ lod: true, clouds: MAX, lodOver: '' });
      await frames(1);
      expect(orbitals.frame(), 'measured over its budget').to.equal('splat-canvas');
      for (let i = 0; i < 4; i++) expect(orbitals.frame()).to.equal('canvas');
      atoms(3);
      expect(orbitals.frame()).to.equal('splat-canvas');
      atoms(MAX + 1);
      for (let i = 0; i < 3; i++) expect(orbitals.frame(), 'the verdict stays').to.equal('canvas');
      expect(logs).to.have.length(1);
      expect(logs[0]).to.match(
        /^\[qas\] orbital clouds: plain glow, the Canvas_LOD is over its frame budget \(\d+\.\d fps < Infinity fps over 1 frames\); 192 atoms > CANVAS_SPLAT_MAX_ATOMS \(64\) and WebGPU absent: navigator\.gpu missing$/,
      );
      const stop = watchReadout(el, orbitals.state);
      drawer.open = true;
      await frames(3);
      expect(orbitals.state()).to.deep.include({
        kind: 'canvas',
        atoms: 65,
        max: 64,
        api: false,
        secure: true,
        isolated: globalThis.crossOriginIsolated === true,
      });
      expect(shown()).to.deep.include({
        verdict: 'Plain glow: 65 atoms > 64 and WebGPU absent; Canvas_LOD over budget',
        gpu: 'absent: navigator.gpu missing',
        atoms: '65, over the Canvas cloud limit of 64; WebGPU: no limit',
      });
      stop();
    } finally {
      orbitals.destroy();
      sim.remove();
      SimState.atoms = [];
    }
  });
});
