/**
 * Browser tests for the Nuclide_Page_Data in the Inspector (subatomic-expansion
 * task 11.6; Req 26.7, 26.8, 26.11, 26.12). The shipped #panelInspector
 * markup is mounted and the atoms carry Snapshot compositions, as the mirror
 * leaves them. `fetch` is stubbed: it counts the page-data requests, holds
 * them until a test releases them, and answers with the committed
 * `src/data/nuclidesFull.json` or a failure. Task 13.7 adds the notes of a
 * nuclide that will not decay and of the layer off (Req 43.4, 43.7, 43.8),
 * and task 15.4 the note of an unmodelled branch beside a modelled one (Req 51).
 */
import { expect } from '@open-wc/testing';
import SimState from '#store/SimState.js';
import { COMP_FLAG as F } from '#sim/simProtocol.js';
import { renderSelectionInspector } from '#sim/inspectorPanel.js';
import { forgetFullTier, fullTierStatus } from '#sim/nuclideFull.js';
import { loadStyles, settle } from './floatingPanelTestKit.js';

const R = F.RADIOACTIVE;
/** Compositions `[z, n, ne, flags]` by name. */
/**
 * Compositions `[z, n, ne, flags]` by name. ¹²⁸Xe and ¹²⁸I have Detailed_Tier
 * rows since task 3.33; ¹²⁶Te and ¹²⁶I are the Full_Tier-only examples.
 */
const COMP = {
  I127: [53, 74, 53, F.NATURAL],
  Xe128: [54, 74, 53, F.UNSUPPORTED], // ¹²⁷I + p: Xe⁺
  I128: [53, 75, 53, R], // ¹²⁷I + n
  Te126: [52, 74, 53, F.UNSUPPORTED], // ¹²⁷I − p: Te⁻
  I126: [53, 73, 53, R], // ¹²⁷I − n
  Ta180m: [73, 107, 73, F.ISOMER | F.UNSUPPORTED],
  Og293: [118, 175, 118, R | F.UNSUPPORTED | F.ESTIMATED],
  Og294: [118, 176, 118, R | F.UNSUPPORTED], // the Placement_Default (task 13.7)
  Cn282: [112, 170, 112, R | F.UNSUPPORTED], // fission only: not a Decaying_Nuclide
  Fl286: [114, 172, 114, R | F.UNSUPPORTED], // α 59 %, SF 41 %: α runs as 100 % (task 15.4)
};
/** ²⁹⁴Og lists SF as `?` beside its α (task 15.4). */
const OG294_LINE = 'radioactive · α · SF ? not modelled here; α runs as 100 % · t½ 0.7 ms';
const I126_LINE = 'radioactive · β⁺+EC / β⁻ · t½ 12.93 d';
// The compositions come from composition ops, which need the Subatomic_Layer on; with it off
// the stability line would add task 13.7's "decay is off" note.
const KEYS = ['atoms', 'bonds', 'selectedMoleculeIds', 'selectedAtomId', 'subatomic'];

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
  SimState.subatomic = true;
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
    inspect('I128');
    expect([line(), urls]).to.deep.equal([['¹²⁸I', 'radioactive · β⁻ / EC · t½ 24.99 min'], []]);
    inspect('I126');
    expect(line()).to.deep.equal(['¹²⁶I', 'radioactive · decay data loading…']);
    expect($('inspStability').dataset.tone).to.equal('radioactive');
    expect($('inspStability').title).to.match(/^Loading the NUBASE2020 decay data/);
    inspect('Te126');
    expect(line()).to.deep.equal(['¹²⁶Te', 'stable · decay data loading…']);
    inspect('I126');
    expect(urls.length, 'one request while loading').to.equal(1);
    expect(urls[0]).to.match(/\/data\/nuclidesFull\.json$/);
    release();
    await drain();
    expect(line(), 'the section renders itself again').to.deep.equal(['¹²⁶I', I126_LINE]);
    for (const name of Object.keys(COMP)) inspect(name);
    expect(urls.length, 'one fetch per page load').to.equal(1);
  });

  it('says the decay data is unavailable after a failed fetch, and retries only for a new composition', async () => {
    forgetFullTier(); // as a new page load
    urls = [];
    answer = () => new Response('', { status: 503 });
    hold();
    inspect('I126');
    expect(line()).to.deep.equal(['¹²⁶I', 'radioactive · decay data loading…']);
    release();
    await drain();
    expect(line()).to.deep.equal(['¹²⁶I', 'radioactive · decay data unavailable']);
    expect($('inspStability').title).to.match(/could not be loaded; it is tried again/);
    expect(
      [text('inspProtonCount'), text('inspNeutronCount')],
      'counts from the Snapshot',
    ).to.deep.equal(['53', '73']);
    inspect('I126');
    await drain();
    expect(urls.length, 'no retry for the same composition').to.equal(1);
    answer = () => new Response(data);
    inspect('Te126');
    await drain();
    expect([line(), urls.length]).to.deep.equal([['¹²⁶Te', 'stable'], 2]);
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
    expect(line()).to.deep.equal(['¹²⁸I', 'radioactive · β⁻ / EC · t½ 24.99 min']);
    expect($('inspStability').title).to.equal(
      'Half-life 24.99 min; decay β⁻ 93.1 %, EC 6.897 %, β⁺ 0.002593 % (NUBASE2020).',
    );
    inspect('I126');
    expect(line(), 'a Full_Tier-only nuclide of the same pattern').to.deep.equal([
      '¹²⁶I',
      I126_LINE,
    ]);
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

  it('task 13.7: ²⁸²Cn will not decay; with the layer off ²⁹⁴Og says decay is off', () => {
    inspect('Cn282');
    expect(line()).to.deep.equal([
      '²⁸²Cn',
      'radioactive · spontaneous fission ≈ 100 % · t½ 1.1 ms · fission is not modelled, so this atom will not decay here', // prettier-ignore
    ]);
    expect(shown('inspStabilityTag')).to.equal(true);
    expect($('inspStabilityTag').title).to.match(/only in ways the simulation does not model/);
    inspect('Og294');
    expect([text('inspStability'), $('inspStability').dataset.decay]).to.deep.equal([
      OG294_LINE,
      'on',
    ]);
    expect($('inspNuclide').title).to.match(/^²⁹⁴Og: the longest-lived oganesson isotope with a measured half-life and decay energy, the isotope placed by default;/); // prettier-ignore
    SimState.subatomic = false; // a placement in a layer-off scene (OD20)
    try {
      inspect('Og294');
      expect([text('inspStability'), $('inspStability').dataset.decay]).to.deep.equal([
        `${OG294_LINE} · decay is off: the subatomic layer is off`,
        'off',
      ]);
      expect($('inspStability').title).to.match(/Developer drawer’s Subatomic layer switch\.$/);
      expect(SimState.subatomic, 'nothing turned the layer on').to.equal(false);
    } finally {
      SimState.subatomic = true;
    }
  });

  it('task 15.4: ²⁸⁶Fl says its SF share is not modelled and α runs as 100 %, marked; ²⁸²Cn keeps its note', () => {
    inspect('Fl286');
    expect(line()).to.deep.equal([
      '²⁸⁶Fl',
      'radioactive · α / SF · SF 41 % not modelled here; α runs as 100 % · t½ 130 ms',
    ]);
    expect(shown('inspStabilityTag')).to.equal(true);
    expect($('inspStabilityTag').title).to.match(/^In nature this nuclide also decays in ways not modelled here: the simulation drops those branches and scales the others up/); // prettier-ignore
    expect($('inspStability').title).to.match(/α 59 % · SF 41 %\. The simulation does not model fission, double β decay or cluster emission\. It keeps the half-life/); // prettier-ignore
    inspect('Cn282');
    expect(text('inspStability')).to.equal(
      'radioactive · spontaneous fission ≈ 100 % · t½ 1.1 ms · fission is not modelled, so this atom will not decay here', // prettier-ignore
    );
    expect($('inspStabilityTag').title).to.match(/only in ways the simulation does not model/);
  });
});
