/**
 * Browser tests for the Floating_Panel affordances (task 29.3; Req 40.1–40.4,
 * 40.7, 17.1, 17.2, 17.5): the Panel_Grip on the move handle; each
 * direct-transition button sets exactly its named Panel_State; the buttons
 * are 44 px, named, and keyboard-operable; close hides the panel, frees its
 * dock slot, persists `closed`, and a closed panel stays hidden after a
 * reload until reopened as a `window`. The Panels_Menu and the Hide_All
 * interplay: app-toolbar-panes.test.js.
 */
import { expect } from '@open-wc/testing';
import { resetMouse, sendKeys } from '@web/test-runner-commands';
import { directTargets } from '#utils/panelState.js';
import { reopenPanel } from './floatingPanelPlace.js';
import {
  $,
  LAYER,
  box,
  loadStyles,
  mount,
  root,
  settle,
  stored,
  unmount,
} from './floatingPanelTestKit.js';

const drawn = (el) => root(el).getClientRects().length > 0;
const names = (el) =>
  [...root(el).querySelectorAll('.fp-head button')].map((b) => b.getAttribute('aria-label'));

describe('floating-panel grip, direct transitions, and close', () => {
  before(() => loadStyles(['../../atoms/app-icon/app-icon.css']));
  afterEach(async () => {
    unmount();
    await resetMouse();
  });

  it('draws a visible Panel_Grip beside the icon on the 44 px move handle', async () => {
    const el = await mount('icon="panel-inspector" closable');
    const handle = $(el, '[data-fp-handle]');
    const grip = $(handle, '[data-fp-panel-grip]');
    const [h, g, i] = [handle, grip, $(handle, 'app-icon')].map(box);
    expect([h.width, h.height, handle.getAttribute('aria-label')]).to.deep.equal([
      44,
      44,
      'Move Inspector',
    ]);
    expect([g.width, g.height], 'a 2 x 3 dot grip').to.deep.equal([8, 15]);
    expect(
      g.left >= h.left && g.right <= i.left && i.right <= h.right,
      'grip, then icon, inside the handle',
    ).to.be.true;
    expect(getComputedStyle(grip).backgroundImage).to.match(/radial-gradient/);
    expect(grip.getAttribute('aria-hidden')).to.equal('true');
    expect(
      getComputedStyle($(el, '.fp-title')).cursor,
      'the whole header reads as draggable',
    ).to.equal('grab');
  });

  it('sets exactly the named Panel_State from each button, passing through no other', async () => {
    for (const from of ['bar', 'window', 'docked'])
      for (const to of directTargets(from)) {
        unmount(); // a fresh record for each start state
        const el = await mount(`state="${from}" closable`);
        const seen = [];
        el.addEventListener('statechange', (e) => seen.push(e.detail.state));
        $(el, `[data-fp-to="${to}"]`).click();
        await settle();
        expect([el.state, stored().state, seen], `${from} → ${to}`).to.deep.equal([to, to, [to]]);
        expect($(el, `[data-fp-to="${to}"]`), 'no button for the current state').to.be.null;
      }
  });

  it('keeps 44 px named buttons that work from the keyboard, handing focus to the way back', async () => {
    const el = await mount('closable');
    expect(names(el)).to.deep.equal([
      'Move Inspector',
      'Open Inspector',
      'Dock Inspector',
      'Close Inspector',
    ]);
    for (const b of root(el).querySelectorAll('.fp-head button')) {
      const r = box(b);
      expect(Math.min(r.width, r.height), b.getAttribute('aria-label')).to.be.at.least(44);
      expect(
        box(b.querySelector('.icon')).width,
        'a smaller glyph inside the target',
      ).to.be.at.most(20);
    }
    $(el, '[data-fp-to="window"]').focus();
    await sendKeys({ press: 'Enter' });
    await settle();
    expect([el.state, document.activeElement?.getAttribute('aria-label')]).to.deep.equal([
      'window',
      'Collapse Inspector',
    ]);
    $(el, '[data-fp-to="docked"]').focus();
    await sendKeys({ press: 'Space' });
    await settle();
    expect([el.state, document.activeElement?.getAttribute('aria-label')]).to.deep.equal([
      'docked',
      'Float Inspector',
    ]);
    let detail;
    el.addEventListener('close', (e) => (detail = e.detail));
    $(el, '[data-fp-close]').focus();
    await sendKeys({ press: 'Enter' });
    await settle();
    expect([el.closed, detail], 'a key press closes, and says so').to.deep.equal([
      true,
      { keyboard: true },
    ]);
  });

  it('closes to hidden, frees the dock slot, persists closed, and stays closed after a reload', async () => {
    const other = '<floating-panel label="Species" state="docked" dock="right"></floating-panel>';
    let el = await mount('state="docked" dock="right" closable', '<p>a</p>', other);
    const sib = el.nextElementSibling;
    expect(box(root(sib)).height, 'two docked panels share the column').to.equal(LAYER.height / 2);
    $(el, '[data-fp-close]').click();
    await settle();
    expect([el.closed, el.hasAttribute('closed'), drawn(el), stored().closed]).to.deep.equal([
      true,
      true,
      false,
      true,
    ]);
    expect(box(root(sib)).height, 'the other takes the whole column').to.equal(LAYER.height);
    el = await mount('state="bar" closable', '<p>a</p>', other);
    expect([el.closed, drawn(el), el.state], 'a reload keeps it closed').to.deep.equal([
      true,
      false,
      'docked',
    ]);
    reopenPanel(el);
    await settle();
    expect([el.closed, drawn(el), el.state, stored()]).to.deep.equal([
      false,
      true,
      'window',
      { state: 'window', x: 8, y: 8, dock: 'right', h: 0 },
    ]);
  });

  it('gives a narrow bar title room to the summary, and keeps the title in a window', async () => {
    const el = await mount(
      'style="--fp-width: 20rem" closable',
      '<p data-fp-summary class="s">H₂ + ½O₂ → H₂O</p>',
    );
    expect([box(root(el)).width, box($(el, '.fp-title')).width]).to.deep.equal([320, 0]);
    expect(box($(el, '[data-fp-body]')).width, 'the summary keeps its line').to.be.above(120);
    expect(root(el).getAttribute('aria-label'), 'the region keeps the name').to.equal('Inspector');
    el.state = 'window';
    await settle();
    expect(box($(el, '.fp-title')).width).to.be.above(40);
  });
});
