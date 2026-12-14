/**
 * Browser tests for <app-toolbar> (task 9.2): the Default_Tools as named
 * 44 px Icon_Set buttons, docked at the top on first load (Req 2.1, 4.1,
 * 16.1, 17.1, 17.5); Tool selection through `trapTool.selectTool` with the
 * active-tool indicator (4.3–4.5); actions, a popover (the About_Sheet; the
 * Spawn popover is retired, task 34.1), pause/step state; and no
 * transitions under Reduced_Motion (2.5, 17.3).
 */
import { expect } from '@open-wc/testing';
import { emulateMedia, sendMouse } from '@web/test-runner-commands';
import { UI_ICONS } from '#utils/uiIcons.js';
import { TOOLBAR_BUTTONS } from '#utils/toolbarItems.js';
import { ABOUT_ID } from './appToolbarBrand.js';
import {
  LAYER,
  item,
  mount,
  mountAt,
  record,
  settle,
  setup,
  unmount,
} from './appToolbarTestKit.js';

const POPOVER =
  '<div data-tb-popover="brand"><button type="button" class="pc">About</button></div>';

describe('app-toolbar', () => {
  before(setup);
  afterEach(unmount);

  it('renders every Default_Tool as a named 44 px Icon_Set button, docked at the top', async () => {
    // The whole row fits a 1600 px layer (1440 px until the Radiation group, subatomic task
    // 3.13); at 1280 px the least-used controls overflow (app-toolbar-compact.test.js).
    const width = 1600;
    const { root } = await mountAt(width, undefined, 900);
    const tools = root.querySelector('[role="toolbar"]');
    expect(tools.getAttribute('aria-label')).to.equal('Sandbox tools');
    const keys = [...tools.querySelectorAll('[data-toolbar-item]')].map(
      (b) => b.dataset.toolbarItem,
    );
    // The Panels_Menu item shows only while a panel is closed (task 29.3, app-toolbar-panes.test.js).
    expect(keys).to.deep.equal(TOOLBAR_BUTTONS.map((b) => b.key).filter((k) => k !== 'panes'));
    for (const b of root.querySelectorAll('button')) {
      const name = b.getAttribute('aria-label');
      expect(name, b.outerHTML).to.match(/\S/);
      expect(Math.min(b.offsetWidth, b.offsetHeight), name).to.be.at.least(44);
      const icon = b.querySelector('app-icon');
      expect(icon && Object.hasOwn(UI_ICONS, icon.name), `${name} icon`).to.equal(true);
    }
    const sling = item(root, 'slingshot');
    expect(sling.tagName, 'the Slingshot is a Tool button, not a hint').to.equal('BUTTON');
    expect(sling.getAttribute('aria-label')).to.match(/drag an atom/i);
    expect(sling.querySelector('app-icon').name).to.equal('slingshot');
    const r = root.getBoundingClientRect();
    expect(r.top).to.equal(8);
    expect(Math.abs(r.left + r.width / 2 - width / 2)).to.be.at.most(1);
    expect(r.right <= width && r.left >= 0, 'inside the layer').to.equal(true);
  });

  it('selects Tools through trapTool.selectTool and shows the active Tool', async () => {
    const mounted = await mount();
    const { el, trapTool, storage } = mounted;
    let { root } = mounted;
    const calls = [];
    const select = trapTool.selectTool;
    trapTool.selectTool = (id) => (calls.push(id), select(id));
    const changes = record(el, 'toolchange');
    const pressed = () =>
      ['tweezer', 'afm', 'slingshot'].map((k) => item(root, k).getAttribute('aria-pressed'));
    expect(pressed()).to.deep.equal(['true', 'false', 'false']);
    expect(root.querySelector('[data-tb-status]').textContent).to.contain('Optical tweezer');
    item(root, 'afm').click();
    await settle();
    expect(calls).to.deep.equal(['afm']);
    expect([trapTool.tool().id, storage.map.get('ui.tool')]).to.deep.equal(['afm', '"afm"']);
    expect(pressed()).to.deep.equal(['false', 'true', 'false']);
    expect(changes).to.deep.equal([{ tool: 'afm' }]);
    expect(root.querySelector('[data-tb-status]').textContent).to.contain('AFM tip');
    item(root, 'slingshot').click();
    await settle();
    expect([trapTool.tool().id, storage.map.get('ui.tool')]).to.deep.equal([
      'slingshot',
      '"slingshot"',
    ]);
    expect(pressed()).to.deep.equal(['false', 'false', 'true']);
    expect(root.querySelector('[data-tb-status]').textContent).to.contain('Slingshot');
    ({ root } = await mount({ storage }));
    expect(pressed(), 'restored from ui.tool').to.deep.equal(['false', 'false', 'true']);
  });

  it('fires toolbar-action, toggles the About_Sheet popover, and closes it on Escape or an outside press', async () => {
    const { el, root } = await mount({ content: POPOVER });
    const actions = record(el, 'toolbar-action');
    item(root, 'hot').click();
    item(root, 'spark').click();
    expect(actions).to.deep.equal([{ action: 'hot' }, { action: 'spark' }]);
    const pop = root.querySelector('[data-tb-about]');
    const brand = item(root, 'brand');
    expect([pop.id, brand.getAttribute('aria-controls')]).to.deep.equal([ABOUT_ID, ABOUT_ID]);
    expect(pop.querySelector('[data-tb-popover="brand"] .pc'), 'content adopted').to.exist;
    expect([pop.hidden, brand.getAttribute('aria-expanded')]).to.deep.equal([true, 'false']);
    brand.click();
    await settle();
    expect([pop.hidden, brand.getAttribute('aria-expanded')]).to.deep.equal([false, 'true']);
    pop.querySelector('.pc').focus();
    pop
      .querySelector('.pc')
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    expect([pop.hidden, document.activeElement]).to.deep.equal([true, brand]);
    brand.click();
    await settle();
    await sendMouse({ type: 'click', position: [LAYER.width / 2, LAYER.height - 20] });
    await settle();
    expect(pop.hidden, 'closed by an outside press').to.equal(true);
  });

  it('mirrors pause, audio, and drawer state, and steps only while paused', async () => {
    const { el, root } = await mount({ attrs: 'drawer="devDrawer"' });
    const actions = record(el, 'toolbar-action');
    const step = item(root, 'step');
    expect(step.getAttribute('aria-disabled')).to.equal('true');
    step.click();
    expect(actions, 'no step while running').to.deep.equal([]);
    expect(item(root, 'pause').getAttribute('aria-label')).to.equal('Pause');
    Object.assign(el, { paused: true, audio: true, drawerOpen: true });
    await settle();
    expect(step.hasAttribute('aria-disabled')).to.equal(false);
    step.click();
    expect(actions).to.deep.equal([{ action: 'step' }]);
    expect(item(root, 'pause').getAttribute('aria-label')).to.equal('Play');
    expect(item(root, 'pause').querySelector('app-icon').name).to.equal('play');
    expect(item(root, 'audio').getAttribute('aria-pressed')).to.equal('true');
    expect(item(root, 'audio').querySelector('app-icon').name).to.equal('audio-on');
    const dev = item(root, 'developer');
    expect([dev.getAttribute('aria-expanded'), dev.getAttribute('aria-controls')]).to.deep.equal([
      'true',
      'devDrawer',
    ]);
    expect(
      item(root, 'lab').hasAttribute('aria-expanded'),
      'Lab ARIA is left to bindLabGallery',
    ).to.equal(false);
  });

  it('shows and hides without a transition under Reduced_Motion', async () => {
    const { el, root } = await mount();
    const btns = [...root.querySelectorAll('.tb-btn')];
    expect(getComputedStyle(root).transitionDuration).to.not.match(/^0s(, 0s)*$/);
    await emulateMedia({ reducedMotion: 'reduce' });
    try {
      for (const n of [root, ...btns])
        expect(getComputedStyle(n).transitionDuration).to.match(/^0s(, 0s)*$/);
      el.shown = false;
      await settle();
      expect(getComputedStyle(root).opacity).to.equal('0');
      expect(getComputedStyle(root).transform).to.equal('none');
    } finally {
      await emulateMedia({ reducedMotion: 'no-preference' });
    }
  });
});
