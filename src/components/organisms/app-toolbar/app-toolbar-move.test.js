/**
 * Browser tests for <app-toolbar> movement and persistence (task 9.2):
 * dragging by the handle moves the bar and keeps it inside the mount layer
 * (Req 2.2); position and autohide persist in `ui.toolbar` and restore on
 * the next load, with a corrupt record falling back to the docked default
 * (2.1, 2.6); keyboard focus order and arrow-key nudges on the handle (17.2).
 */
import { expect } from '@open-wc/testing';
import { sendKeys, sendMouse } from '@web/test-runner-commands';
import { LAYER, item, mount, settle, setup, stored, unmount } from './appToolbarTestKit.js';

/** @param {Element} el */
const centre = (el) => {
  const r = el.getBoundingClientRect();
  return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)];
};

describe('app-toolbar movement', () => {
  before(setup);
  afterEach(unmount);

  it('drags by the handle, clamps inside the layer, and persists the position', async () => {
    const { el, root } = await mount();
    const left = Math.round(root.getBoundingClientRect().left);
    const [sx, sy] = centre(root.querySelector('[data-tb-handle]'));
    await sendMouse({ type: 'move', position: [sx, sy] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [sx + 60, sy + 100] });
    await settle();
    expect([el.x, el.y]).to.deep.equal([left + 60, 108]);
    expect(root.hasAttribute('data-docked')).to.equal(false);
    expect(root.hasAttribute('data-dragging')).to.equal(true);
    await sendMouse({ type: 'move', position: [1270, 790] });
    await sendMouse({ type: 'up' });
    await settle();
    const r = root.getBoundingClientRect();
    expect([el.x, el.y]).to.deep.equal([
      Math.floor(LAYER.width - r.width),
      Math.floor(LAYER.height - r.height),
    ]);
    expect(r.right <= LAYER.width && r.bottom <= LAYER.height, 'inside the layer').to.equal(true);
    expect(root.hasAttribute('data-dragging')).to.equal(false);
    expect(stored()).to.deep.equal({ x: el.x, y: el.y, autohide: true });
  });

  it('restores the persisted position and autohide flag on the next load', async () => {
    localStorage.setItem('ui.toolbar', JSON.stringify({ x: 100, y: 200, autohide: false }));
    let { el, root } = await mount();
    expect([el.x, el.y, el.autohide]).to.deep.equal([100, 200, false]);
    expect([root.style.left, root.style.top]).to.deep.equal(['100px', '200px']);
    expect(item(root, 'autohide').getAttribute('aria-pressed')).to.equal('false');
    item(root, 'autohide').click();
    await settle();
    expect(stored()).to.deep.equal({ x: 100, y: 200, autohide: true });
    localStorage.setItem('ui.toolbar', JSON.stringify({ x: 5000, y: 5000, autohide: true }));
    ({ el, root } = await mount());
    const r = root.getBoundingClientRect();
    expect([el.x, el.y], 'clamped into the layer').to.deep.equal([
      Math.floor(LAYER.width - r.width),
      Math.floor(LAYER.height - r.height),
    ]);
  });

  it('falls back to the docked default on a corrupt record', async () => {
    localStorage.setItem('ui.toolbar', '{not json');
    const warn = console.warn;
    console.warn = () => {};
    try {
      const { el, root } = await mount();
      expect([el.x, el.y, el.autohide]).to.deep.equal([-1, 8, true]);
      expect(root.hasAttribute('data-docked')).to.equal(true);
    } finally {
      console.warn = warn;
    }
  });

  it('tabs to the handle then the tools, and nudges with arrow keys on the handle', async () => {
    const { el, root } = await mount();
    const handle = root.querySelector('[data-tb-handle]');
    handle.focus();
    const left = Math.round(root.getBoundingClientRect().left);
    for (const press of ['ArrowRight', 'ArrowDown', 'Shift+ArrowRight']) await sendKeys({ press });
    await settle();
    expect([el.x, el.y]).to.deep.equal([left + 60, 18]);
    expect(stored()).to.deep.equal({ x: left + 60, y: 18, autohide: true });
    expect(document.activeElement, 'nudging keeps focus on the handle').to.equal(handle);
    await sendKeys({ press: 'Tab' });
    expect(document.activeElement).to.equal(item(root, 'tweezer'));
  });
});
