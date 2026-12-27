/**
 * Browser tests for the default-view Floating_Panels (canvas-first-ui tasks
 * 9.5, 19.1; Req 3.14–3.16, 5.4, 10.2, 15.2). The #panelLayer markup of
 * src/index.html is mounted as shipped and wired by sandboxPanels.js.
 */
import { expect } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import SimState from '#store/SimState.js';
import { addReactionLog } from '#sim/bondManager.js';
import { renderSelectionInspector } from '#sim/inspectorPanel.js';
import {
  DEFAULT_PANELS,
  bindPanels,
  refreshPanels,
  watchCanvases,
} from '#pages/sandbox/sandboxPanels.js';
import { panelsHidden, toggleAllPanels } from '#pages/sandbox/sandboxPanels.js';
import { PANEL_CSS } from './floatingPanelTestKit.js';

const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
const settle = async () => (await frame(), frame());
/** The Tailwind utilities that size the shell's canvases (Tailwind is not loaded here). */
const SHELL_CSS =
  '.relative{position:relative}.h-44{height:11rem}.w-full{width:100%}.h-full{height:100%}.block{display:block}.hidden{display:none}';
/** Every element id the Inspector modules read or bind. */
const INSPECTOR_IDS = [
  ...['inspSummary', 'inspEmpty', 'inspDetail', 'inspMolScope', 'inspMolName', 'inspMolFormula'],
  ...[
    'inspMolAtoms',
    'inspMolDesc',
    'inspMolWiki',
    'inspMolCharge',
    'inspMolDipole',
    'inspAtomScope',
  ],
  ...['inspMassSup', 'inspSymbol', 'inspName', 'inspChargeBadge', 'inspConfig', 'inspMassVal'],
  ...['inspPartialQ', 'inspFormalQ', 'inspConfigTag', 'inspMassTag'],
  // The composition section (subatomic task 1.13; inspector-composition.test.js).
  ...['inspComp', 'inspStability', 'inspNuclide', 'inspNetCharge', 'inspUnsupported'],
  'inspStabilityTag', // the stability line's Illustrative_Marker (subatomic task 11.6)
  ...['inspCompRow', 'inspProtonCount', 'inspNeutronCount', 'inspElectronCount', 'inspCompWhy'],
];
const KEYS = ['atoms', 'bonds', 'selectedMoleculeIds', 'selectedAtomId', 'reactionLog'];

const $ = (id) => document.getElementById(id);
const text = (id) => $(id).textContent.trim();
const visible = (id) => $(id).getClientRects().length > 0;
const panel = (id) => layer.querySelector(`floating-panel[panel-id="${id}"]`);
/** A water molecule (ids 1–3) as the snapshot mirror holds it, Natural_Mode compositions. */
function water() {
  const atom = (id, symbol, mass, z, n) => ({
    id,
    symbol,
    mass,
    comp: { z, n, ne: z, net: 0, flags: 2 },
    charge: 0,
    x: 0,
    y: 0,
  });
  SimState.atoms = [atom(1, 'O', 16, 8, 8), atom(2, 'H', 1, 1, 0), atom(3, 'H', 1, 1, 0)];
  SimState.bonds = [
    { a: 1, b: 2 },
    { a: 1, b: 3 },
  ];
}
function select(moleculeIds, atomId) {
  SimState.selectedMoleculeIds = new Set(moleculeIds);
  SimState.selectedAtomId = atomId;
  renderSelectionInspector();
}

let layer;
let saved;
before(async () => {
  saved = Object.fromEntries(KEYS.map((k) => [k, SimState[k]]));
  const sheets = [...PANEL_CSS, '../energy-readout/energy-readout.css'];
  for (const href of sheets) {
    const url = new URL(href, import.meta.url).href;
    const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: url });
    document.head.append(link);
    await new Promise((r) => (link.onload = r));
  }
  document.head.append(Object.assign(document.createElement('style'), { textContent: SHELL_CSS }));
  for (const id of DEFAULT_PANELS) localStorage.removeItem(`ui.panel.${id}`);
  const html = await (await fetch('/src/index.html')).text();
  const shipped = new DOMParser().parseFromString(html, 'text/html').getElementById('panelLayer');
  layer = document.importNode(shipped, true);
  layer.style.cssText = 'position:fixed;inset:0 auto auto 0;width:1024px;height:700px';
  document.body.append(layer);
  await settle();
  bindPanels(layer);
  await settle();
});
after(() => {
  layer.remove();
  Object.assign(SimState, saved);
  for (const id of DEFAULT_PANELS) localStorage.removeItem(`ui.panel.${id}`);
});

describe('default-view panels', () => {
  it('holds the Inspector, species list, reaction log and Energy_Readout as Floating_Panels', () => {
    const panels = [...layer.querySelectorAll(':scope > floating-panel')];
    expect(panels.map((p) => p.getAttribute('panel-id'))).to.have.members([...DEFAULT_PANELS]);
    for (const p of panels) {
      const r = p.querySelector('[data-fp-root]').getBoundingClientRect();
      expect(r.width > 0 && r.right <= 1024 && r.bottom <= 700, `${p.label} in the layer`).to.be
        .true;
    }
    const inBody = (id, sel) => panel(id).querySelector(`[data-fp-body] ${sel}`);
    for (const id of INSPECTOR_IDS) expect(inBody('inspector', `#${id}`), id).to.exist;
    const lists = {
      '#activeMoleculesList': 'species',
      '#reactionLogList': 'reaction-log',
      '#btnClearLog': 'reaction-log',
    };
    for (const [sel, id] of Object.entries(lists)) expect(inBody(id, sel), sel).to.exist;
    expect(inBody('energy', 'energy-readout').textContent).to.contain("Energy you've added");
    expect(layer.querySelector('.tab-btn, .tab-pane'), 'the tabs are gone').to.be.null;
    // The developer views moved to the Developer_Drawer (developer-drawer-shell.test.js).
    expect(layer.querySelector('[data-legacy], #quarkCanvas, #morseCanvas, #moleculeCatalogList'))
      .to.be.null;
  });

  it('shows the selected molecule and its marked atom together, then the narrowed atom', async () => {
    water();
    const insp = panel('inspector');
    insp.state = 'window';
    await settle();
    select([1, 2, 3], 1);
    expect([visible('inspDetail'), visible('inspEmpty')]).to.deep.equal([true, false]);
    const shown = () =>
      [
        'inspMolScope',
        'inspMolName',
        'inspMolFormula',
        'inspMolAtoms',
        'inspAtomScope',
        'inspName',
      ].map(text);
    expect(shown()).to.deep.equal([
      'Selected molecule',
      'Water',
      '(H₂O)',
      '3 atoms',
      'Marked atom',
      'Oxygen-16',
    ]);
    expect(visible('inspMolName') && visible('inspName'), 'molecule and atom on screen at once').to
      .be.true;
    expect([text('inspNuclide'), text('inspElectronCount')]).to.deep.equal(['O (natural)', '8']);
    select([], 2);
    expect(shown()).to.deep.equal([
      'In molecule',
      'Water',
      '(H₂O)',
      '3 atoms',
      'Selected atom',
      'Protium (¹H)',
    ]);
    insp.state = 'bar';
    await settle();
    expect([visible('inspSummary'), visible('inspName')]).to.deep.equal([true, false]);
    expect(text('inspSummary')).to.equal('H selected · Water (H₂O)');
    select([], null);
    expect(text('inspSummary')).to.equal('Tap an atom to inspect it');
    insp.state = 'docked';
    await settle();
    expect([visible('inspDetail'), visible('inspEmpty')]).to.deep.equal([false, true]);
  });

  it('refreshes the species list when its panel opens and the log on the slow tick', async () => {
    water();
    const species = panel('species');
    species.querySelector('[data-fp-to="window"]').click();
    await settle();
    expect(species.state).to.equal('window');
    expect(text('activeMolCountBadge')).to.equal('1 clusters · 1 species');
    expect(text('activeMoleculesList')).to.contain('H₂O');
    expect(text('activeMolTop')).to.equal('1× H₂O');
    SimState.reactionLog = [];
    addReactionLog('H₂ + ½O₂ → H₂O', -242);
    refreshPanels();
    expect(document.querySelectorAll('#reactionLogList > div')).to.have.length(1);
    expect(text('reactionLogLatest')).to.equal('H₂ + ½O₂ → H₂O');
  });

  it('resizes a canvas in the layer when its panel opens', async () => {
    layer.insertAdjacentHTML(
      'beforeend',
      '<floating-panel state="bar"><div class="h-44 w-full"><canvas class="w-full h-full block"></canvas></div></floating-panel>',
    );
    await settle();
    const fp = layer.lastElementChild;
    watchCanvases(fp);
    await settle();
    const canvas = fp.querySelector('canvas');
    const barWidth = canvas.width;
    fp.querySelector('[data-fp-to="window"]').click();
    await settle();
    expect([fp.state, canvas.height]).to.deep.equal(['window', 176]);
    expect(canvas.width, 'the window body is wider than the bar summary').to.be.greaterThan(
      barWidth,
    );
    expect(canvas.width).to.equal(canvas.parentElement.clientWidth);
    fp.remove();
  });

  it('hides every panel and the open drawer, then shows them as they were (Hide_All_Toggle)', async () => {
    const drawer = Object.assign(document.createElement('details'), {
      id: 'developerDrawer',
      open: true,
    });
    document.body.append(drawer);
    const all = [...layer.querySelectorAll(':scope > floating-panel')];
    panel('species').state = 'window';
    panel('energy').state = 'docked';
    await settle();
    const snap = () => all.map((p) => [p.state, p.x, p.y, p.dock]);
    const drawn = () =>
      all.filter((p) => p.querySelector('[data-fp-root]').getClientRects().length).length;
    const before = snap();
    expect(toggleAllPanels()).to.equal(true);
    await settle();
    expect([panelsHidden(), drawn(), drawer.open]).to.deep.equal([true, 0, false]);
    expect(snap(), 'states and positions kept while hidden').to.deep.equal(before);
    await sendKeys({ press: 'h' });
    await settle();
    expect([panelsHidden(), drawn(), drawer.open]).to.deep.equal([false, all.length, true]);
    expect(snap()).to.deep.equal(before);
    const input = document.body.appendChild(document.createElement('input'));
    input.focus();
    await sendKeys({ press: 'h' });
    expect([panelsHidden(), input.value], 'H types in a text field').to.deep.equal([false, 'h']);
    input.remove();
    await sendKeys({ press: 'Shift+H' });
    expect(panelsHidden(), 'Shift+H stays free').to.equal(false);
    drawer.open = false;
    toggleAllPanels();
    toggleAllPanels();
    expect([panelsHidden(), drawer.open], 'a closed drawer stays closed').to.deep.equal([
      false,
      false,
    ]);
    drawer.remove();
    all.forEach((p) => (p.state = 'bar'));
    await settle();
  });
});
