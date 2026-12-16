/**
 * Browser tests for the Developer_Drawer with the toolbar that opens it
 * (canvas-first-ui task 9.6; Req 15.3, 15.4, 17): closed by default, opened
 * and closed by the toolbar's developer button through the page binding,
 * Escape and the close button return focus to that button, the open state
 * persists as `ui.drawer`, 44 px targets, keyboard sections, reduced motion.
 */
import { expect } from '@open-wc/testing';
import { emulateMedia, sendKeys } from '@web/test-runner-commands';
import { bindToolbar } from '#pages/sandbox/sandboxEventsToolbar.js';
import { item, mountAt, settle, setup, unmount } from '../app-toolbar/appToolbarTestKit.js';
import './developer-drawer.js';

const ID = 'ddTest';
const stored = () => JSON.parse(localStorage.getItem('ui.drawer') ?? 'null');
/** @type {HTMLElement | null} */
let layer = null;

/** Mount a drawer, then a toolbar that names it, and bind them as the page does. */
async function mountBoth() {
  layer = document.createElement('div');
  layer.style.cssText = 'position:fixed;inset:0 auto auto 0;width:1200px;height:700px';
  layer.innerHTML = `<developer-drawer id="${ID}"></developer-drawer>`;
  document.body.append(layer);
  // 1600 px: the developer button is on the row (at 1280 px it moves into the Toolbar_Overflow
  // since Erase and Undo, task 30.2, where a closing drawer cannot focus it; at 1440 px since
  // the Radiation_Analysis toggle, subatomic task 13.17).
  const { el, root } = await mountAt(1600, { attrs: `drawer="${ID}"` }, 900);
  expect(bindToolbar()).to.equal(true);
  await settle();
  const drawer = /** @type {any} */ (layer.firstElementChild);
  return {
    drawer,
    tb: el,
    dev: item(root, 'developer'),
    panel: drawer.querySelector('[data-dd-root]'),
  };
}

describe('developer-drawer', () => {
  before(async () => {
    await setup();
    const link = Object.assign(document.createElement('link'), { rel: 'stylesheet' });
    link.href = new URL('./developer-drawer.css', import.meta.url).href;
    document.head.append(link);
    await new Promise((r) => (link.onload = r));
  });
  beforeEach(() => localStorage.removeItem('ui.drawer'));
  afterEach(async () => {
    layer?.remove();
    layer = null;
    localStorage.removeItem('ui.drawer');
    await unmount();
  });

  it('defaults to collapsed, with its controls hidden and nothing stored', async () => {
    const { drawer, dev, panel } = await mountBoth();
    expect([drawer.open, drawer.hasAttribute('open'), panel.hidden]).to.deep.equal([
      false,
      false,
      true,
    ]);
    expect(
      drawer.querySelector('physics-controls select[name="config"]').checkVisibility(),
    ).to.equal(false);
    expect([dev.getAttribute('aria-expanded'), dev.getAttribute('aria-controls')]).to.deep.equal([
      'false',
      ID,
    ]);
    expect(stored()).to.equal(null);
  });

  it('opens and closes from the toolbar developer button and persists the state', async () => {
    const { drawer, dev, panel } = await mountBoth();
    dev.click();
    await settle();
    expect([drawer.open, panel.checkVisibility(), dev.getAttribute('aria-expanded')]).to.deep.equal(
      [true, true, 'true'],
    );
    expect(document.activeElement, 'focus moves into the drawer').to.equal(panel);
    expect(stored()).to.deep.equal({ open: true });
    dev.click();
    await settle();
    expect([drawer.open, panel.hidden, dev.getAttribute('aria-expanded')]).to.deep.equal([
      false,
      true,
      'false',
    ]);
    expect(stored()).to.deep.equal({ open: false });
  });

  it('closes on Escape and on the close button, returning focus to the developer button', async () => {
    const { drawer, dev, panel } = await mountBoth();
    dev.click();
    await settle();
    drawer.querySelector('physics-controls select[name="view"]').focus();
    await sendKeys({ press: 'Escape' });
    await settle();
    expect([
      drawer.open,
      document.activeElement === dev,
      dev.getAttribute('aria-expanded'),
    ]).to.deep.equal([false, true, 'false']);
    dev.click();
    await settle();
    panel.querySelector('[data-dd-close]').focus();
    await sendKeys({ press: 'Enter' });
    await settle();
    expect([drawer.open, document.activeElement === dev, stored()]).to.deep.equal([
      false,
      true,
      { open: false },
    ]);
  });

  it('restores the persisted state on the next load, and falls back to closed on a corrupt record', async () => {
    localStorage.setItem('ui.drawer', JSON.stringify({ open: true }));
    let { drawer, panel } = await mountBoth();
    expect([drawer.open, panel.checkVisibility()]).to.deep.equal([true, true]);
    expect(document.activeElement, 'a restored drawer does not take focus').to.not.equal(panel);
    layer?.remove();
    await unmount();
    localStorage.setItem('ui.drawer', '{not json');
    ({ drawer, panel } = await mountBoth());
    expect([drawer.open, panel.hidden]).to.deep.equal([false, true]);
  });

  it('has 44 px targets, keyboard-operable sections, and no slide under reduced motion', async () => {
    const { drawer, dev, panel } = await mountBoth();
    dev.click();
    await settle();
    const targets = [
      ...panel.querySelectorAll(
        '[data-dd-close], summary, select, input[type="range"], app-button button',
      ),
      ...panel.querySelectorAll('label:has(> input[type="checkbox"])'),
    ];
    expect(targets.length).to.be.at.least(10);
    for (const t of targets) {
      const r = t.getBoundingClientRect();
      expect(r.height, `${t.localName} ${t.getAttribute('name') ?? ''}`).to.be.at.least(44);
    }
    expect(panel.querySelector('[data-dd-close]').getBoundingClientRect().width).to.be.at.least(44);
    expect(panel.querySelector('[data-dd-close]').getAttribute('aria-label')).to.equal(
      'Close the developer drawer',
    );
    const kernel = drawer.querySelector('[data-dd-section="kernel"]');
    kernel.querySelector('summary').focus();
    await sendKeys({ press: 'Enter' });
    expect(kernel.open, 'Enter collapses the section').to.equal(false);
    await sendKeys({ press: 'Space' });
    expect(kernel.open, 'Space expands it again').to.equal(true);
    const anim = () => getComputedStyle(panel).animationName;
    expect(anim()).to.equal('dd-slide-in');
    await emulateMedia({ reducedMotion: 'reduce' });
    try {
      expect(anim()).to.equal('none');
    } finally {
      await emulateMedia({ reducedMotion: 'no-preference' });
    }
  });
});
