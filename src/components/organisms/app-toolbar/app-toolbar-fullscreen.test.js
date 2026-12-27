/**
 * Browser tests for the Fullscreen_Toggle (task 19.9; Req 25): omitted
 * without the Fullscreen API and shown with it; its icon and accessible name
 * follow every change event (the page binding over a WebKit-prefixed
 * document, as on iPadOS Safari); Enter and Space activate it; and a refused
 * request warns and keeps the not-fullscreen face.
 */
import { expect } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { fullscreenApi } from '#utils/fullscreenApi.js';
import { bindFullscreen, toggleFullscreen } from '#pages/sandbox/sandboxFullscreen.js';
import { item, mount, mountAt, record, settle, setup, unmount } from './appToolbarTestKit.js';

/** Icon name and accessible name of the toggle. @param {Element} root */
const face = (root) => {
  const b = item(root, 'fullscreen');
  return [b.querySelector('app-icon')?.name, b.getAttribute('aria-label'), b.title];
};
const ENTER = ['fullscreen-enter', 'Enter fullscreen', 'Enter fullscreen'];
const EXIT = ['fullscreen-exit', 'Exit fullscreen', 'Exit fullscreen'];

describe('app-toolbar fullscreen', () => {
  /** @type {(() => void) | null} */
  let unbind = null;
  before(setup);
  afterEach(async () => {
    unbind?.();
    unbind = null;
    await unmount();
  });

  it('is omitted without the Fullscreen API and shown with either form', async () => {
    // 1600 px: the whole row fits (at 1280 px the Fullscreen_Toggle is in More since subatomic 3.28).
    const { el, root } = await mountAt(1600, { fullscreen: false }, 900);
    expect(item(root, 'fullscreen'), 'not rendered before the page binds').to.equal(null);
    unbind = bindFullscreen(el, fullscreenApi({}));
    await settle();
    expect([el.fullscreenSupported, item(root, 'fullscreen')]).to.deep.equal([false, null]);
    unbind();
    unbind = bindFullscreen(el, fullscreenApi({ webkitFullscreenEnabled: true }));
    await settle();
    const b = item(root, 'fullscreen');
    expect([b?.tagName, b?.closest('[role="toolbar"]') !== null]).to.deep.equal(['BUTTON', true]);
    expect(face(root)).to.deep.equal(ENTER);
    expect(b.hasAttribute('aria-pressed'), 'the name carries the state').to.equal(false);
    expect(Math.min(b.offsetWidth, b.offsetHeight)).to.be.at.least(44);
  });

  it('swaps its icon and accessible name on every change event', async () => {
    const { el, root } = await mount();
    /** A WebKit-prefixed document (iPadOS Safari); the events fire on the page's. */
    const fake = { webkitFullscreenEnabled: true, webkitFullscreenElement: null };
    unbind = bindFullscreen(el, fullscreenApi(fake));
    await settle();
    expect([el.fullscreen, face(root)]).to.deep.equal([false, ENTER]);
    fake.webkitFullscreenElement = document.documentElement;
    document.dispatchEvent(new Event('webkitfullscreenchange'));
    await settle();
    expect([el.fullscreen, face(root)]).to.deep.equal([true, EXIT]);
    // Left by Escape or the browser's controls: the same event, the enter face.
    fake.webkitFullscreenElement = null;
    document.dispatchEvent(new Event('webkitfullscreenchange'));
    await settle();
    expect([el.fullscreen, face(root)]).to.deep.equal([false, ENTER]);
  });

  it('activates on Enter and Space', async () => {
    const { el, root } = await mountAt(1600, undefined, 900); // on the row

    const actions = record(el, 'toolbar-action');
    item(root, 'fullscreen').focus();
    await sendKeys({ press: 'Enter' });
    await sendKeys({ press: 'Space' });
    expect(actions).to.deep.equal([{ action: 'fullscreen' }, { action: 'fullscreen' }]);
  });

  it('warns on a refused request and keeps the not-fullscreen face', async () => {
    const { el, root } = await mount();
    const html = document.documentElement;
    const warn = console.warn;
    /** @type {any[][]} */
    const warned = [];
    console.warn = (...a) => warned.push(a);
    // The browser's refusal (as without user activation); the test runner grants requests.
    Object.defineProperty(html, 'requestFullscreen', {
      configurable: true,
      value: () => Promise.reject(new TypeError('Permissions check failed')),
    });
    try {
      const ok = await toggleFullscreen(el);
      await settle();
      expect([ok, document.fullscreenElement, el.fullscreen]).to.deep.equal([false, null, false]);
      expect(face(root)).to.deep.equal(ENTER);
      expect(String(warned[0]?.[0])).to.match(/fullscreen request refused/);
    } finally {
      delete (/** @type {any} */ (html).requestFullscreen);
      console.warn = warn;
    }
  });
});
