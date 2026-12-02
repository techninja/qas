/**
 * Browser tests for <floating-panel> (tasks 9.3, 19.1): the Panel_State
 * cycle bar → window → docked → bar (Req 3.1, 3.2), the bar as the
 * Panel_Header only (3.3), the content-fit window up to 40 % of the layer
 * (3.4, 3.7), docking to the nearer edge at the full height (3.8, 3.9),
 * persistence and the migration of retired records (3.6, 3.13), 44 px
 * targets, accessible names, and Reduced_Motion (17.1, 17.3, 17.5).
 * Moving and resizing: floating-panel-move.test.js.
 */
import { expect, oneEvent } from '@open-wc/testing';
import { emulateMedia, resetMouse, sendKeys } from '@web/test-runner-commands';
import { $, KEY, LAYER, box, loadStyles, mount, root, settle, stored, unmount } from './floatingPanelTestKit.js';

const PARTS = '<p data-fp-summary class="s">one line</p><div data-fp-detail class="d">detail</div>';
const shown = (el) => el.getClientRects().length > 0;

describe('floating-panel', () => {
  before(() => loadStyles());
  afterEach(async () => {
    unmount();
    await resetMouse();
  });

  it('puts its content in the body and cycles bar → window → docked → bar', async () => {
    const el = await mount();
    expect(el.state).to.equal('bar');
    expect($(el, '[data-fp-body] > p.c')).to.exist;
    el.append(Object.assign(document.createElement('span'), { className: 'late' }));
    await settle();
    expect($(el, '[data-fp-body] > span.late'), 'content appended later').to.exist;
    const btn = $(el, '[data-fp-state]');
    const seen = [];
    el.addEventListener('statechange', (e) => seen.push(e.detail.state));
    for (const [want, label] of [['window', 'Dock'], ['docked', 'Minimize'], ['bar', 'Open']]) {
      expect(btn.getAttribute('aria-label')).to.not.equal(`${label} Inspector`);
      btn.click();
      await settle();
      expect([el.state, el.getAttribute('state'), stored().state]).to.deep.equal([want, want, want]);
      expect(btn.getAttribute('aria-label')).to.equal(`${label} Inspector`);
    }
    expect(seen).to.deep.equal(['window', 'docked', 'bar']);
  });

  it('shows only the Panel_Header in bar: one row with the summary line', async () => {
    const el = await mount('', PARTS);
    const r = box(root(el));
    expect(r.height, 'one 44 px row and the border').to.be.at.most(46);
    expect([shown($(el, '.s')), shown($(el, '.d')), shown($(el, '[data-fp-grip]'))]).to.deep.equal([true, false, false]);
    const tops = ['[data-fp-handle]', '.fp-title', '.s', '[data-fp-state]'].map((s) => box($(el, s)));
    const mid = (b) => Math.round(b.top + b.height / 2);
    expect(new Set(tops.map(mid)).size, 'handle, title, summary, and button share the row').to.equal(1);
    expect(tops[2].left >= tops[1].right && tops[2].right <= tops[3].left, 'summary between title and button').to.be.true;
    el.state = 'window';
    await settle();
    expect([shown($(el, '.s')), shown($(el, '.d')), shown($(el, '[data-fp-grip]'))]).to.deep.equal([false, true, true]);
  });

  it('fits a window to its content up to 40 % of the layer, scrolling the rest', async () => {
    let el = await mount('state="window"');
    expect(box(root(el)).height, 'short content').to.be.below(LAYER.height * 0.4);
    el = await mount('state="window"', '<div style="height:2000px">long</div>');
    const body = $(el, '[data-fp-body]');
    expect(getComputedStyle(body).overflowY).to.equal('auto');
    expect(root(el).offsetHeight).to.equal(LAYER.height * 0.4);
    expect(body.scrollHeight).to.be.greaterThan(body.clientHeight);
  });

  it('docks to the nearer edge at the full layer height, and docked panels share it', async () => {
    const more = '<floating-panel label="Species" state="window" x="0" y="200"></floating-panel>';
    const el = await mount('state="window" x="400" y="40"', '<p>a</p>', more);
    const other = el.nextElementSibling;
    $(el, '[data-fp-state]').click();
    await settle();
    let r = box(root(el));
    expect([el.state, el.dock, stored().dock]).to.deep.equal(['docked', 'right', 'right']);
    expect([r.right, r.top, r.height]).to.deep.equal([LAYER.width, 0, LAYER.height]);
    expect([el.x, el.y], 'the floating position is kept').to.deep.equal([216, 40]);
    $(other, '[data-fp-state]').click();
    await settle();
    expect([other.dock, box(root(other)).left]).to.deep.equal(['left', 0]);
    other.dock = 'right';
    other.state = 'docked';
    await settle();
    r = box(root(el));
    const o = box(root(other));
    expect([r.top, r.height, o.top, o.height]).to.deep.equal([0, 200, 200, 200]);
    $(el, '[data-fp-state]').click();
    await settle();
    expect([el.state, root(el).style.left, root(el).style.top]).to.deep.equal(['bar', '216px', '40px']);
    expect(box(root(other)).height, 'the other panel takes the column').to.equal(LAYER.height);
  });

  it('restores the persisted record, and a retired record as bar or window', async () => {
    let el = await mount('x="40" y="30"');
    $(el, '[data-fp-state]').click();
    await settle();
    el = await mount('state="bar" x="300" y="300"');
    expect([el.state, el.x, el.y]).to.deep.equal(['window', 40, 30]);
    expect([root(el).style.left, root(el).style.top]).to.deep.equal(['40px', '30px']);
    localStorage.setItem(KEY, '{"state":"tall","x":50,"y":60}');
    el = await mount('state="docked"');
    expect([el.state, el.x, el.y, el.dock, el.h]).to.deep.equal(['window', 50, 60, 'right', 0]);
    localStorage.setItem(KEY, '{"state":"collapsed","x":70,"y":80}');
    el = await mount('state="window"');
    expect([el.state, el.x, el.y]).to.deep.equal(['bar', 70, 80]);
  });

  it('cycles with Enter and Space on the state button', async () => {
    const el = await mount();
    $(el, '[data-fp-state]').focus();
    await sendKeys({ press: 'Enter' });
    await settle();
    expect(el.state).to.equal('window');
    await sendKeys({ press: 'Space' });
    await settle();
    expect(el.state).to.equal('docked');
  });

  it('has 44 px named targets, a close button, and no transitions under Reduced_Motion', async () => {
    const el = await mount('closable state="window"');
    expect(root(el).getAttribute('aria-label')).to.equal('Inspector');
    expect($(el, '[data-fp-handle] app-icon').name, 'no icon: the grip glyph').to.equal('handle');
    const btns = [...root(el).querySelectorAll('button')];
    expect(btns).to.have.length(3);
    for (const b of btns) {
      const r = b.getBoundingClientRect();
      expect(Math.min(r.width, r.height), b.getAttribute('aria-label')).to.be.at.least(44);
      expect(b.getAttribute('aria-label')).to.match(/^(Move|Dock|Close) Inspector$/);
    }
    expect(getComputedStyle(root(el)).transitionDuration).to.not.equal('0s');
    await emulateMedia({ reducedMotion: 'reduce' });
    try {
      for (const n of [root(el), ...btns]) expect(getComputedStyle(n).transitionDuration).to.equal('0s');
    } finally {
      await emulateMedia({ reducedMotion: 'no-preference' });
    }
    setTimeout(() => btns[2].click());
    await oneEvent(el, 'close');
    await settle();
    expect([el.state, $(el, '[data-fp-close]')]).to.deep.equal(['bar', null]);
  });
});
