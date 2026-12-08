/**
 * Browser tests for the Cloud_Mode controls' gate (canvas-first-ui task 31.2, Req 41.2, 41.3;
 * design §34):
 * - with `cloudsWhy` set (the plain glow over the Canvas cloud limit), the Toolbar's Cloud_Mode
 *   button is `aria-disabled` and its accessible name and title carry the reason; a tap runs
 *   nothing and shows that name as its tooltip, as do a long press and the keyboard;
 * - with `cloudsWhy` empty it is active and cycles the Cloud_Mode as before;
 * - `syncCloudGate` writes the gate into the toolbar and the shipped Gaussian Splats note
 *   (src/index.html), which the toggle names as its description while staying operable;
 * - the faces follow the state: WebGPU becoming available, and on a real orbital layer a lost
 *   WebGPU device over the limit (a stand-in WebGPU renderer reports the loss; the Canvas
 *   fallback it switches to is the real one): active while the Canvas_LOD draws (task 31.3),
 *   disabled with the budget in the reason once it does not hold.
 */
import { expect } from '@open-wc/testing';
import { sendKeys, sendMouse } from '@web/test-runner-commands';
import SimState from '#store/SimState.js';
import { CANVAS_SPLAT_MAX_ATOMS as MAX } from '#sim/splat/splatChoice.js';
import { LOD_BUDGET } from '#sim/splat/splatLodBudget.js';
import { createSplatRenderer } from '#sim/splat/splatRenderer.js';
import { CLOUD_LABELS } from '#utils/toolbarClouds.js';
import { createOrbitalLayer } from '#pages/sandbox/sandboxOrbitals.js';
import { cycleCloudMode, setCloudMode } from '#pages/sandbox/sandboxCloudMode.js';
import { NOTE_ID, syncCloudGate } from '#pages/sandbox/sandboxCloudGate.js';
import { TIP_MS } from './appToolbarTip.js';
import { item, mount, record, settle, setup, unmount, wait } from './appToolbarTestKit.js';

const TABLET =
  'Clouds need WebGPU here: 192 atoms > 64; WebGPU absent: not a secure context (http)';
const LOST = 'Clouds need WebGPU here: 192 atoms > 64; WebGPU lost: device lost: simulated loss';
/** An orbital-layer `state()` over the limit: the maintainer's tablet over plain http. */
const lanHttp = {
  kind: 'canvas',
  gpu: null,
  fallback: { reason: 'navigator.gpu is absent' },
  lost: '',
  drawn: 0,
  atoms: 192,
  max: MAX,
  splats: true,
  api: false,
  secure: false,
  isolated: false,
};
const webgpu = { ...lanHttp, kind: 'webgpu', gpu: { adapter: { vendor: 'apple' } }, api: true };

/** Tap (or hold, `ms` ≥ TIP_MS) the centre of `el` with the mouse. */
async function press(/** @type {Element} */ el, ms = 30) {
  const r = el.getBoundingClientRect();
  await sendMouse({ type: 'move', position: [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)] }); // prettier-ignore
  await sendMouse({ type: 'down' });
  await wait(ms);
  await sendMouse({ type: 'up' });
  await settle();
}
/** The Cloud_Mode button, opening the "more" menu first while it sits there. */
async function clouds(/** @type {any} */ el, /** @type {HTMLElement} */ root) {
  if (el.overflow.split(' ').includes('clouds') && el.popover !== 'more') {
    /** @type {HTMLElement} */ (root.querySelector('[data-tb-more-btn]')).click();
    await settle();
  }
  return item(root, 'clouds');
}
const face = (/** @type {HTMLElement} */ b) =>
  ['aria-disabled', 'aria-label', 'title'].map((a) => b.getAttribute(a));

describe('the Cloud_Mode button while no clouds can draw', () => {
  before(setup);
  afterEach(async () => {
    await unmount();
    setCloudMode('combined');
  });

  it('is disabled with the reason as its name; a tap, a long press, or Enter shows it and runs nothing', async function () {
    this.timeout(6000); // the tap's tooltip is checked past the long-press hold
    const { el, root } = await mount();
    const tip = el.querySelector('[data-tb-tip]');
    const actions = record(el, 'toolbar-action');
    el.cloudsWhy = TABLET;
    await settle();
    const btn = await clouds(el, root);
    const name = `Cloud mode: Combined, unavailable. ${TABLET}`;
    expect(face(btn)).to.deep.equal(['true', name, name]);
    expect(btn.hasAttribute('disabled'), 'focusable and tappable').to.equal(false);
    await press(btn);
    expect([actions, tip.hidden, tip.textContent], 'the tap explains').to.deep.equal([[], false, name]); // prettier-ignore
    await wait(1700);
    expect(tip.hidden, 'it stays past the long-press hold, to be read').to.equal(false);
    tip.hidden = true;
    await press(await clouds(el, root), TIP_MS + 150);
    expect([actions, tip.hidden, tip.textContent], 'a long press').to.deep.equal([[], false, name]); // prettier-ignore
    const again = await clouds(el, root);
    again.focus();
    expect(document.activeElement).to.equal(again);
    tip.hidden = true;
    await sendKeys({ press: 'Enter' });
    await settle();
    expect([actions, tip.hidden, tip.textContent], 'the keyboard').to.deep.equal([[], false, name]); // prettier-ignore
    expect(el.cloudMode, 'no cycle').to.equal('combined');
  });

  it('is active and cycles the Cloud_Mode as before while the clouds can draw', async () => {
    const { el, root } = await mount();
    const tip = el.querySelector('[data-tb-tip]');
    el.addEventListener('toolbar-action', (/** @type {any} */ e) => {
      if (e.detail.action === 'clouds') cycleCloudMode(document);
    });
    el.cloudsWhy = TABLET;
    await settle();
    el.cloudsWhy = '';
    await settle();
    const btn = await clouds(el, root);
    expect(face(btn)).to.deep.equal([null, CLOUD_LABELS.combined, CLOUD_LABELS.combined]);
    await press(btn);
    expect([el.cloudMode, tip.hidden]).to.deep.equal(['orbitals', true]);
    expect(face(await clouds(el, root))[1]).to.equal(CLOUD_LABELS.orbitals);
  });
});

describe('syncCloudGate: the toolbar and the Gaussian Splats note follow the state', () => {
  /** @type {HTMLElement} */ let box;
  before(async () => {
    await setup();
    const html = await (await fetch('/src/index.html')).text();
    const shipped = new DOMParser().parseFromString(html, 'text/html');
    box = document.createElement('div');
    box.append(document.importNode(/** @type {Element} */ (shipped.getElementById('renderToggles')), true)); // prettier-ignore
    document.body.append(box);
  });
  after(() => box.remove());
  afterEach(async () => {
    await unmount();
    Object.assign(SimState, { atoms: [], showGaussian: true });
  });
  const note = () => /** @type {HTMLElement} */ (document.getElementById(NOTE_ID));
  const toggle = () => /** @type {HTMLInputElement} */ (document.getElementById('chkGaussian'));

  it('disables Cloud_Mode and shows the note over the limit; both go when WebGPU becomes available', async () => {
    const { el, root } = await mount();
    expect([note().hidden, toggle().getAttribute('aria-describedby')]).to.deep.equal([true, NOTE_ID]); // prettier-ignore
    let state = /** @type {any} */ (lanHttp);
    expect(syncCloudGate(document, () => state).clouds).to.equal(TABLET);
    await settle();
    expect([el.cloudsWhy, face(await clouds(el, root))[0]]).to.deep.equal([TABLET, 'true']);
    expect([note().hidden, note().textContent]).to.deep.equal([
      false,
      `Plain glow only. ${TABLET}`,
    ]);
    expect([toggle().disabled, toggle().checked], 'the toggle stays operable').to.deep.equal([false, true]); // prettier-ignore
    state = webgpu;
    syncCloudGate(document, () => state);
    await settle();
    expect([el.cloudsWhy, face(await clouds(el, root))[0]]).to.deep.equal(['', null]);
    expect([note().hidden, note().textContent]).to.deep.equal([true, '']);
  });

  it('on a real layer: active on WebGPU, disabled after a device loss over the limit, active within it', async () => {
    const { el, root } = await mount();
    const sim = Object.assign(document.createElement('canvas'), { width: 200, height: 150 });
    box.append(sim);
    const lost = { why: '', onLost: (/** @type {string} */ _r) => {} };
    /** @type {any} */
    const create = async (/** @type {HTMLCanvasElement} */ c, /** @type {any} */ o) => {
      if ('gpu' in o) return createSplatRenderer(c, o); // the real Canvas fallback
      lost.onLost = o.onLost;
      const r = { supported: true, kind: 'webgpu', reason: '', adapter: { vendor: 'stand-in' } };
      return { ...r, lost: () => lost.why, draw: () => 6, resize() {}, destroy() {} };
    };
    // A Canvas_LOD budget that latches on its first measured frame (task 31.3).
    const lodBudget = { ...LOD_BUDGET, fps: Infinity, heavyFps: Infinity, warmup: 0, window: 1 };
    const layer = createOrbitalLayer({ sim, create, render: () => {}, snapshot: () => null, view: () => null, log: () => {}, lodBudget }); // prettier-ignore
    const sync = async () => (layer.frame(), syncCloudGate(document, layer.state), settle());
    try {
      SimState.atoms = /** @type {any} */ (Array.from({ length: 192 }, (_, i) => ({ id: i + 1 })));
      await sync();
      expect([layer.canDrawClouds(), el.cloudsWhy], 'while WebGPU is checked').to.deep.equal([true, '']); // prettier-ignore
      await layer.ready();
      await sync();
      expect([layer.state().kind, layer.canDrawClouds(), el.cloudsWhy]).to.deep.equal(['webgpu', true, '']); // prettier-ignore
      lost.why = 'simulated loss';
      lost.onLost(lost.why);
      await layer.ready();
      await sync();
      const lod = [layer.state().kind, layer.state().lod, layer.canDrawClouds(), el.cloudsWhy];
      expect(lod, 'the Canvas_LOD draws clouds: active').to.deep.equal(['splat-canvas', true, true, '']); // prettier-ignore
      await sync(); // its budget latches over on this frame
      await sync();
      expect([layer.state().kind, layer.canDrawClouds()]).to.deep.equal(['canvas', false]);
      const why = `${LOST}; the Canvas_LOD is over its frame budget (`;
      expect(el.cloudsWhy.startsWith(why), el.cloudsWhy).to.equal(true);
      expect(face(await clouds(el, root))[0]).to.equal('true');
      expect(note().textContent).to.equal(`Plain glow only. ${el.cloudsWhy}`);
      SimState.atoms = SimState.atoms.slice(0, 3);
      await sync();
      expect([layer.state().kind, el.cloudsWhy, note().hidden]).to.deep.equal(['splat-canvas', '', true]); // prettier-ignore
    } finally {
      layer.destroy();
      sim.remove();
    }
  });
});
