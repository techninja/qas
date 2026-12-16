/**
 * The Radiation_Analysis Energy mode, the Energy_Histogram (subatomic-expansion
 * task 13.18; Req 45.2–45.7; design Component 26 "Energy_Histogram"), with
 * the real toolbar and the page's `analysis` binding, at 1024 × 768 and
 * 768 × 1024, on synthetic Radiation_Deliveries with their Decay_Events:
 * - the histogram replaces the placeholder: a canvas drawn at the panel's
 *   width, the births in the window by kind, the lines and endpoint ticks
 *   with their labels, and the Illustrative_Marker of an illustrative line
 *   and series;
 * - the kind toggles and the Linear / Log count axis are 44 px pressed
 *   toggles; a hidden kind leaves the list;
 * - Freeze holds the counts while births arrive; the 10 s window slides on
 *   a Snapshot with no delivery; "Since open" counts every birth since the
 *   panel opened.
 * **Validates: Requirements 45.2, 45.3, 45.4, 45.5, 45.6, 45.7**
 */
import { expect } from '@open-wc/testing';
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { notifySnapshot, notifyTrackDelivery } from '#sim/snapshotTick.js';
import { DECAY_COLUMNS, DECAY_STRIDE } from '#sim/simCoreDecayCmds.js';
import { sessionOf } from './radiationAnalysisSession.js';
import { REDRAW_MS } from './radiationAnalysisModes.js';
import { $, TABLETS, box, content, item, leave, page, settle, styles } from './radiationAnalysisTestKit.js'; // prettier-ignore

const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
const drawn = async () => {
  await wait(REDRAW_MS + 30);
  await settle();
};
/** A Decay_Event row emitting one particle, `first`. */
const decay = (/** @type {Record<string, number>} */ v) => {
  const r = Array(DECAY_STRIDE).fill(0);
  for (const [k, x] of Object.entries({ parent_particle: -1, n_particles: 1, ...v })) r[DECAY_COLUMNS.indexOf(k)] = x; // prettier-ignore
  return r;
};
let ids = 1;
/**
 * A delivery at `frame`: `po` ²¹⁰Po α decays, `og` ²⁹⁴Og ones (illustrative),
 * `h3` ³H β⁻ decays and `ann` parentless annihilation photons.
 */
function delivery(frame, { po = 0, og = 0, h3 = 0, ann = 0 }) {
  const [births, rows] = [/** @type {number[]} */ ([]), /** @type {number[][]} */ ([])];
  const add = (
    /** @type {number} */ n,
    /** @type {number} */ kind,
    /** @type {(i: number) => number} */ keV,
    /** @type {Record<string, number> | null} */ d,
  ) => {
    // prettier-ignore
    for (let i = 0; i < n; i++, ids++) {
      births.push(ids, kind, keV(i), 0, 0, 0);
      if (d) rows.push(decay({ ...d, first_particle: ids }));
    }
  };
  add(po, 3, (i) => 5304.2 + 0.01 * i, { parent: 3550, z0: 84, n0: 126, mode: 0, q_kev: 5407.5 });
  add(og, 3, () => 11706.25, { parent: 4376, z0: 118, n0: 176, mode: 0, q_kev: 11867.9, flags: 1 });
  add(h3, 1, (i) => 0.5 + (i % 18), { parent: 3, z0: 1, n0: 2, mode: 1, q_kev: 18.592 });
  add(ann, 0, () => 510.99895, null);
  // prettier-ignore
  return {
    epoch: 1, frame, n: 0, births: Float64Array.from(births), nBirths: births.length / 6,
    decayEvents: Float64Array.from(rows.flat()), nDecay: rows.length,
    captureEvents: new Float64Array(0), nCapture: 0, interactEvents: new Float64Array(0), nInteract: 0,
    trackVerts: new Float64Array(0), nTrackVerts: 0, photonRays: new Float64Array(0), nPhotonRays: 0,
  };
}
const list = () => [...content().querySelectorAll('[data-ra-lines] li')].map((li) => li.textContent?.trim()); // prettier-ignore
const note = () => $('[data-ra-energy-note]').textContent?.trim();
const view = () => /** @type {any} */ (sessionOf(content())?.views.get('energy'));

describe('Radiation_Analysis Energy_Histogram', () => {
  before(styles);
  beforeEach(() => {
    SimState.subatomic = true;
  });
  afterEach(async () => {
    Object.assign(bridge, { lastEpoch: -1 });
    SimState.simFrame = 0;
    await leave();
  });

  it('draws the lines, endpoint ticks and Illustrative_Markers, with kind and count-axis toggles, at both tablet viewports', async function () {
    this.timeout(20000);
    for (const [w, h] of TABLETS) {
      const { root } = await page(w, h);
      item(root, 'analysis').click();
      await settle();
      notifyTrackDelivery(/** @type {any} */ (delivery(20, { po: 6, og: 5, h3: 20, ann: 6 })));
      await drawn();
      expect($('[data-ra-panel="energy"] [data-ra-placeholder]').hidden, 'the histogram replaces the placeholder').to.equal(true); // prettier-ignore
      const canvas = /** @type {HTMLCanvasElement} */ (
        content().querySelector('[data-ra-energy-canvas]')
      );
      expect([Math.round(box(canvas).width) > 250, Math.round(box(canvas).height), canvas.width >= box(canvas).width], `${w}×${h}`).to.deep.equal([true, 180, true]); // prettier-ignore
      expect(canvas.getAttribute('aria-label')).to.equal('Energy histogram from 100 eV to 100 MeV, linear counts: α 11, e⁻ 20, γ 6'); // prettier-ignore
      expect(note()).to.equal('37 births in the window (α 11, e⁻ 20, γ 6). α illustrative');
      expect(list()).to.deep.equal(['³H endpoint 18.59 keV', 'e⁺e⁻ annihilation 511.0 keV · 6', '²¹⁰Po α 5.30 MeV · 6', '²⁹⁴Og α 11.71 MeV · 5 illustrative']); // prettier-ignore
      const tag = /** @type {HTMLElement} */ (content().querySelector('[data-ra-lines] .illustrative-tag[role="note"]')); // prettier-ignore
      expect(tag.getAttribute('aria-label')).to.contain('illustrative: ');
      expect(view().view.drawn.labels).to.include('²⁹⁴Og α 11.71 MeV ≈');
      // The toggles: 44 px, pressed while shown; α hidden leaves the list.
      const toggles = /** @type {HTMLElement[]} */ ([...content().querySelectorAll('[data-ra-kind], [data-ra-axis]')]); // prettier-ignore
      expect(toggles.map((b) => b.getAttribute('aria-label'))).to.deep.equal(['Show α particles', 'Show electrons', 'Show positrons', 'Show photons', 'Show neutrons', 'Show protons', 'Linear count axis', 'Log count axis']); // prettier-ignore
      for (const b of toggles) {
        b.scrollIntoView({ block: 'nearest' });
        const r = box(b);
        expect([r.width >= 44, r.height >= 44, r.left >= 0 && r.right <= innerWidth], `${b.getAttribute('aria-label')} at ${w}×${h}`).to.deep.equal([true, true, true]); // prettier-ignore
      }
      $('[data-ra-kind="3"]').click();
      expect([$('[data-ra-kind="3"]').getAttribute('aria-pressed'), list()]).to.deep.equal(['false', ['³H endpoint 18.59 keV', 'e⁺e⁻ annihilation 511.0 keV · 6']]); // prettier-ignore
      $('[data-ra-kind="3"]').click();
      $('[data-ra-axis="log"]').click();
      expect([$('[data-ra-axis="log"]').getAttribute('aria-pressed'), $('[data-ra-axis="linear"]').getAttribute('aria-pressed'), view().view.drawn.top]).to.deep.equal(['true', 'false', 10]); // prettier-ignore
      expect(canvas.getAttribute('aria-label')).to.contain('logarithmic counts');
      await leave();
    }
  });

  it('holds its counts while frozen, slides the 10 s window on a Snapshot, and counts since the panel opened', async function () {
    this.timeout(20000);
    for (const [w, h] of TABLETS) {
      const { root } = await page(w, h);
      item(root, 'analysis').click();
      await settle();
      notifyTrackDelivery(/** @type {any} */ (delivery(20, { po: 6 })));
      await drawn();
      expect(note()).to.equal('6 births in the window (α 6).');
      $('[data-ra-freeze]').click();
      notifyTrackDelivery(/** @type {any} */ (delivery(400, { ann: 6 })));
      await drawn();
      expect([note(), list()], `${w}×${h}: frozen`).to.deep.equal(['6 births in the window (α 6).', ['²¹⁰Po α 5.30 MeV · 6']]); // prettier-ignore
      $('[data-ra-freeze]').click();
      await drawn();
      expect(note()).to.equal('12 births in the window (α 6, γ 6).');
      // No delivery: a Snapshot at frame 700 moves the 10 s window past frame 20.
      Object.assign(bridge, { lastEpoch: 1 });
      SimState.simFrame = 700;
      notifySnapshot();
      await drawn();
      expect(note()).to.equal('6 births in the window (γ 6).');
      $('[data-ra-window="open"]').click();
      await drawn();
      expect(note(), 'since the panel opened').to.equal('12 births in the window (α 6, γ 6).');
      Object.assign(bridge, { lastEpoch: -1 });
      SimState.simFrame = 0;
      await leave();
    }
  });
});
