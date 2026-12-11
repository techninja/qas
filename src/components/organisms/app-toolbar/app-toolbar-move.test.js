/**
 * Browser tests for <app-toolbar> movement and persistence (task 9.2):
 * dragging by the handle moves the bar and keeps it inside the mount layer
 * (Req 2.2); position and autohide persist in `ui.toolbar` and restore on
 * the next load, with a corrupt record falling back to the docked default
 * (2.1, 2.6); keyboard focus order and arrow-key nudges on the handle (17.2).
 */
import { expect } from '@open-wc/testing';
import { sendKeys, sendMouse } from '@web/test-runner-commands';
import {
  LAYER,
  item,
  mount,
  mountAt,
  settle,
  setup,
  stored,
  unmount,
} from './appToolbarTestKit.js';
/**
 * No Fullscreen_Toggle: the bar stays one row and gets room on each side of the docked
 * position (about 10 px since the Place_Tool, task 30.1; since Erase and Undo, task 30.2, the
 * least-used controls overflow to keep it within 4 px of the 1280 px layer's edges).
 */
const ROOMY = { fullscreen: false };

/** @param {Element} el */
const centre = (el) => {
  const r = el.getBoundingClientRect();
  return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)];
};

describe('app-toolbar movement', () => {
  before(setup);
  afterEach(unmount);

  it('drags by the handle, clamps inside the layer, and persists the position', async () => {
    // Without the Fullscreen_Toggle the docked bar has more than 6 px of room to the right edge.
    const { el, root } = await mount(ROOMY);
    const left = Math.round(root.getBoundingClientRect().left);
    const [sx, sy] = centre(root.querySelector('[data-tb-handle]'));
    await sendMouse({ type: 'move', position: [sx, sy] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [sx + 6, sy + 100] });
    await settle();
    expect([el.x, el.y]).to.deep.equal([left + 6, 108]);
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
    // x: 4 keeps the bar inside the 1280 px layer: the overflow fits the row to the mount less
    // 4 px a side, so the bar is at most 1272 px wide (since Erase and Undo, task 30.2, the bar
    // with no Fullscreen_Toggle overflows there; it was about 1259 px with room for x: 10).
    localStorage.setItem('ui.toolbar', JSON.stringify({ x: 4, y: 200, autohide: false }));
    let { el, root } = await mount(ROOMY);
    expect([el.x, el.y, el.autohide]).to.deep.equal([4, 200, false]);
    expect([root.style.left, root.style.top]).to.deep.equal(['4px', '200px']);
    expect(item(root, 'autohide').getAttribute('aria-pressed')).to.equal('false');
    item(root, 'autohide').click();
    await settle();
    expect(stored()).to.deep.equal({ x: 4, y: 200, autohide: true });
    localStorage.setItem('ui.toolbar', JSON.stringify({ x: 5000, y: 5000, autohide: true }));
    ({ el, root } = await mount(ROOMY));
    const r = root.getBoundingClientRect();
    // The clamp runs before the overflow refit narrows the bar (task 30.2), so x may sit a few
    // px left of the tightest clamp; the bar is inside the layer either way.
    expect(el.y, 'clamped into the layer').to.equal(Math.floor(LAYER.height - r.height));
    expect(el.x >= 0 && el.x <= LAYER.width - r.width, `x ${el.x} of ${r.width}`).to.equal(true);
    expect(r.right <= LAYER.width && r.bottom <= LAYER.height, 'inside the layer').to.equal(true);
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
    // A 1440 px layer: since the Spawn item went (task 34.1) the 1280 px bar fills its row to
    // within 6 px of the edges, too little for a 10 px nudge.
    const { el, root } = await mountAt(1440, ROOMY, 900);
    const handle = root.querySelector('[data-tb-handle]');
    handle.focus();
    const left = Math.round(root.getBoundingClientRect().left);
    // A plain nudge sideways and down, then a fast (Shift) one down.
    for (const press of ['ArrowRight', 'ArrowDown', 'Shift+ArrowDown']) await sendKeys({ press });
    await settle();
    expect([el.x, el.y]).to.deep.equal([left + 10, 68]);
    expect(stored()).to.deep.equal({ x: left + 10, y: 68, autohide: true });
    expect(document.activeElement, 'nudging keeps focus on the handle').to.equal(handle);
    await sendKeys({ press: 'Tab' });
    expect(document.activeElement, 'the roving stop, the Brand_Button that leads').to.equal(
      item(root, 'brand'),
    );
  });
});
