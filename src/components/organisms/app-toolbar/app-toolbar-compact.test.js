/**
 * Browser tests for the compact <app-toolbar> on a narrow viewport (a
 * portrait tablet): the Default_Tools, the Slingshot Tool included, stay one
 * row of 44 px buttons inside the mount with no sideways scroll (the
 * Toolbar_Overflow takes what does not fit), the active-tool label stays in
 * the accessibility tree, a 1280 px viewport keeps the full bar with no
 * overflow, and a 1024 px one moves only the two least-used controls
 * (Req 2.1, 4.5, 17.1, 17.5, 29.1, 29.3).
 */
import { expect } from '@open-wc/testing';
import { TOOLBAR_BUTTONS } from '#utils/toolbarItems.js';
import { keysIn, mountAt, setup, unmount } from './appToolbarTestKit.js';

const box = (el) => el.getBoundingClientRect();
const shown = (el) => box(el).width > 1 && box(el).height > 1;

describe('app-toolbar on a narrow viewport', () => {
  before(setup);
  afterEach(unmount);

  it('keeps one row of 44 px buttons inside a 768 px mount, with no sideways scroll', async () => {
    const { root } = await mountAt(768);
    const r = box(root);
    expect(r.width, 'bar width (the narrow bar may come within 4 px of the edges)').to.be.at.most(768 - 8);
    expect(r.height, 'one 44 px row plus padding and border').to.be.at.most(52);
    expect(r.left >= 0 && r.right <= 768, 'inside the mount').to.equal(true);
    const bar = root.querySelector('.tb-bar');
    const tools = root.querySelector('.tb-tools');
    expect(bar.scrollWidth, 'the row fits the bar').to.be.at.most(bar.clientWidth);
    expect(getComputedStyle(tools).overflowX, 'the row does not scroll').to.equal('visible');
    const btns = [...root.querySelectorAll('.tb-bar button')];
    expect(btns.at(-1).hasAttribute('data-tb-more-btn'), 'ends in the more button').to.equal(true);
    expect(btns.length - 2 + keysIn(root.querySelector('[data-tb-more]')).length).to.equal(
      TOOLBAR_BUTTONS.length,
    );
    const top = box(btns[0]).top;
    for (const b of btns) {
      const br = box(b);
      expect(Math.min(br.width, br.height), b.getAttribute('aria-label')).to.be.at.least(44);
      expect(br.top, `${b.getAttribute('aria-label')} on the first row`).to.equal(top);
      expect(br.right, `${b.getAttribute('aria-label')} inside the bar`).to.be.at.most(r.right);
    }
  });

  it('keeps the active Tool for assistive tech, not on screen, and the Slingshot Tool on screen', async () => {
    const { root } = await mountAt(768);
    const status = root.querySelector('[data-tb-status]');
    expect(status.getAttribute('role')).to.equal('status');
    expect(status.textContent).to.contain('Optical tweezer');
    expect(shown(status), 'label hidden visually').to.equal(false);
    expect(
      root.querySelector('[data-toolbar-item="tweezer"]').getAttribute('aria-pressed'),
    ).to.equal('true');
    const sling = root.querySelector('[data-toolbar-item="slingshot"]');
    expect([sling.tagName, sling.getAttribute('aria-pressed')]).to.deep.equal(['BUTTON', 'false']);
    expect(shown(sling.querySelector('app-icon .icon')), 'Slingshot icon on screen').to.equal(true);
  });

  it('shows the full bar with its labels and no overflow on a 1280 px viewport', async () => {
    const { el, root } = await mountAt(1280);
    expect(box(root).height).to.be.at.most(52);
    expect(shown(root.querySelector('[data-tb-status]'))).to.equal(true);
    expect([el.overflow, root.querySelector('[data-tb-more-btn]')]).to.deep.equal(['', null]);
    expect(keysIn(root.querySelector('.tb-tools'))).to.deep.equal(TOOLBAR_BUTTONS.map((b) => b.key));
  });

  it('keeps its labels on a 1024 px viewport with only the two least-used controls in the overflow', async () => {
    // The 1024 px bar was 1 px from full before the Cloud_Mode button (task 21.5): 1015 of 1016 px.
    const { el, root } = await mountAt(1024);
    expect(box(root).height).to.be.at.most(52);
    expect(shown(root.querySelector('[data-tb-status]'))).to.equal(true);
    expect(el.overflow).to.equal('developer autohide');
    expect(keysIn(root.querySelector('.tb-tools'))).to.deep.equal(
      TOOLBAR_BUTTONS.map((b) => b.key).filter((k) => !['developer', 'autohide'].includes(k)),
    );
  });
});
