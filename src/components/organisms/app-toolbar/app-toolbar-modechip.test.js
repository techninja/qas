/**
 * Browser tests for the Mode_Chip (task 30.1; Req 37.11, 37.12, 37.14,
 * 37.15, 37.3): the page's toolbar, palette, and Mode_Chip bound over a real
 * canvas with the page's pointer binding, the mount layer passing pointer
 * events through as #toolbarMount does. The chip is a polite `role="status"`
 * region that reads "Placing O" exactly while the Place_Tool is active,
 * whether the bar is shown or autohidden; it sits under the docked bar, its
 * right edge at the bar's axis, clear of the bottom-left Scale_Bar corner; it takes no pointer
 * events, so a real click at its position reaches the canvas and places one
 * atom through addAtom, which then leads the palette's recent list.
 * **Validates: Requirements 37.3, 37.11, 37.12, 37.14, 37.15**
 */
import { expect } from '@open-wc/testing';
import { sendMouse } from '@web/test-runner-commands';
import SimState from '#store/SimState.js';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { buildView } from '#sim/renderView.js';
import { setLastView } from '#sim/renderPick.js';
import { bindToolbar } from '#pages/sandbox/sandboxEventsToolbar.js';
import { bindPointerEvents } from '#pages/sandbox/sandboxFieldPointer.js';
import { bindPalette, chooseElement } from '#pages/sandbox/sandboxPalette.js';
import { MODE_CHIP_ID, mountModeChip } from '#pages/sandbox/sandboxModeChip.js';
import { item, mount, settle, setup, unmount } from './appToolbarTestKit.js';

const box = (/** @type {Element} */ e) => e.getBoundingClientRect();
let el, root, canvas, chip, posted;
const pill = () => /** @type {HTMLElement} */ (chip.firstElementChild);
const visible = () => getComputedStyle(pill()).display !== 'none' && box(pill()).width > 0;

describe('Mode_Chip', () => {
  before(setup);
  beforeEach(async () => {
    localStorage.removeItem('ui.palette');
    canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 700 });
    canvas.style.cssText = 'position:fixed;left:0;top:0;width:1280px;height:700px';
    document.body.prepend(canvas);
    Object.assign(SimState, { domainW: 2000, domainH: 1200, domainDepth: 0, pxPerPm: 0.5 });
    Object.assign(SimState, { atoms: [], bonds: [], fitRect: null });
    SimState.view = { mode: 'ortho', locality: 1, zoom: 1, panX: 0, panY: 0 };
    buildView(canvas);
    posted = [];
    const port = { post: ({ seq, ...m }) => posted.push(m), on: () => {} };
    bridge.client = createSimClient(port, { shared: false });
    ({ el, root } = await mount({ content: '<div data-tb-popover="place"></div>' }));
    el.parentElement.style.pointerEvents = 'none'; // as #toolbarMount's pointer-events-none
    expect(bindToolbar()).to.equal(true);
    bindPalette();
    bindPointerEvents(canvas);
    chip = /** @type {HTMLElement} */ (mountModeChip(document, el.parentElement));
    chooseElement('O');
    await settle();
  });
  afterEach(async () => {
    bridge.client = null;
    setLastView(null);
    canvas.remove();
    await unmount();
  });

  it('is a polite status region shown exactly while the Place_Tool is active (37.11, 37.12, 37.15)', async () => {
    expect([chip.id, chip.getAttribute('role'), chip.getAttribute('aria-live')]).to.deep.equal([
      MODE_CHIP_ID,
      'status',
      'polite',
    ]);
    item(root, 'tweezer').click();
    await settle();
    expect([visible(), chip.textContent.trim()], 'hidden under a grab Tool').to.deep.equal([
      false,
      '',
    ]);
    item(root, 'place').click();
    await settle();
    expect([visible(), chip.textContent.trim()]).to.deep.equal([true, 'Placing O']);
    expect(getComputedStyle(pill()).color, 'in the Build tint').to.equal('rgb(52, 211, 153)');
    el.shown = false; // autohidden: the chip stays
    await settle();
    expect([visible(), chip.textContent.trim()]).to.deep.equal([true, 'Placing O']);
    chooseElement('N');
    await settle();
    expect(chip.textContent.trim(), 'follows the armed element').to.equal('Placing N');
    for (const k of ['explore', 'slingshot']) {
      el.shown = true;
      await settle();
      item(root, k).click();
      await settle();
      expect(visible(), k).to.equal(false);
    }
  });

  it('sits under the docked bar, ending at its axis, clear of the Scale_Bar corner (37.11)', async () => {
    item(root, 'place').click();
    el.popover = '';
    await settle();
    const [c, bar] = [box(pill()), box(root)];
    expect(c.top, 'under the shown bar').to.be.at.least(bar.bottom);
    const axis = bar.left + bar.width / 2;
    expect(axis - c.right, 'its right edge just left of the axis').to.be.within(2, 6);
    el.shown = false;
    await settle();
    const tab = box(el.querySelector('[data-tb-tab]'));
    expect(c.top - tab.bottom, 'just under the Toolbar_Handle').to.be.within(0, 40);
    expect(c.bottom < 700 - 140 && c.left > 140, 'far from the bottom-left corner').to.equal(true);
  });

  it('passes a tap through to the canvas: a click on it places one atom (37.14, 37.3)', async () => {
    item(root, 'place').click();
    el.popover = '';
    await settle();
    expect(getComputedStyle(chip).pointerEvents).to.equal('none');
    const c = box(pill());
    const at = [Math.round(c.left + c.width / 2), Math.round(c.top + c.height / 2)];
    expect(document.elementFromPoint(at[0], at[1]), 'the canvas is hit beneath').to.equal(canvas);
    posted.length = 0;
    await sendMouse({ type: 'click', position: at });
    const adds = posted.filter((m) => m.type === 'addAtom');
    expect(adds.length, JSON.stringify(posted)).to.equal(1);
    expect(adds[0].el, 'oxygen').to.equal(3);
    expect(JSON.parse(localStorage.getItem('ui.palette'))).to.deep.equal({ recent: ['O'] });
    const first = root.querySelector('[data-tb-palette] [data-palette-el]');
    expect([
      first?.getAttribute('data-palette-el'),
      first?.hasAttribute('data-recent'),
    ]).to.deep.equal(['O', true]);
  });
});
