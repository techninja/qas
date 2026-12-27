/**
 * Browser tests for <app-toolbar> autohide (task 9.2): with autohide on, the
 * bar hides after the idle interval with no pointer input (Req 2.3) and
 * reappears when the pointer comes near the top edge or the bar, on a tap,
 * or on keyboard focus (2.4, 17.2); pointer input restarts the timer; an
 * open Toolbar_Overflow holds it shown, as an open popover does (29.2);
 * the pin button turns autohide off and persists it (2.6).
 */
import { expect } from '@open-wc/testing';
import { sendKeys, sendMouse } from '@web/test-runner-commands';
import { item, mount, mountAt, settle, setup, stored, unmount, wait } from './appToolbarTestKit.js';

const IDLE = 250;
const attrs = `idle-ms="${IDLE}"`;
/** Far from the bar and the top edge. */
const FAR = [600, 500];

describe('app-toolbar autohide', () => {
  before(setup);
  afterEach(unmount);

  /** Mount, park the pointer far away, and let the bar hide. */
  async function hidden() {
    const t = await mount({ attrs });
    await sendMouse({ type: 'move', position: FAR });
    await wait(IDLE * 2.5);
    await settle();
    expect(t.el.shown, 'hidden after the idle interval').to.equal(false);
    expect(t.root.hasAttribute('data-hidden')).to.equal(true);
    return t;
  }

  it('hides after the idle interval, and pointer input while shown restarts the timer', async () => {
    const { el } = await mount({ attrs });
    for (let i = 0; i < 5; i++) {
      await sendMouse({ type: 'move', position: [500 + i * 20, 400] });
      await wait(IDLE / 4);
    }
    expect(el.shown, 'kept shown by pointer input').to.equal(true);
    await wait(IDLE * 2.5);
    expect(el.shown).to.equal(false);
  });

  it('reappears when the pointer comes near the top edge, not when it moves far away', async () => {
    const { el } = await hidden();
    await sendMouse({ type: 'move', position: [620, 480] });
    await settle();
    expect(el.shown, 'far pointer move').to.equal(false);
    await sendMouse({ type: 'move', position: [30, 20] });
    await settle();
    expect(el.shown, 'near the top edge').to.equal(true);
  });

  it('reappears on a tap, not on a drag', async () => {
    const { el } = await hidden();
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [FAR[0] + 80, FAR[1]] });
    await sendMouse({ type: 'up' });
    await settle();
    expect(el.shown, 'after a drag').to.equal(false);
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'up' });
    await settle();
    expect(el.shown, 'after a tap').to.equal(true);
  });

  it('reappears on keyboard focus and stays while it holds focus', async () => {
    const { el, root } = await hidden();
    const start = Object.assign(document.createElement('button'), { textContent: 'start' });
    document.body.prepend(start);
    start.focus();
    await sendKeys({ press: 'Tab' });
    start.remove();
    await settle();
    expect(document.activeElement).to.equal(root.querySelector('[data-tb-handle]'));
    expect(el.shown).to.equal(true);
    await wait(IDLE * 2.5);
    expect(el.shown, 'held while focused').to.equal(true);
  });

  it('stays shown while the Toolbar_Overflow is open, and hides once it closes', async () => {
    const { el, root } = await mountAt(768, { attrs });
    const more = root.querySelector('[data-tb-more-btn]');
    const r = more.getBoundingClientRect();
    await sendMouse({ type: 'click', position: [r.x + r.width / 2, r.y + r.height / 2] });
    await settle();
    expect(el.popover).to.equal('more');
    // Left of the "more" list, which hangs from the bar's right end over FAR (task 34.1).
    const outside = [100, 600];
    await sendMouse({ type: 'move', position: outside });
    await wait(IDLE * 2.5);
    expect([el.shown, el.popover], 'held by the open overflow').to.deep.equal([true, 'more']);
    await sendMouse({ type: 'click', position: outside });
    await wait(IDLE * 2.5);
    await settle();
    expect([el.shown, el.popover], 'an outside press closed it').to.deep.equal([false, '']);
  });

  it('the pin button turns autohide off, persists it, and keeps the bar shown', async () => {
    const { el, root } = await mount({ attrs });
    const pin = item(root, 'autohide');
    expect(pin.getAttribute('aria-pressed')).to.equal('true');
    pin.click();
    await settle();
    expect([el.autohide, pin.getAttribute('aria-pressed')]).to.deep.equal([false, 'false']);
    expect(pin.querySelector('app-icon').name).to.equal('autohide-off');
    expect(stored()).to.deep.equal({ x: -1, y: 8, autohide: false });
    await sendMouse({ type: 'move', position: FAR });
    await wait(IDLE * 2.5);
    expect(el.shown, 'autohide off').to.equal(true);
  });
});
