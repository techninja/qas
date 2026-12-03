/**
 * Browser tests for <app-toolbar> keyboard operation (task 9.2, Req 17.2):
 * the tools are one roving tab stop moved by the arrow keys, Home, and End
 * (the Slingshot Tool included, wrapping at the ends), and Enter and Space
 * activate the focused control, including Tool selection (Req 4.3); at
 * 768 px the more button is a roving stop that opens the Toolbar_Overflow
 * with its own arrow-key stop and Escape back to the button (Req 29.5).
 */
import { expect } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { TOOLBAR_BUTTONS } from '#utils/toolbarItems.js';
import { item, mount, mountAt, record, settle, setup, unmount } from './appToolbarTestKit.js';

const FIRST = TOOLBAR_BUTTONS[0].key;
const LAST = TOOLBAR_BUTTONS.at(-1).key;

describe('app-toolbar keyboard', () => {
  before(setup);
  afterEach(unmount);

  /** @param {Element} root */
  const tabStops = (root) =>
    [...root.querySelectorAll('[data-toolbar-item], [data-tb-more-btn]')].filter(
      (b) => b.getAttribute('tabindex') === '0',
    );
  const focused = () => /** @type {HTMLElement} */ (document.activeElement)?.dataset?.toolbarItem;

  it('keeps one tab stop and moves it with the arrow keys, Home, and End', async () => {
    const { root } = await mount();
    expect(tabStops(root).map((b) => b.dataset.toolbarItem)).to.deep.equal([FIRST]);
    item(root, FIRST).focus();
    await sendKeys({ press: 'ArrowRight' });
    expect(focused()).to.equal('afm');
    await sendKeys({ press: 'ArrowRight' });
    expect(focused(), 'the Force_Hand is a Tool stop').to.equal('hand');
    await sendKeys({ press: 'ArrowRight' });
    expect(focused(), 'the Slingshot is a Tool stop').to.equal('slingshot');
    await sendKeys({ press: 'ArrowRight' });
    expect(focused()).to.equal('lab');
    await sendKeys({ press: 'End' });
    expect(focused()).to.equal(LAST);
    await sendKeys({ press: 'ArrowRight' });
    expect(focused(), 'wraps to the first').to.equal(FIRST);
    await sendKeys({ press: 'ArrowLeft' });
    expect(focused(), 'wraps to the last').to.equal(LAST);
    await sendKeys({ press: 'Home' });
    expect(focused()).to.equal(FIRST);
    await sendKeys({ press: 'ArrowDown' });
    await settle();
    expect(
      tabStops(root).map((b) => b.dataset.toolbarItem),
      'tabindex follows focus',
    ).to.deep.equal(['afm']);
  });

  it('selects a Tool with Enter and runs actions with Enter and Space', async () => {
    const { el, root, trapTool } = await mount();
    const actions = record(el, 'toolbar-action');
    item(root, 'afm').focus();
    await sendKeys({ press: 'Enter' });
    await settle();
    expect(trapTool.tool().id).to.equal('afm');
    expect(item(root, 'afm').getAttribute('aria-pressed')).to.equal('true');
    item(root, 'tweezer').focus();
    await sendKeys({ press: 'Space' });
    await settle();
    expect(trapTool.tool().id).to.equal('tweezer');
    item(root, 'reset').focus();
    await sendKeys({ press: 'Enter' });
    item(root, 'audio').focus();
    await sendKeys({ press: 'Space' });
    expect(actions).to.deep.equal([{ action: 'reset' }, { action: 'audio' }]);
  });

  it('opens the spawn popover from the keyboard and closes it with Escape', async () => {
    const { root } = await mount({
      content: '<div data-tb-popover="spawn"><select class="el"></select></div>',
    });
    const spawn = item(root, 'spawn');
    spawn.focus();
    await sendKeys({ press: 'Enter' });
    await settle();
    const pop = root.querySelector('[data-tb-pop]');
    expect(pop.hidden).to.equal(false);
    await sendKeys({ press: 'Tab' });
    expect(document.activeElement, 'Tab reaches the popover controls').to.equal(
      pop.querySelector('.el'),
    );
    await sendKeys({ press: 'Escape' });
    await settle();
    expect([pop.hidden, document.activeElement]).to.deep.equal([true, spawn]);
  });

  it('reaches the Toolbar_Overflow by the arrow keys and runs its controls from the keyboard', async () => {
    const { el, root } = await mountAt(768);
    const actions = record(el, 'toolbar-action');
    const more = root.querySelector('[data-tb-more-btn]');
    const pop = root.querySelector('[data-tb-more]');
    item(root, FIRST).focus();
    await sendKeys({ press: 'End' });
    expect(document.activeElement, 'End reaches the more button').to.equal(more);
    await sendKeys({ press: 'Enter' });
    await settle();
    expect([pop.hidden, more.getAttribute('aria-expanded'), focused()]).to.deep.equal([
      false,
      'true',
      'developer',
    ]);
    await sendKeys({ press: 'ArrowDown' });
    expect(focused(), 'the Cloud_Mode button, after the drawer (task 21.5)').to.equal('clouds');
    await sendKeys({ press: 'ArrowDown' });
    expect(focused()).to.equal('panels');
    await sendKeys({ press: 'End' });
    expect(focused()).to.equal('autohide');
    await sendKeys({ press: 'ArrowDown' });
    expect(focused(), 'wraps inside the popover').to.equal('developer');
    await sendKeys({ press: 'Enter' });
    await settle();
    expect(actions).to.deep.equal([{ action: 'developer' }]);
    expect(
      tabStops(root).map((b) => b.dataset.toolbarItem ?? 'more'),
      'the row stop stays on the more button',
    ).to.deep.equal(['more', 'developer']);
    await sendKeys({ press: 'Escape' });
    await settle();
    expect([pop.hidden, document.activeElement]).to.deep.equal([true, more]);
  });
});
