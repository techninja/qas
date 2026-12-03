/**
 * Browser tests for the Toolbar_Overflow (task 19.19; Req 2.1, 29): at a
 * 768 px mount the bar stays one row inside the mount with the least-used
 * controls behind a trailing more button; at 390 px (a phone) the Tools,
 * pause, and step stay on the row and every other control is reachable
 * through the overflow; the more button and the overflowed controls keep
 * 44 px targets and accessible names; a wider mount brings the controls back
 * as the same elements. Plus `overflowKeys` on fixed row metrics.
 */
import { expect } from '@open-wc/testing';
import { TOOLBAR_BUTTONS } from '#utils/toolbarItems.js';
import { MORE_ID, overflowKeys } from './appToolbarOverflow.js';
import { keysIn, mountAt, record, setWidth, settle, setup, unmount } from './appToolbarTestKit.js';

const ALL = TOOLBAR_BUTTONS.map((b) => b.key);
const PHONE_ROW = ['tweezer', 'afm', 'hand', 'slingshot', 'pause', 'step'];
/**
 * The overflow of a 768 px mount, with the Fullscreen_Toggle on the row (task 19.9) and the
 * Cloud_Mode button in the overflow (task 21.5).
 */
const OVER_768 = ['developer', 'clouds', 'panels', 'autohide'];
const box = (el) => el.getBoundingClientRect();
/** The row's keys, the popover's keys, the more button, and the popover. @param {Element} root */
const parts = (root) => ({
  row: keysIn(root.querySelector('.tb-tools')),
  over: keysIn(root.querySelector('[data-tb-more]')),
  more: /** @type {HTMLElement} */ (root.querySelector('[data-tb-more-btn]')),
  pop: /** @type {HTMLElement} */ (root.querySelector('[data-tb-more]')),
});

describe('app-toolbar overflow', () => {
  before(setup);
  afterEach(unmount);

  it('overflowKeys moves the fewest least-used controls and never a Tool or pause', () => {
    const m = { base: 48, unit: 44, gap: 0, sep: 0 };
    const at = (avail, items = TOOLBAR_BUTTONS) => overflowKeys(items, { ...m, avail });
    expect(at(48 + 44 * ALL.length), 'everything fits').to.deep.equal([]);
    expect(at(760)).to.deep.equal(['developer', 'clouds', 'panels', 'autohide']);
    expect(at(382)).to.deep.equal(ALL.filter((k) => !PHONE_ROW.includes(k)));
    expect(at(100), 'pinned controls stay').to.deep.equal(
      ALL.filter((k) => !['tweezer', 'afm', 'hand', 'slingshot', 'pause'].includes(k)),
    );
    const extra = [...TOOLBAR_BUTTONS, { key: 'newcomer', kind: 'action' }];
    expect(at(48 + 44 * ALL.length, extra), 'an unranked control moves first').to.deep.equal([
      'autohide',
      'newcomer',
    ]);
  });

  it('keeps a 768 px bar one row inside the mount with the rest behind the more button', async () => {
    const { el, root } = await mountAt(768);
    const actions = record(el, 'toolbar-action');
    const { row, over, more, pop } = parts(root);
    const r = box(root);
    expect([r.width <= 760, r.height <= 52, r.left >= 0 && r.right <= 768]).to.deep.equal([
      true,
      true,
      true,
    ]);
    expect(over).to.deep.equal(OVER_768);
    expect(row, 'the Fullscreen_Toggle stays on a tablet row').to.include('fullscreen');
    expect([...row, ...over].sort(), 'every control is on the row or in the overflow').to.deep.equal(
      [...ALL].sort(),
    );
    expect(more.getAttribute('aria-label')).to.equal('More tools');
    expect([more.getAttribute('aria-controls'), pop.id]).to.deep.equal([MORE_ID, MORE_ID]);
    expect([more.getAttribute('aria-expanded'), pop.hidden]).to.deep.equal(['false', true]);
    expect(Math.min(box(more).width, box(more).height)).to.be.at.least(44);
    more.click();
    await settle();
    expect([more.getAttribute('aria-expanded'), pop.hidden]).to.deep.equal(['true', false]);
    expect(box(root).height, 'the popover leaves the bar one row').to.equal(r.height);
    for (const b of pop.querySelectorAll('button')) {
      const br = box(b);
      const name = b.getAttribute('aria-label');
      expect(name, b.outerHTML).to.match(/\S/);
      expect(Math.min(br.width, br.height), name).to.be.at.least(44);
      expect(br.left >= 0 && br.right <= 768, `${name} inside the mount`).to.equal(true);
      expect(box(b.querySelector('.tb-text')).width, `${name} label shown`).to.be.above(0);
    }
    pop.querySelector('[data-toolbar-item="developer"]').click();
    expect(actions).to.deep.equal([{ action: 'developer' }]);
  });

  it('keeps the Tools, pause, and step on a phone row and everything else reachable', async () => {
    const { el, root } = await mountAt(390, undefined, 844);
    const { row, over, more, pop } = parts(root);
    expect(row).to.deep.equal(PHONE_ROW);
    expect(over).to.deep.equal(ALL.filter((k) => !PHONE_ROW.includes(k)));
    const r = box(root);
    expect(r.width <= 382 && r.left >= 0 && r.right <= 390, `bar ${r.left}..${r.right}`).to.equal(true);
    more.click();
    await settle();
    const p = box(pop);
    expect(p.left >= 0 && p.right <= 390, `popover ${p.left}..${p.right}`).to.equal(true);
    expect(p.bottom, 'the whole list fits under the bar').to.be.at.most(844);
    pop.querySelector('[data-toolbar-item="spawn"]').click();
    await settle();
    expect(
      [el.popover, pop.hidden, document.activeElement === more],
      'spawn opens its popover, focus on the more button',
    ).to.deep.equal(['spawn', true, true]);
  });

  it('brings the controls back as the same elements when the mount widens', async () => {
    const { el, root } = await mountAt(390, undefined, 844);
    const lab = root.querySelector('[data-toolbar-item="lab"]');
    expect(parts(root).pop.contains(lab)).to.equal(true);
    await setWidth(el, 1200, 800);
    expect([el.overflow, parts(root).more]).to.deep.equal(['', null]);
    expect(parts(root).row).to.deep.equal(ALL);
    expect(root.querySelector('[data-tb-slot="lab"] > [data-toolbar-item="lab"]')).to.equal(lab);
    el.popover = 'more';
    await setWidth(el, 768);
    expect(parts(root).over).to.deep.equal(OVER_768);
    await setWidth(el, 1200, 800);
    expect(el.popover, 'an emptied overflow closes').to.equal('');
  });
});
