/**
 * Browser tests for the Nuclide_Page_Data in the Inspector (subatomic-expansion
 * task 11.6; Req 26.7, 26.8, 26.11, 26.12). The shipped #panelInspector
 * markup is mounted and the atoms carry Snapshot compositions, as the mirror
 * leaves them. `fetch` is stubbed: it counts the page-data requests, holds
 * them until a test releases them, and answers with the committed
 * `src/data/nuclidesFull.json` or a failure.
 */
import { expect } from '@open-wc/testing';
import SimState from '#store/SimState.js';
import { COMP_FLAG as F } from '#sim/simProtocol.js';
import { renderSelectionInspector } from '#sim/inspectorPanel.js';
import { forgetFullTier, fullTierStatus } from '#sim/nuclideFull.js';
import { loadStyles, settle } from './floatingPanelTestKit.js';

const R = F.RADIOACTIVE;
/** Compositions `[z, n, ne, flags]` by name. */
const COMP = {
  I127: [53, 74, 53, F.NATURAL],
  Xe128: [54, 74, 53, F.UNSUPPORTED], // ¹²⁷I + p: Xe⁺
  I128: [53, 75, 53, R], // ¹²⁷I + n
  Ta180m: [73, 107, 73, F.ISOMER | F.UNSUPPORTED],
  Og293: [118, 175, 118, R | F.UNSUPPORTED | F.ESTIMATED],
};
const KEYS = ['atoms', 'bonds', 'selectedMoleculeIds', 'selectedAtomId'];

const $ = (id) => document.getElementById(id);
const text = (id) => $(id).textContent.trim();
const shown = (id) => $(id).getClientRects().length > 0;
/** Show atom 1 with composition `name` in the Inspector, as a new Snapshot would. */
function inspect(name) {
  const [z, n, ne, flags] = COMP[name];
  const comp = { z, n, ne, net: z - ne, flags };
  SimState.atoms = [{ id: 1, symbol: 'I', mass: z + n, charge: z - ne, x: 0, y: 0, comp }];
  SimState.bonds = [];
  SimState.selectedMoleculeIds = new Set();
  SimState.selectedAtomId = 1;
  renderSelectionInspector(true);
}
const line = () => [text('inspNuclide'), text('inspStability')];
/** Let a running page-data load settle, and the section render itself again. */
const drain = async () => {
  for (let k = 0; k < 30 && fullTierStatus() === 'loading'; k++) await settle();
  await settle();
};

let panel;
let saved;
let realFetch;
let data = '';
/** Page-data requests the stub received. @type {string[]} */
let urls = [];
/** Releases the held requests. */
let release = () => {};
let gate = Promise.resolve();
let answer = () => new Response(data);
before(async () => {
  saved = Object.fromEntries(KEYS.map((k) => [k, SimState[k]]));
  await loadStyles(['../../../styles/inspector-comp.css']);
  const html = await (await fetch('/src/index.html')).text();
  data = await (await fetch('/src/data/nuclidesFull.json')).text();
  const shipped = new DOMParser()
    .parseFromString(html, 'text/html')
    .getElementById('panelInspector');
  panel = document.importNode(shipped, true);
  panel.style.cssText = 'position:fixed;left:0;top:0;width:384px';
  document.body.append(panel);
  panel.state = 'window';
  await settle();
  realFetch = window.fetch;
  window.fetch = (url, ...rest) => {
    if (!String(url).endsWith('/data/nuclidesFull.json')) return realFetch(url, ...rest);
    urls.push(String(url));
    return gate.then(() => answer());
  };
});
after(() => {
  window.fetch = realFetch;
  panel.remove();
  Object.assign(SimState, saved);
});
/** Hold the next page-data requests until `release()`. */
function hold() {
  gate = new Promise((r) => (release = r));
}

describe('Inspector Nuclide_Page_Data', () => {
  it('fetches once, on the first nuclide with no nuclides.js row, and renders again when it arrives', async () => {
    hold();
    inspect('I127');
    expect([line(), urls]).to.deep.equal([['I (natural)', 'stable'], []]);
    inspect('I128');
    expect(line()).to.deep.equal(['¹²⁸I', 'radioactive · decay data loading…']);
    expect($('inspStability').dataset.tone).to.equal('radioactive');
    expect($('inspStability').title).to.match(/^Loading the NUBASE2020 decay data/);
    inspect('Xe128');
    expect(line()).to.deep.equal(['¹²⁸Xe', 'stable · decay data loading…']);
    inspect('I128');
    expect(urls.length, 'one request while loading').to.equal(1);
    expect(urls[0]).to.match(/\/data\/nuclidesFull\.json$/);
    release();
    await drain();
    expect(line(), 'the section renders itself again').to.deep.equal([
      '¹²⁸I',
      'radioactive · β⁻ / β⁺+EC · t½ 24.99 min',
    ]);
    for (const name of Object.keys(COMP)) inspect(name);
    expect(urls.length, 'one fetch per page load').to.equal(1);
  });

  it('says the decay data is unavailable after a failed fetch, and retries only for a new composition', async () => {
    forgetFullTier(); // as a new page load
    urls = [];
    answer = () => new Response('', { status: 503 });
    hold();
    inspect('I128');
    expect(line()).to.deep.equal(['¹²⁸I', 'radioactive · decay data loading…']);
    release();
    await drain();
    expect(line()).to.deep.equal(['¹²⁸I', 'radioactive · decay data unavailable']);
    expect($('inspStability').title).to.match(/could not be loaded; it is tried again/);
    expect(
      [text('inspProtonCount'), text('inspNeutronCount')],
      'counts from the Snapshot',
    ).to.deep.equal(['53', '75']);
    inspect('I128');
    await drain();
    expect(urls.length, 'no retry for the same composition').to.equal(1);
    answer = () => new Response(data);
    inspect('Xe128');
    await drain();
    expect([line(), urls.length]).to.deep.equal([['¹²⁸Xe', 'stable'], 2]);
  });

  it('¹²⁷I + p shows ¹²⁸Xe stable; ¹²⁷I + n shows ¹²⁸I with its half-life and branches (Req 26.11, 26.12)', async () => {
    inspect('I127');
    inspect('Xe128');
    await drain();
    expect([...line(), text('inspNetCharge'), $('inspStability').dataset.tone]).to.deep.equal([
      '¹²⁸Xe',
      'stable',
      'net +1',
      'stable',
    ]);
    inspect('I128');
    expect(line()).to.deep.equal(['¹²⁸I', 'radioactive · β⁻ / β⁺+EC · t½ 24.99 min']);
    expect($('inspStability').title).to.equal(
      'Half-life 24.99 min (NUBASE2020). Branches, in % of all decays: β⁻ 93.1 % · β⁺+EC 6.9 %.',
    );
    expect([shown('inspStabilityTag'), shown('inspMassTag')], 'measured values').to.deep.equal([
      false,
      false,
    ]);
    inspect('Ta180m');
    expect(line(), 'the stable isomer').to.deep.equal(['¹⁸⁰ᵐTa', 'stable']);
  });

  it('marks estimated values with the Illustrative_Marker', () => {
    inspect('Og293');
    expect(line()).to.deep.equal(['²⁹³Og', 'radioactive · α · t½ 1 ms (est.)']);
    expect([shown('inspStabilityTag'), shown('inspMassTag')]).to.deep.equal([true, true]);
    expect($('inspStabilityTag').title).to.equal(
      'NUBASE2020 estimates t½ 1 ms from systematics, so this value is illustrative.',
    );
    expect($('inspMassTag').title).to.match(/^AME2020 estimates this mass from systematics/);
    inspect('I128');
    expect(shown('inspStabilityTag'), 'cleared for a measured nuclide').to.equal(false);
  });
});
