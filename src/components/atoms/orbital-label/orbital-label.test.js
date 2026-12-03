/**
 * Browser tests for <orbital-label> (canvas-first-ui tasks 15.1, 21.3 and
 * 21.4, Req 21.5, 30.19, 30.23): the corner tag says the clouds are
 * illustrative, names the Cloud_Mode ("Orbitals: illustrative (classical
 * kernel)" by default, "Electron density: illustrative (classical kernel)"
 * in Density_Mode), and gives the reason as its accessible name.
 */
import { expect } from '@open-wc/testing';
import { LABEL_DETAIL, LABEL_DETAILS, LABEL_TEXT, LABEL_TEXTS } from './orbital-label.js';

const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));

describe('orbital-label', () => {
  /** @type {HTMLElement | null} */
  let el = null;
  afterEach(() => el?.remove());

  it('shows the illustrative label with its reason as the accessible name', async () => {
    el = document.createElement('orbital-label');
    document.body.append(el);
    await frame();
    const tag = /** @type {HTMLElement} */ (el.querySelector('.orbital-label'));
    expect(tag.textContent?.trim()).to.equal(LABEL_TEXT);
    expect(LABEL_TEXT).to.equal('Orbitals: illustrative (classical kernel)');
    expect(tag.textContent).to.match(/illustrative/i);
    expect(tag.getAttribute('role')).to.equal('note');
    expect(tag.getAttribute('aria-label')).to.contain(LABEL_DETAIL);
    for (const d of Object.values(LABEL_DETAILS))
      expect(d)
        .to.match(/classical/)
        .and.to.match(/no electrons/);
  });

  it('names the Cloud_Mode it is given', async () => {
    el = document.createElement('orbital-label');
    document.body.append(el);
    await frame();
    /** @type {any} */ (el).mode = 'density';
    await frame();
    const tag = /** @type {HTMLElement} */ (el.querySelector('.orbital-label'));
    expect(LABEL_TEXTS.density).to.equal('Electron density: illustrative (classical kernel)');
    expect(tag.textContent?.trim()).to.equal(LABEL_TEXTS.density);
    expect(tag.getAttribute('aria-label')).to.contain(LABEL_DETAILS.density);
    /** @type {any} */ (el).mode = 'orbitals';
    await frame();
    expect(el.querySelector('.orbital-label')?.textContent?.trim()).to.equal(LABEL_TEXTS.orbitals);
  });
});
