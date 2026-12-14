/**
 * The Photon_Ray section of the source palette in the bound toolbar
 * (subatomic-expansion task 3.29; Req 35.2, 35.3, 35.5, 35.6, 18.2): under
 * the sources, two named 44 px toggles, "Rays" pressed and "Wave" (not to
 * scale) not, in one roving row; a tap flips the option in `SimState.view`
 * and its `aria-pressed` and leaves the palette open; the legend names the
 * five bands with their ranges, only the visible one in true colour; the help
 * says energy and wavelength are one property (E = hc/λ) and brightness is
 * the number of photons; the γ source takes its photon's palette colour.
 * **Validates: Requirements 35.2, 35.3, 35.5, 35.6, 18.2**
 */
import { expect } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import SimState from '#store/SimState.js';
import { bindToolbar } from '#pages/sandbox/sandboxEventsToolbar.js';
import { GAMMA_COLOR, bindSourcePalette } from '#pages/sandbox/sandboxFieldRadiationPalette.js';
import { RAY_HELP } from '#pages/sandbox/sandboxFieldRadiationRays.js';
import { photonCss } from '#sim/particlePalette.js';
import * as src from '#pages/sandbox/sandboxFieldRadiationSource.js';
import { item, mount, settle, setup, unmount } from './appToolbarTestKit.js';

const CONTENT = '<div id="sourcePalette" data-tb-popover="source"></div>';
let el, root;
const palette = () => /** @type {HTMLElement} */ (root.querySelector('[data-tb-source]'));
const opts = () => /** @type {HTMLElement[]} */ ([...palette().querySelectorAll('[data-ray-option]')]); // prettier-ignore
const pressed = () => opts().map((b) => b.getAttribute('aria-pressed'));

describe('app-toolbar source palette: the Photon_Ray options, legend and help', () => {
  before(setup);
  beforeEach(async () => {
    SimState.view = { mode: 'ortho', locality: 1 };
    src.clearSources(document);
    ({ el, root } = await mount({ content: CONTENT }));
    expect(bindToolbar()).to.equal(true);
    bindSourcePalette(document);
    await settle();
    item(root, 'source').click();
    await settle();
  });
  afterEach(async () => {
    SimState.view = { mode: 'ortho', locality: 1 };
    await unmount();
  });

  it('two named 44 px toggles under the sources: Rays on, Wave (not to scale) off', async () => {
    expect(palette().hidden).to.equal(false);
    const [rays, wave] = opts();
    expect([rays.textContent, wave.textContent]).to.deep.equal(['Rays', 'Wavenot to scale']);
    expect(wave.getAttribute('aria-label')).to.match(/not to scale$/);
    expect(pressed()).to.deep.equal(['true', 'false']);
    for (const b of opts()) {
      const r = b.getBoundingClientRect();
      expect(Math.min(r.width, r.height), b.getAttribute('aria-label')).to.be.at.least(44);
    }
    const stop = palette().querySelector('[data-source-stop]');
    expect(stop?.compareDocumentPosition(rays) & Node.DOCUMENT_POSITION_FOLLOWING).to.not.equal(0);
    expect([rays.tabIndex, wave.tabIndex]).to.deep.equal([0, -1], 'one roving tab stop');
  });

  it('a tap flips the option and keeps the palette open; arrows rove', async () => {
    const [rays, wave] = opts();
    wave.click();
    await settle();
    expect([SimState.view.raySquiggle, pressed(), el.popover]).to.deep.equal([true, ['true', 'true'], 'source']); // prettier-ignore
    rays.click();
    await settle();
    expect([SimState.view.photonRays, pressed()[0], palette().hidden]).to.deep.equal([false, 'false', false]); // prettier-ignore
    rays.focus();
    await sendKeys({ press: 'ArrowRight' });
    expect(document.activeElement).to.equal(wave);
    await sendKeys({ press: 'Enter' });
    await settle();
    expect(SimState.view.raySquiggle).to.equal(false);
  });

  it('the legend: five bands with their ranges, the visible one in true colour; and the help', () => {
    const rows = [...palette().querySelectorAll('.tb-ray-legend li')].map((li) => li.textContent);
    expect(rows.map((t) => t.split(' ')[0])).to.deep.equal(['Infrared', 'Visible', 'Ultraviolet', 'X-ray', 'Gamma']); // prettier-ignore
    expect(rows[1]).to.equal('Visible 1.65–3.26 eV (750–380 nm) · true colour');
    expect(rows[3]).to.equal('X-ray 124 eV–100 keV · stand-in, double line');
    expect(rows.filter((t) => t.includes('stand-in')).length).to.equal(4);
    const sw = /** @type {HTMLElement} */ (
      palette().querySelector('.tb-ray-sw[data-style="double"]')
    );
    expect(getComputedStyle(sw).backgroundImage).to.match(/^linear-gradient/);
    const help = [...palette().querySelectorAll('[role="note"]')].map((n) => n.textContent);
    expect(help[0], 'the sources’ Illustrative note stays first').to.match(/^Illustrative/);
    expect(help.at(-1), 'the ray help last, after the Neutron_Source notes (task 3.32)').to.equal(RAY_HELP); // prettier-ignore
    expect(RAY_HELP).to.match(/energy and wavelength are one property: E\s=\shc\/λ\s≈\s1239\.84\seV·nm\s÷\sλ/); // prettier-ignore
    expect(RAY_HELP).to.include('Brighter rays mean more photons');
    expect(RAY_HELP).to.include('stand-in palette: real ones are invisible');
    expect(RAY_HELP).to.include('cloud chamber view hides the rays');
  });

  it('the γ source takes its 661.657 keV photon’s palette colour', () => {
    expect(GAMMA_COLOR).to.equal(photonCss(661657));
    const g = /** @type {HTMLElement} */ (palette().querySelector('[data-source-kind="gamma"]'));
    expect(g.style.getPropertyValue('--el-color')).to.equal(GAMMA_COLOR);
  });
});
