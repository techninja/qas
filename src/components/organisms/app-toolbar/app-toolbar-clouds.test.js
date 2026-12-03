/**
 * Browser tests for the Density / Orbitals switch (canvas-first-ui task
 * 21.5; Req 30.14, 30.24): the Developer_Drawer's radio pair as shipped in
 * src/index.html (`#cloudModeSwitch`) and the Toolbar's `clouds` button both
 * set `SimState.view.cloudMode` and mirror each other; the button's icon and
 * accessible name follow the mode; and the orbital layer then draws that
 * mode and points the illustrative label at it (the real Canvas fallback,
 * as without WebGPU).
 */
import { expect } from '@open-wc/testing';
import SimState from '#store/SimState.js';
import { CLOUD_LABELS } from '#utils/toolbarItems.js';
import { bindToolbar } from '#pages/sandbox/sandboxEventsToolbar.js';
import { SWITCH_ID, bindCloudMode, cloudMode } from '#pages/sandbox/sandboxCloudMode.js';
import { createOrbitalLayer } from '#pages/sandbox/sandboxOrbitals.js';
import { LABEL_TEXTS } from '#atoms/orbital-label/orbital-label.js';
import { viewTransform } from '#sim/renderTransform.js';
import { ATOM_STRIDE, BOND_STRIDE } from '#sim/simProtocolLayout.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { item, mount, settle, setup, unmount } from './appToolbarTestKit.js';

const BOX = [2000, 1200, 600];
/** A water molecule at the box centre. */
function water() {
  const a = new Float64Array(3 * ATOM_STRIDE);
  [
    ['O', 1000, 600, -0.8],
    ['H', 1096, 600, 0.4],
    ['H', 975, 693, 0.4],
  ].forEach(([s, x, y, q], k) =>
    a.set([k + 1, EL_SYMBOLS.indexOf(String(s)), 1, +q, +x, +y, 0, 0, 0, 0, NaN], k * ATOM_STRIDE),
  );
  const b = new Float64Array(2 * BOND_STRIDE);
  b.set([1, 2, 459, 96, 2.2, 1, 3, 459, 96, 2.2]);
  return { nAtoms: 3, atoms: a, nBonds: 2, bonds: b, box: BOX };
}

describe('Density / Orbitals switch', () => {
  /** @type {HTMLElement} */ let drawer;
  /** @type {HTMLElement | null} */ let host = null;
  before(async () => {
    await setup();
    const html = await (await fetch('/src/index.html')).text();
    const shipped = new DOMParser().parseFromString(html, 'text/html');
    drawer = document.createElement('div');
    drawer.append(/** @type {Element} */ (shipped.getElementById(SWITCH_ID)));
    document.body.append(drawer);
  });
  after(() => drawer.remove());
  beforeEach(() => {
    SimState.view = { mode: 'ortho', locality: 1 };
  });
  afterEach(async () => {
    host?.remove();
    host = null;
    SimState.view = { mode: 'ortho', locality: 1 };
    SimState.atoms = [];
    await unmount();
  });
  const radio = (/** @type {string} */ m) =>
    /** @type {HTMLInputElement} */ (drawer.querySelector(`input[name="cloudMode"][value="${m}"]`));

  it('the shipped switch lists Density and Orbitals as a named radio group, Orbitals checked', () => {
    const box = /** @type {HTMLElement} */ (drawer.querySelector(`#${SWITCH_ID}`));
    expect([box.getAttribute('role'), box.getAttribute('aria-label')]).to.deep.equal([
      'radiogroup',
      'Cloud mode',
    ]);
    const radios = [...box.querySelectorAll('input[type="radio"]')].map((r) => [
      /** @type {HTMLInputElement} */ (r).value,
      r.closest('label')?.textContent?.trim(),
    ]);
    expect(radios).to.deep.equal([
      ['density', 'Density'],
      ['orbitals', 'Orbitals'],
    ]);
    expect(radio('orbitals').checked).to.equal(true);
  });

  it('the drawer radios and the toolbar button set SimState.view.cloudMode and mirror each other', async () => {
    const { el, root } = await mount();
    expect(bindToolbar()).to.equal(true);
    expect(bindCloudMode()).to.equal(true);
    const btn = item(root, 'clouds');
    const face = () => [btn.getAttribute('aria-label'), btn.querySelector('app-icon')?.name];
    expect([cloudMode(), radio('orbitals').checked, el.cloudMode]).to.deep.equal([
      'orbitals',
      true,
      'orbitals',
    ]);
    expect(face()).to.deep.equal([CLOUD_LABELS.orbitals, 'clouds-orbitals']);

    radio('density').click();
    await settle();
    expect([SimState.view.cloudMode, radio('density').checked, el.cloudMode]).to.deep.equal([
      'density',
      true,
      'density',
    ]);
    expect(face()).to.deep.equal([CLOUD_LABELS.density, 'clouds-density']);

    btn.click();
    await settle();
    expect([
      SimState.view.cloudMode,
      radio('orbitals').checked,
      radio('density').checked,
    ]).to.deep.equal(['orbitals', true, false]);
    expect(face()).to.deep.equal([CLOUD_LABELS.orbitals, 'clouds-orbitals']);
  });

  it('the orbital layer draws the switched mode and its label follows', async () => {
    host = document.createElement('div');
    host.style.cssText = 'position:relative;isolation:isolate;width:400px;height:300px';
    const sim = Object.assign(document.createElement('canvas'), { width: 400, height: 300 });
    host.append(sim);
    document.body.append(host);
    const view = () => ({
      xf: viewTransform(sim, { ppm: 1, box: BOX, focus: [1000, 600, 0] }),
      radius: Infinity,
    });
    const layer = createOrbitalLayer({
      sim,
      render: () => {},
      snapshot: water,
      view,
      gpu: undefined,
    });
    await layer.ready();
    SimState.atoms = /** @type {any} */ ([{ id: 1 }, { id: 2 }, { id: 3 }]);
    expect(bindCloudMode()).to.equal(true);
    const text = () => host?.querySelector('orbital-label')?.textContent?.trim();
    expect(layer.frame()).to.equal('splat-canvas');
    await settle();
    expect(text()).to.equal(LABEL_TEXTS.orbitals);
    const lobes = layer.state().drawn;
    radio('density').click();
    expect(layer.frame()).to.equal('splat-canvas');
    await settle();
    expect(text()).to.equal(LABEL_TEXTS.density);
    expect(layer.state().drawn, 'the Density_Mode Gaussians, not the lobes').to.not.equal(lobes);
    radio('orbitals').click();
    layer.frame();
    await settle();
    expect([text(), layer.state().drawn]).to.deep.equal([LABEL_TEXTS.orbitals, lobes]);
    layer.destroy();
  });
});
