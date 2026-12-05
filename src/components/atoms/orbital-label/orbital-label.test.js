/**
 * Browser tests for <orbital-label> (canvas-first-ui tasks 15.1, 21.3,
 * 21.4 and 23.5, Req 21.5, 30.19, 30.23, 31.26): the corner tag says the
 * clouds are illustrative, names the Cloud_Mode ("Orbitals + density:
 * illustrative (classical kernel)" in Combined_Mode, the default since task
 * 23.5; "Orbitals: …" and "Electron density: …" in the other two), and
 * gives the reason as its accessible name; since task 23.2 its tooltip also
 * states the display mapping (Req 31.11); since task 25.1 the textbook
 * Lobe_Style names the textbook shape and says how it differs (Req 32.8).
 */
import { expect } from '@open-wc/testing';
import { LABEL_DETAIL, LABEL_DETAILS, LABEL_TEXT, LABEL_TEXTS } from './orbital-label.js';
import { DISPLAY_NOTES, TEXTBOOK_NOTE, TEXTBOOK_TEXTS, labelOf } from './orbital-label.js';
import { DISPLAY } from '#sim/splat/splatDisplay.js';
import { LOBE_STYLE } from '#sim/splat/splatLobeStyle.js';
import { BACKDROP } from '#sim/splat/splatBackdrop.js';

const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));
const MODES = /** @type {const} */ (['density', 'orbitals', 'combined']);

describe('orbital-label', () => {
  /** @type {HTMLElement | null} */
  let el = null;
  afterEach(() => el?.remove());

  it('shows the illustrative label with its reason as the accessible name, Combined by default', async () => {
    el = document.createElement('orbital-label');
    document.body.append(el);
    await frame();
    const tag = /** @type {HTMLElement} */ (el.querySelector('.orbital-label'));
    expect(tag.textContent?.trim()).to.equal(LABEL_TEXT);
    expect(LABEL_TEXT).to.equal('Orbitals + density: illustrative (classical kernel)');
    expect(LABEL_TEXT).to.equal(LABEL_TEXTS.combined);
    expect(tag.textContent).to.match(/illustrative/i);
    expect(tag.getAttribute('role')).to.equal('note');
    expect(tag.getAttribute('aria-label')).to.contain(LABEL_DETAIL);
    for (const d of Object.values(LABEL_DETAILS))
      expect(d)
        .to.match(/classical/)
        .and.to.match(/no electrons/);
  });

  it('names the Cloud_Mode it is given; an unknown one is the default', async () => {
    el = document.createElement('orbital-label');
    document.body.append(el);
    await frame();
    /** @type {any} */ (el).mode = 'density';
    await frame();
    const tag = /** @type {HTMLElement} */ (el.querySelector('.orbital-label'));
    expect(LABEL_TEXTS.density).to.equal('Electron density: illustrative (classical kernel)');
    expect(tag.textContent?.trim()).to.equal(LABEL_TEXTS.density);
    expect(tag.getAttribute('aria-label')).to.contain(LABEL_DETAILS.density);
    const text = () => el?.querySelector('.orbital-label')?.textContent?.trim();
    /** @type {any} */ (el).mode = 'orbitals';
    await frame();
    expect(text()).to.equal('Orbitals: illustrative (classical kernel)');
    /** @type {any} */ (el).mode = 'blobs';
    await frame();
    expect(text()).to.equal(LABEL_TEXTS.combined);
  });

  it('states the display mapping in its tooltip, from the mapping’s own numbers (Req 31.11)', async () => {
    el = document.createElement('orbital-label');
    document.body.append(el);
    for (const mode of MODES) {
      /** @type {any} */ (el).mode = mode;
      await frame();
      const tag = /** @type {HTMLElement} */ (el.querySelector('.orbital-label'));
      expect(tag.title).to.equal(LABEL_DETAILS[mode]);
      expect(tag.title).to.contain(DISPLAY_NOTES[mode]);
      expect(tag.getAttribute('aria-label')).to.contain(DISPLAY_NOTES[mode]);
    }
    expect(DISPLAY_NOTES.density)
      .to.contain(`${Math.round(100 * DISPLAY.edge)} %`)
      .and.to.contain(`${Math.round(100 * DISPLAY.floor)} %`)
      .and.to.match(/own peak/)
      .and.to.match(/brightness/);
    expect(DISPLAY_NOTES.orbitals).to.contain(`${Math.round(100 * LOBE_STYLE.iso)} %`);
    expect(DISPLAY_NOTES.combined)
      .to.contain(`${Math.round(100 * BACKDROP.alpha)} % opacity`)
      .and.to.contain(`${Math.round(100 * LOBE_STYLE.iso)} %`);
    expect(LABEL_DETAILS.combined)
      .to.match(/backdrop/)
      .and.to.match(/lobes/);
  });

  it('names the textbook shape in Orbitals and Combined, and leaves Density alone (Req 32.8, 32.9)', async () => {
    el = document.createElement('orbital-label');
    document.body.append(el);
    const tag = () => /** @type {HTMLElement} */ (el?.querySelector('.orbital-label'));
    /** @type {any} */ (el).lobeStyle = 'textbook';
    for (const mode of MODES) {
      /** @type {any} */ (el).mode = mode;
      await frame();
      const { text, detail } = labelOf(mode, 'textbook');
      expect(tag().textContent?.trim()).to.equal(text);
      expect(tag().title).to.equal(detail);
      expect(tag().getAttribute('aria-label')).to.equal(`${text}. ${detail}`);
      const faithful = [LABEL_TEXTS[mode], LABEL_DETAILS[mode]];
      if (mode === 'density') expect([text, detail]).to.deep.equal(faithful);
      else expect(detail).to.contain(TEXTBOOK_NOTE);
    }
    expect(TEXTBOOK_TEXTS.orbitals).to.equal('Orbitals (textbook shape): illustrative');
    expect(TEXTBOOK_TEXTS.combined).to.equal('Orbitals (textbook shape) + density: illustrative');
    expect(TEXTBOOK_NOTE)
      .to.match(/⟨r⟩/)
      .and.to.match(/faithful/i)
      .and.to.match(/egg/);
    /** @type {any} */ (el).lobeStyle = 'nonsense';
    /** @type {any} */ (el).mode = 'orbitals';
    await frame();
    expect(tag().textContent?.trim()).to.equal(LABEL_TEXTS.orbitals, 'unknown: the faithful label');
  });
});
