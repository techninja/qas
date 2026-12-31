/**
 * Browser tests for the Brand_Button and the About_Sheet (task 29.2; Req 39,
 * 17): the sandbox page (the real index.html, laid out with its Tailwind)
 * has no header and the canvas takes the full viewport height; the
 * Brand_Button leads the row as a named 44 px button, stays on a 768 px row,
 * and leads the "more" menu on a phone; a tap, Enter, or Space toggles the
 * About_Sheet holding the page's content, and the close button, Escape, or
 * an outside press closes it; and the readouts keep their ids, which
 * `uiReadouts.js` writes inside the sheet.
 * **Validates: Requirements 39.1, 39.2, 39.3, 39.4, 39.5**
 */
import { expect } from '@open-wc/testing';
import { sendKeys, sendMouse } from '@web/test-runner-commands';
import SimState from '#store/SimState.js';
import { updateMacroscopicReadouts } from '#sim/uiReadouts.js';
import { ABOUT_ID } from './appToolbarBrand.js';
import * as K from './appToolbarTestKit.js';

const { LAYER, item, keysIn, mount, mountAt, setWidth, settle } = K;

const READOUTS = ['readoutPh', 'readoutPhLabel', 'readoutEnergy', 'readoutDeltaH'];
const box = (/** @type {Element} */ el) => el.getBoundingClientRect();
/** @param {Element} el */
const centre = (el) => [
  Math.round(box(el).x + box(el).width / 2),
  Math.round(box(el).y + box(el).height / 2),
];
/** @param {Element} el */
const tap = async (el) => (await sendMouse({ type: 'click', position: centre(el) }), settle());
const indexHtml = async () => (await fetch('/src/index.html')).text();

/**
 * index.html in an iframe of `width` × `height`, laid out by its own Tailwind and
 * stylesheets, with every other script (the sim, the live reload, the Startup_Loader
 * controller) left out. With no boot to set it, `<html data-ready>` (Page_Ready, task 36.1)
 * is set in the markup, so the shell shows as after a boot.
 */
async function shellFrame(width, height) {
  const src = (await indexHtml())
    .replace(/<html\b/, '<html data-ready')
    .replace(/<script\b(?![^>]*tailwind)[^>]*>[\s\S]*?<\/script>/g, '')
    .replace(/<link[^>]+fonts\.(googleapis|gstatic)[^>]*>/g, '')
    .replace(/(src|href)="\/(vendor|styles)\//g, '$1="/src/$2/');
  const f = Object.assign(document.createElement('iframe'), { srcdoc: src });
  f.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px;border:0`;
  document.body.append(f);
  await new Promise((r) => f.addEventListener('load', r, { once: true }));
  const doc = /** @type {Document} */ (f.contentDocument);
  for (let i = 0; i < 100 && getComputedStyle(doc.getElementById('appShell')).flexGrow !== '1'; i++)
    await new Promise((r) => setTimeout(r, 20)); // Tailwind writes its styles after load
  return { f, doc };
}

describe('app-toolbar Brand_Button and About_Sheet', () => {
  /** The page's About_Sheet content, the toolbar child it is in index.html. */
  let about = '';
  before(async () => {
    await K.setup();
    const doc = new DOMParser().parseFromString(await indexHtml(), 'text/html');
    about = doc.querySelector('app-toolbar > [data-tb-popover="brand"]')?.outerHTML ?? '';
  });
  afterEach(K.unmount);

  it('the sandbox has no header: the canvas takes the full viewport height (Req 39.1, 39.3)', async () => {
    const { f, doc } = await shellFrame(768, 1024);
    try {
      const header = doc.getElementById('appHeader');
      expect(!header || header.hidden, '#appHeader collapsed').to.equal(true);
      expect(doc.querySelector('body > header')).to.equal(null);
      for (const id of ['appShell', 'canvasContainer', 'simCanvas']) {
        const r = box(/** @type {Element} */ (doc.getElementById(id)));
        expect([r.top, r.left, r.width, r.height], id).to.deep.equal([0, 0, 768, 1024]);
      }
      const h1 = /** @type {HTMLElement} */ (doc.querySelector('h1'));
      expect([h1.textContent, box(h1).width <= 1], 'the heading stays, for AT').to.deep.equal([
        'PsiLab — Interactive Chemistry & Physics',
        true,
      ]);
    } finally {
      f.remove();
    }
  });

  it('leads the row as a named 44 px button and leads the "more" menu on a phone', async () => {
    const { el, root } = await mountAt(768);
    const b = item(root, 'brand');
    expect(keysIn(root.querySelector('.tb-tools'))[0]).to.equal('brand');
    expect(el.overflow.split(' '), 'on the tablet row').to.not.include('brand');
    expect([b.getAttribute('aria-label'), b.getAttribute('aria-controls')]).to.deep.equal([
      'About PsiLab',
      ABOUT_ID,
    ]);
    expect(Math.min(box(b).width, box(b).height)).to.be.at.least(44);
    expect([
      b.querySelector('.tb-brand-img')?.alt ?? b.querySelector('.tb-brand-img') !== null,
      b.querySelector('app-icon').name,
    ]).to.deep.equal([true, 'brand']);
    expect(root.querySelector('.tb-ctx[data-ctx="explore"]').hasAttribute('data-sep')).to.equal(
      true,
    );
    await setWidth(el, 390, 844);
    expect(keysIn(root.querySelector('[data-tb-more]'))[0]).to.equal('brand');
  });

  it('opens and closes the About_Sheet by tap, with the page content in it (Req 39.2, 39.4)', async () => {
    const { el, root } = await mount({ content: about });
    const b = item(root, 'brand');
    const sheet = /** @type {HTMLElement} */ (root.querySelector(`#${ABOUT_ID}`));
    const state = () => [sheet.hidden, b.getAttribute('aria-expanded'), el.popover];
    expect(sheet.querySelector('[data-tb-about-body] > #aboutSheet'), 'adopted').to.exist;
    expect(state()).to.deep.equal([true, 'false', '']);
    await tap(b);
    expect(state()).to.deep.equal([false, 'true', 'brand']);
    const s = box(sheet);
    expect(s.top, 'under the bar').to.be.at.least(box(root).bottom);
    expect(s.left >= 0 && s.right <= LAYER.width, 'inside the mount').to.equal(true);
    expect(sheet.textContent).to.contain('PsiLab').and.contain('Born rule');
    expect(box(/** @type {Element} */ (sheet.querySelector('#readoutPh'))).height).to.be.above(0);
    await tap(b);
    expect(state(), 'a second tap closes it').to.deep.equal([true, 'false', '']);
    await tap(b);
    const x = /** @type {HTMLElement} */ (sheet.querySelector('[data-tb-about-close]'));
    expect([
      x.getAttribute('aria-label'),
      Math.min(box(x).width, box(x).height) >= 44,
    ]).to.deep.equal(['Close About', true]);
    await tap(x);
    expect([...state(), document.activeElement === b], 'closed, focus back').to.deep.equal([
      true,
      'false',
      '',
      true,
    ]);
    await tap(b);
    await sendMouse({ type: 'click', position: [LAYER.width / 2, LAYER.height - 20] });
    await settle();
    expect(state(), 'an outside press closes it').to.deep.equal([true, 'false', '']);
  });

  it('opens and closes the About_Sheet from the keyboard (Req 39.5, 17.2)', async () => {
    const { root } = await mount({ content: about });
    const b = item(root, 'brand');
    const sheet = /** @type {HTMLElement} */ (root.querySelector(`#${ABOUT_ID}`));
    b.focus();
    await sendKeys({ press: 'Enter' });
    await settle();
    expect([sheet.hidden, b.getAttribute('aria-expanded')]).to.deep.equal([false, 'true']);
    await sendKeys({ press: 'Tab' });
    const x = sheet.querySelector('[data-tb-about-close]');
    expect(document.activeElement, 'Tab reaches the close button').to.equal(x);
    await sendKeys({ press: 'Escape' });
    await settle();
    expect([sheet.hidden, document.activeElement]).to.deep.equal([true, b]);
    await sendKeys({ press: 'Space' });
    await settle();
    expect(sheet.hidden, 'Space opens it').to.equal(false);
    await sendKeys({ press: 'Space' });
    await settle();
    expect(sheet.hidden, 'and closes it').to.equal(true);
    await sendKeys({ press: 'Enter' });
    await settle();
    /** @type {HTMLElement} */ (sheet.querySelector('[data-tb-about-close]')).focus();
    await sendKeys({ press: 'Enter' });
    await settle();
    expect([sheet.hidden, document.activeElement], 'Enter on close').to.deep.equal([true, b]);
  });

  it('keeps the readout ids, which uiReadouts.js writes inside the sheet (Req 39.4)', async () => {
    const { root } = await mount({ content: about });
    const sheet = /** @type {HTMLElement} */ (root.querySelector(`#${ABOUT_ID}`));
    for (const id of READOUTS)
      expect(sheet.querySelector(`#${id}`), id).to.equal(document.getElementById(id));
    const saved = { atoms: SimState.atoms, bonds: SimState.bonds, lastDeltaH: SimState.lastDeltaH };
    try {
      const ion = (/** @type {number} */ id) => ({ id, symbol: 'H', charge: 1 });
      Object.assign(SimState, {
        atoms: [ion(1), ion(2), ion(3)],
        bonds: [{ De: 432 }],
        lastDeltaH: -12.5,
      });
      updateMacroscopicReadouts();
      const text = (/** @type {string} */ id) => document.getElementById(id)?.textContent;
      expect(READOUTS.map(text)).to.deep.equal([
        '1.78',
        'Acidic (H₃O⁺/H⁺)',
        '-432.0 kJ/mol',
        '-12.5 kJ/mol',
      ]);
      expect(document.getElementById('readoutPh').className).to.contain('text-rose-400');
    } finally {
      Object.assign(SimState, saved);
    }
  });
});
