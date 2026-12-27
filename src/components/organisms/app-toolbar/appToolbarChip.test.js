/**
 * The Toolbar_Handle and its Tool_Chip (task 29.1): `toolChipFace` gives the
 * active Tool's icon, its context's tint and label, the element only with
 * the Place_Tool, and a name stating the Tool, its context, and the tap
 * action; while the bar is autohidden the handle shows the chip and a grip,
 * separate 44 px named buttons; a tap on the handle outside the chip, or on
 * the grip (also from the keyboard), reveals the bar; a chip tap fires
 * `default-tool`, which the page binding runs: the Device_Default_Tool, then
 * the bar. Plus the Fit_View action through the page binding. (The full
 * Property 52 run is task 29.4.) Touch taps are synthetic Pointer Events: a
 * mouse coming near the hidden bar reveals it first (Req 2.4).
 * **Validates: Requirements 38.6, 38.8, 38.14, 38.15, 38.16, 38.17, 38.18, 38.19**
 */
import { expect } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import SimState from '#store/SimState.js';
import { viewSettings } from '#sim/renderView.js';
import { bindToolbar } from '#pages/sandbox/sandboxEventsToolbar.js';
import { devicePointer } from '#pages/sandbox/sandboxFieldPointer.js';
import { chipAction, toolChipFace } from './appToolbarChip.js';
import { item, mount, record, settle, setup, unmount } from './appToolbarTestKit.js';

const box = (/** @type {Element} */ el) => el.getBoundingClientRect();
/** A touch tap on `el`: pointerdown and pointerup at its centre, then the click. */
function tap(/** @type {HTMLElement} */ el) {
  const r = box(el);
  const at = { clientX: r.x + r.width / 2, clientY: r.y + 3, bubbles: true, composed: true };
  for (const type of ['pointerdown', 'pointerup']) {
    el.dispatchEvent(
      new PointerEvent(type, { ...at, pointerId: 7, pointerType: 'touch', isPrimary: true }),
    );
  }
  el.click();
}
/** Mount and hide the bar, as the autohide timer does. */
async function hidden(opts) {
  const t = await mount(opts);
  t.el.shown = false;
  await settle();
  const q = (/** @type {string} */ s) => /** @type {HTMLElement} */ (t.el.querySelector(s));
  return { ...t, tab: q('[data-tb-tab]'), chip: q('[data-tb-chip]'), grip: q('[data-tb-grip]') };
}

describe('app-toolbar Toolbar_Handle and Tool_Chip', () => {
  before(setup);
  afterEach(unmount);

  it('toolChipFace: the Tool icon in its context tint, the element with the Place_Tool, a full name', () => {
    const f = toolChipFace({ tool: 'hand', defaultTool: 'slingshot', element: 'O' });
    expect([f.icon, f.tint, f.context, f.element, f.text, f.action]).to.deep.equal([
      'hand',
      '#fb923c',
      'Push/pull',
      '',
      'Hand',
      'default',
    ]);
    expect(f.name).to.equal('Force hand, Push/pull context. Tap for the default tool');
    const home = toolChipFace({ tool: 'hand', defaultTool: 'hand' });
    expect([home.action, home.name]).to.deep.equal([
      'reveal',
      'Force hand, Push/pull context. Tap to show the toolbar',
    ]);
    const ex = toolChipFace({ tool: 'explore', defaultTool: 'hand' });
    expect([ex.icon, ex.tint, ex.name]).to.deep.equal([
      'explore',
      '#60a5fa',
      'Explore, Explore context. Tap for the default tool',
    ]);
    expect(toolChipFace({ tool: 'place', element: 'O' }).element, 'Req 38.16').to.equal('O');
    expect([chipAction('afm', 'hand'), chipAction('hand', 'hand')]).to.deep.equal([
      'default',
      'reveal',
    ]);
  });

  it('shows the handle with the chip and grip only while autohidden, as separate 44 px buttons', async () => {
    const { el, tab, chip, grip } = await hidden();
    expect([tab.hidden, getComputedStyle(tab).display]).to.deep.equal([false, 'flex']);
    expect([tab.getAttribute('role'), tab.getAttribute('aria-label')]).to.deep.equal([
      'group',
      'Hidden toolbar',
    ]);
    const [c, g] = [box(chip), box(grip)];
    expect([c.width, c.height, g.width, g.height].every((v) => v >= 44)).to.equal(true);
    expect(c.right, 'no overlap').to.be.at.most(g.left);
    expect(Math.abs((c.left + g.right) / 2 - 640), 'centred where the bar docks').to.be.below(2);
    expect(chip.querySelector('app-icon').name, 'the active Tool icon').to.equal('tweezer');
    expect(getComputedStyle(chip).color, 'in the Push/pull tint').to.equal('rgb(251, 146, 60)');
    expect(chip.getAttribute('aria-label')).to.equal(
      'Optical tweezer, Push/pull context. Tap to show the toolbar',
    );
    expect(grip.getAttribute('aria-label')).to.equal('Show the toolbar');
    el.tool = 'explore';
    await settle();
    expect([chip.querySelector('app-icon').name, chip.dataset.ctx]).to.deep.equal([
      'explore',
      'Explore',
    ]);
    el.shown = true;
    await settle();
    expect(getComputedStyle(tab).display, 'gone while the bar shows').to.equal('none');
  });

  it('a tap on the handle outside the chip, or on the grip, reveals the bar; a chip tap does not', async () => {
    const first = await hidden({ attrs: 'idle-ms="60000"' });
    let { el, grip } = first;
    const { tab, chip } = first;
    const actions = record(el, 'toolbar-action');
    tap(chip);
    await settle();
    expect([el.shown, actions], 'the chip only fires its action').to.deep.equal([
      false,
      [{ action: 'default-tool' }],
    ]);
    tap(tab); // the handle's own padding, outside both buttons
    await settle();
    expect(el.shown, 'a tap on the handle').to.equal(true);
    ({ el, grip } = await hidden({ attrs: 'idle-ms="60000"' }));
    tap(grip);
    await settle();
    expect(el.shown, 'a tap on the grip').to.equal(true);
  });

  it('the grip and the chip work from the keyboard; the grip hands focus to the bar', async () => {
    const { el, root, chip, grip } = await hidden({ attrs: 'idle-ms="60000"' });
    const actions = record(el, 'toolbar-action');
    chip.focus();
    await sendKeys({ press: 'Enter' });
    expect(actions).to.deep.equal([{ action: 'default-tool' }]);
    grip.focus();
    await sendKeys({ press: 'Enter' });
    await settle();
    expect([el.shown, document.activeElement], 'focus on the roving stop').to.deep.equal([
      true,
      item(root, 'brand'), // the first item since task 29.2
    ]);
  });

  it('through the page binding a chip tap returns to the default Tool, then reveals the bar', async () => {
    const { el, root, chip } = await hidden({ attrs: 'idle-ms="60000"' });
    expect(bindToolbar()).to.equal(true);
    const def = devicePointer().tool;
    expect([el.defaultTool, el.pointerFine]).to.deep.equal([def, devicePointer().fine]);
    el.trapTool.selectTool('afm');
    el.tool = 'afm';
    await settle();
    expect(chip.getAttribute('aria-label')).to.match(
      /^AFM tip, Push\/pull context\. Tap for the default tool$/,
    );
    tap(chip);
    await settle();
    expect(
      [el.trapTool.tool().id, el.tool, el.shown],
      'the default, the bar still hidden',
    ).to.deep.equal([def, def, false]);
    expect(chip.querySelector('app-icon').name, 'the chip shows the change').to.equal(def);
    expect(chip.getAttribute('aria-label')).to.match(/Tap to show the toolbar$/);
    tap(chip);
    await settle();
    expect(el.shown, 'at the default the bar reappears').to.equal(true);
    expect(item(root, def).getAttribute('aria-pressed')).to.equal('true');
  });

  it('Fit_View frames the Zoom_Fit, centred, through the page binding (Req 38.14)', async () => {
    const { el, root } = await mount();
    expect(bindToolbar()).to.equal(true);
    const actions = record(el, 'toolbar-action');
    const view = viewSettings();
    Object.assign(view, { zoom: 3, panX: 120, panY: -40 });
    const scale = SimState.pxPerPm;
    item(root, 'fit').click();
    expect(actions).to.deep.equal([{ action: 'fit' }]);
    expect([view.zoom, view.panX, view.panY], 'zoom 1 is the Zoom_Fit').to.deep.equal([1, 0, 0]);
    expect(SimState.pxPerPm, 'the fit scale is kept').to.equal(scale);
  });
});
