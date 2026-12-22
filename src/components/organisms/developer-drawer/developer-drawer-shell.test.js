/**
 * Browser tests for the shipped Developer_Drawer (canvas-first-ui task 9.6;
 * Req 15.1–15.4). The #drawerMount and #panelLayer markup of src/index.html
 * is mounted as shipped; sandboxPanels.js `bindDrawer` watches the drawer's
 * canvases as the page does.
 */
import { expect } from '@open-wc/testing';
import { DEFAULT_PANELS, bindDrawer } from '#pages/sandbox/sandboxPanels.js';
import './developer-drawer.js';

const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
const settle = async () => (await frame(), frame());
/** The Tailwind utilities that size the drawer's canvases (Tailwind is not loaded here). */
const SHELL_CSS =
  '.relative{position:relative}.h-44{height:11rem}.h-48{height:12rem}.w-full{width:100%}.h-full{height:100%}.block{display:block}.hidden{display:none}';
/** Sections in order: the two the drawer renders, then the shipped ones. */
const SECTIONS = [
  ...['kernel', 'thermo', 'renderer', 'bath', 'render'],
  ...['audio', 'quark', 'morse', 'molecules'],
];
/** Every id inside the drawer: the drawer set (Req 15.1) with the ids the page binds. */
const DRAWER_IDS = [
  'rendererReadout', // the Renderer_Readout (task 31.1)
  ...['physicsPanel', 'sliderTemp', 'labelTemp', 'sliderMorseScale', 'labelMorseScale'],
  ...['sliderGamma', 'labelGamma', 'sliderLaunchEnergy', 'labelLaunchEnergy', 'btnProtonTransfer'],
  ...['thermalDomainBadge', 'thermalDomainDesc', 'thermalDomainWiki', 'thermalExcitationRate'],
  ...['renderToggles', 'chkGaussian', 'chkMonteCarlo', 'chkDipoles', 'chkMolLabels'],
  'gaussianWhy', // the Gaussian Splats toggle's note while no clouds can draw (task 31.2)
  'cloudModeSwitch', // the Density / Orbitals switch (task 21.5)
  'lobeStyleSwitch', // the Faithful / Textbook Lobe_Style switch beside it (task 25.1)
  'chkSizeRings', // the Size_Reference rings, off by default (task 23.2)
  'chkLobeLabels', // the selected atom's per-lobe labels, on by default (task 23.4)
  'chkSubatomic', // the Subatomic_Layer switch for the loaded scene (subatomic task 1.13)
  ...[
    'quarkCanvas',
    'quarkCountReadout',
    'morseBondLabel',
    'morseCanvas',
    'morseDe',
    'morseR0',
    'morseIonic',
  ],
  ...['btnToggleRawMolJson', 'btnDownloadMolJson', 'rawMolJsonView', 'moleculeCatalogList'],
];
/** Default-view keep-set elements (Req 15.2): Inspector, species list, reaction log, Energy_Readout. */
const KEEP_IDS = [
  'inspSummary',
  'inspDetail',
  'inspCompRow', // the composition buttons (subatomic task 1.13)
  'activeMoleculesList',
  'reactionLogList',
  'btnClearLog',
  'energyReadout',
];

const $ = (id) => document.getElementById(id);
let shell;
let drawer;
before(async () => {
  const link = Object.assign(document.createElement('link'), { rel: 'stylesheet' });
  link.href = new URL('./developer-drawer.css', import.meta.url).href;
  document.head.append(link);
  await new Promise((r) => (link.onload = r));
  document.head.append(Object.assign(document.createElement('style'), { textContent: SHELL_CSS }));
  localStorage.removeItem('ui.drawer');
  const html = await (await fetch('/src/index.html')).text();
  const shipped = new DOMParser().parseFromString(html, 'text/html');
  shell = document.createElement('div');
  shell.style.cssText = 'position:fixed;inset:0 auto auto 0;width:1024px;height:700px';
  for (const id of ['panelLayer', 'drawerMount'])
    shell.append(document.importNode(shipped.getElementById(id), true));
  for (const layer of shell.children) layer.style.cssText = 'position:absolute;inset:0';
  document.body.append(shell);
  await settle();
  drawer = $('developerDrawer');
});
after(() => {
  shell.remove();
  localStorage.removeItem('ui.drawer');
});

describe('shipped developer drawer', () => {
  it('holds exactly the drawer set and nothing of the legacy blocks', () => {
    expect(drawer.localName).to.equal('developer-drawer');
    const sections = [...drawer.querySelectorAll('[data-dd-section]')].map(
      (s) => s.dataset.ddSection,
    );
    expect(sections).to.deep.equal(SECTIONS);
    expect([...drawer.querySelectorAll('[id]')].map((e) => e.id).sort()).to.deep.equal(
      [...DRAWER_IDS].sort(),
    );
    const pc = drawer.querySelector('[data-dd-section="kernel"] physics-controls');
    const kernel = [
      'select[name="config"]',
      'input[name="bath"]',
      'input[name="gamma"]',
      'input[name="align"]',
      '.pc-step',
    ];
    for (const sel of kernel) expect(pc.querySelector(sel), sel).to.exist;
    const quark = drawer.querySelector('#quarkCanvas');
    expect(quark.matches('[data-nucleus-canvas]')).to.equal(true);
    expect(quark.closest('[data-nucleus-root]')).to.exist;
    const thermo = drawer.querySelector('[data-dd-section="thermo"]');
    expect([
      thermo.querySelector('thermo-readout'),
      thermo.querySelector('thermo-plot canvas'),
    ]).to.not.include(null);
    expect(drawer.querySelectorAll('.temp-jump-btn')).to.have.length(5);
    expect(document.querySelector('#legacyDrawer, #legacyDevViews, #btnPauseSim, [data-legacy]')).to
      .be.null;
  });

  it('keeps the default-view keep-set outside the drawer', () => {
    const layer = $('panelLayer');
    for (const id of DEFAULT_PANELS) {
      const panel = layer.querySelector(`:scope > floating-panel[panel-id="${id}"]`);
      expect(panel, id).to.exist;
      expect(drawer.contains(panel), id).to.equal(false);
    }
    for (const id of KEEP_IDS)
      expect([layer.contains($(id)), drawer.contains($(id))], id).to.deep.equal([true, false]);
  });

  it('is closed by default, hiding every drawer control, and opens without rebuilding them', async () => {
    const controls = () => [
      ...drawer.querySelectorAll('button, input, select, summary, a, canvas'),
    ];
    expect(drawer.open).to.equal(false);
    expect(controls().length).to.be.at.least(30);
    expect(
      controls().filter((c) => c.checkVisibility()),
      'nothing shows while closed',
    ).to.deep.equal([]);
    const before = controls();
    drawer.open = true;
    await settle();
    expect(
      ['sliderTemp', 'chkGaussian', 'quarkCanvas', 'morseCanvas'].map((id) =>
        $(id).checkVisibility(),
      ),
    ).to.deep.equal([true, true, true, true]);
    expect(controls(), 'the same elements, not a re-mount').to.deep.equal(before);
    drawer.open = false;
    await settle();
    expect(controls().filter((c) => c.checkVisibility())).to.deep.equal([]);
  });

  it('resizes the quark and Morse canvases when the drawer opens', async () => {
    const quark = $('quarkCanvas');
    const morse = $('morseCanvas');
    const size = (c) => [c.width, c.height];
    bindDrawer(drawer);
    await settle();
    expect([size(quark), size(morse)], 'unsized while closed').to.deep.equal([
      [300, 150],
      [300, 150],
    ]);
    drawer.open = true;
    await settle();
    expect(quark.parentElement.clientWidth).to.be.above(300);
    expect(size(quark)).to.deep.equal([quark.parentElement.clientWidth, 176]);
    expect(size(morse)).to.deep.equal([morse.parentElement.clientWidth, 192]);
    const opened = [size(quark), size(morse)];
    drawer.open = false;
    await settle();
    expect([size(quark), size(morse)], 'closing keeps the last size').to.deep.equal(opened);
  });
});
