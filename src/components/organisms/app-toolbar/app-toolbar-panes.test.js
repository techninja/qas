/**
 * Browser tests for the Panels_Menu (task 29.3; Req 40.4–40.7, 3.14–3.16,
 * 17): the shipped #panelLayer and a toolbar holding the page's
 * `data-tb-popover="panes"` content, bound as the page binds them. The
 * Toolbar item shows only while a panel is closed (44 px, named, after the
 * Hide_All_Toggle, in the "more" menu on a 768 px tablet); the menu lists
 * every panel and reopens a closed one as a shown `window`; a keyboard close
 * hands focus to the item; `H` and the Hide_All_Toggle still hide and show
 * the panels, a closed panel stays closed after the unhide, and a reopen
 * shows its panel at once; a closed docked panel leaves the Fit_Rect.
 */
import { expect } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import {
  DEFAULT_PANELS,
  bindPanels,
  panelsHidden,
  toggleAllPanels,
} from '#pages/sandbox/sandboxPanels.js';
import { bindToolbar, syncToolbar } from '#pages/sandbox/sandboxEventsToolbar.js';
import { DOCK_ATTRS, dockedRects } from '#pages/sandbox/sandboxFieldFit.js';
import { loadStyles } from '#molecules/floating-panel/floatingPanelTestKit.js';
import { item, keysIn, mount, setWidth, settle, setup, unmount } from './appToolbarTestKit.js';

const clear = () => DEFAULT_PANELS.forEach((id) => localStorage.removeItem(`ui.panel.${id}`));
const box = (el) => el.getBoundingClientRect();
let el, root, layer;
const panel = (id) => layer.querySelector(`floating-panel[panel-id="${id}"]`);
const shown = (p) => p.querySelector('[data-fp-root]').getClientRects().length > 0;
const paneItem = () => item(root, 'panes');
const entries = () => [...root.querySelectorAll('[data-tb-panes] [data-panel-entry]')];
const close = async (id) => (panel(id).querySelector('[data-fp-close]').click(), settle());

before(async () => {
  await setup();
  await loadStyles(['../../atoms/app-icon/app-icon.css']);
  clear();
  ({ el, root } = await mount({ content: '<div data-tb-popover="panes"></div>' }));
  const html = await (await fetch('/src/index.html')).text();
  const shipped = new DOMParser().parseFromString(html, 'text/html').getElementById('panelLayer');
  layer = document.importNode(shipped, true);
  layer.style.cssText = 'position:fixed;inset:0 auto auto 0;width:1280px;height:700px';
  document.body.append(layer);
  await settle();
  bindPanels(layer);
  expect(bindToolbar()).to.equal(true);
  await settle();
});
after(async () => {
  layer.remove();
  clear();
  await unmount();
});

describe('Panels_Menu', () => {
  beforeEach(async () => {
    if (panelsHidden()) toggleAllPanels();
    for (const p of layer.querySelectorAll(':scope > floating-panel'))
      Object.assign(p, { closed: false, state: 'bar' });
    clear();
    syncToolbar(el);
    await settle();
  });

  it('shows its Toolbar item only while a panel is closed: 44 px, named, after Hide all panels', async () => {
    expect(paneItem(), 'no closed panel, no item').to.be.null;
    await close('inspector');
    const b = paneItem();
    const attrs = ['aria-label', 'aria-controls', 'aria-expanded'].map((a) => b.getAttribute(a));
    expect(attrs).to.deep.equal(['Panels menu: reopen a closed panel', 'toolbarPanes', 'false']);
    // 1600 px: the whole row fits (1440 px until the Radiation group, subatomic task 3.13; at
    // 1280 px the Hide_All_Toggle and the item, ranked right after it, overflow).
    await setWidth(el, 1600, 900);
    expect(Math.min(box(b).width, box(b).height)).to.be.at.least(44);
    const row = keysIn(root.querySelector('.tb-tools'));
    expect(
      [row[row.indexOf('panels') + 1], el.overflow.includes('panes')],
      'on the 1600 px row',
    ).to.deep.equal(['panes', false]);
    await setWidth(el, 1280, 800);
  });

  it('lists every panel and reopens a closed one as a shown window', async () => {
    await close('inspector');
    paneItem().click();
    await settle();
    const pop = root.querySelector('[data-tb-panes]');
    expect([el.popover, pop.hidden, paneItem().getAttribute('aria-expanded')]).to.deep.equal([
      'panes',
      false,
      'true',
    ]);
    const list = entries().map((e) => [
      e.getAttribute('aria-label'),
      e.getAttribute('aria-pressed'),
    ]);
    expect(list).to.deep.equal([
      ['Inspector', 'false'],
      ['Species', 'true'],
      ['Reaction log', 'true'],
      ['Energy', 'true'],
    ]);
    expect(
      entries().map((e) => e.querySelector('app-icon').name),
      "each entry shows its panel's glyph",
    ).to.deep.equal(['panel-inspector', 'panel-species', 'panel-reactions', 'panel-energy']);
    for (const e of entries()) {
      expect(Math.min(box(e).width, box(e).height), e.getAttribute('aria-label')).to.be.at.least(
        44,
      );
      expect(box(e.querySelector('.tb-text')).width, 'the label shows').to.be.above(0);
    }
    entries()[0].click();
    await settle();
    const insp = panel('inspector');
    expect([insp.closed, insp.state, shown(insp), el.popover, paneItem()]).to.deep.equal([
      false,
      'window',
      true,
      '',
      null,
    ]);
    expect(JSON.parse(localStorage.getItem('ui.panel.inspector'))).to.not.have.property('closed');
  });

  it('closes from the keyboard and from the menu, handing focus to the item', async () => {
    // On the row: at 1280 px the item sits in "more" since the Radiation group (subatomic 3.13).
    await setWidth(el, 1600, 900);
    panel('energy').querySelector('[data-fp-close]').focus();
    await sendKeys({ press: 'Enter' });
    await settle();
    expect([panel('energy').closed, document.activeElement]).to.deep.equal([true, paneItem()]);
    await sendKeys({ press: 'Enter' });
    await settle();
    expect(el.popover, 'Enter opens the menu').to.equal('panes');
    entries()[1].focus();
    await sendKeys({ press: 'Enter' });
    await settle();
    expect([panel('species').closed, el.popover, document.activeElement]).to.deep.equal([
      true,
      '',
      paneItem(),
    ]);
    await setWidth(el, 1280, 800);
  });

  it('keeps H and the Hide_All_Toggle working; a closed panel stays closed, a reopen shows at once', async () => {
    await close('energy');
    const others = ['inspector', 'species', 'reaction-log'].map(panel);
    await sendKeys({ press: 'h' });
    await settle();
    expect([panelsHidden(), el.panelsHidden, others.some(shown)]).to.deep.equal([
      true,
      true,
      false,
    ]);
    await sendKeys({ press: 'h' });
    await settle();
    expect([
      panelsHidden(),
      others.every(shown),
      shown(panel('energy')),
      panel('energy').closed,
    ]).to.deep.equal([false, true, false, true]);
    item(root, 'panels').click();
    await settle();
    expect([panelsHidden(), others.some(shown)]).to.deep.equal([true, false]);
    paneItem().click();
    await settle();
    entries()[3].click();
    await settle();
    expect([
      shown(panel('energy')),
      panel('energy').state,
      others.some(shown),
      panelsHidden(),
    ]).to.deep.equal([true, 'window', false, true]);
    item(root, 'panels').click();
    await settle();
    expect([panelsHidden(), others.every(shown), shown(panel('energy'))]).to.deep.equal([
      false,
      true,
      true,
    ]);
  });

  it('takes a closed docked panel out of the Fit_Rect (the refit sees `closed`)', async () => {
    const canvas = {
      width: 1280,
      height: 700,
      getBoundingClientRect: () => new DOMRect(0, 0, 1280, 700),
    };
    panel('species').querySelector('[data-fp-to="docked"]').click();
    await settle();
    expect(dockedRects(canvas, document)).to.have.length(1);
    await close('species');
    expect([DOCK_ATTRS.includes('closed'), panel('species').hasAttribute('closed')]).to.deep.equal([
      true,
      true,
    ]);
    expect(dockedRects(canvas, document)).to.have.length(0);
  });

  it('sits in the "more" menu after Hide all panels on a 768 px tablet, leaving the row as it was', async () => {
    await setWidth(el, 768);
    const row = keysIn(root.querySelector('.tb-tools'));
    await close('reaction-log');
    const over = el.overflow.split(' ');
    expect([
      over[over.indexOf('panels') + 1],
      keysIn(root.querySelector('.tb-tools')),
    ]).to.deep.equal(['panes', row]);
    root.querySelector('[data-tb-more-btn]').click();
    await settle();
    paneItem().click();
    await settle();
    const p = box(root.querySelector('[data-tb-panes]'));
    expect([el.popover, entries().length, p.left >= 0 && p.right <= 768]).to.deep.equal([
      'panes',
      4,
      true,
    ]);
    entries()[2].click();
    await settle();
    const more = () => keysIn(root.querySelector('[data-tb-more]'));
    expect(
      [panel('reaction-log').closed, more().includes('panes')],
      'the last reopen takes the item out of More',
    ).to.deep.equal([false, false]);
    await close('reaction-log');
    expect(
      more().filter((k) => k === 'panes'),
      'one item when it comes back',
    ).to.have.length(1);
    await setWidth(el, 1280, 800);
  });
});
