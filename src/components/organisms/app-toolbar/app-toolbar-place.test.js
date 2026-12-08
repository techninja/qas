/**
 * The Place_Tool and the Element_Palette in the bound toolbar (task 30.1; Req 17): the Build
 * group holds Place (44 px, pressed and expanded); Place opens the palette, the Element_Table in
 * palette order starting on the first element; a touch tap or the keyboard (Tab, arrows, Enter,
 * Escape) arms an element, closes the palette, and hands focus back to Place; every palette
 * control is a named 44 px button; the Spawn selects stay in step; the autohidden Tool_Chip
 * shows the armed element.
 * **Validates: Requirements 37.1, 37.2, 37.7, 38.11, 38.16**
 */
import { expect } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { bindToolbar } from '#pages/sandbox/sandboxEventsToolbar.js';
import { armed, bindPalette } from '#pages/sandbox/sandboxPalette.js';
import { item, mount, settle, setup, unmount } from './appToolbarTestKit.js';

const options = (list) => list.map((v) => `<option value="${v}">${v}</option>`).join('');
const CONTENT = `<div data-tb-popover="spawn"><select id="spawnElementSelect">${options(EL_SYMBOLS)}</select>
  <select id="spawnChargeSelect">${options([0, 1, -1])}</select></div>
  <div id="elementPalette" data-tb-popover="place"></div>`;
const box = (/** @type {Element} */ e) => e.getBoundingClientRect();
let el, root;
const palette = () => /** @type {HTMLElement} */ (root.querySelector('[data-tb-palette]'));
const cells = () => [...palette().querySelectorAll('[data-palette-el]')];
const syms = () => cells().map((b) => /** @type {HTMLElement} */ (b).dataset.paletteEl);
const pressed = () => cells().filter((b) => b.getAttribute('aria-pressed') === 'true');
const aria = (/** @type {Element} */ b) =>
  ['pressed', 'expanded'].map((a) => b.getAttribute(`aria-${a}`));
const $ = (/** @type {string} */ id) =>
  /** @type {HTMLSelectElement} */ (document.getElementById(id));
/** Choose `v` in the Spawn popover's select `id`, as a user does. */
const change = (/** @type {string} */ id, /** @type {string} */ v) => {
  $(id).value = v;
  $(id).dispatchEvent(new Event('change'));
};
/** A touch tap: pointerdown and pointerup at the centre, then the click. */
function tap(/** @type {HTMLElement} */ b) {
  const r = box(b);
  const at = { clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, bubbles: true };
  for (const type of ['pointerdown', 'pointerup'])
    b.dispatchEvent(new PointerEvent(type, { ...at, pointerId: 3, pointerType: 'touch' }));
  b.click();
}

describe('app-toolbar Place_Tool and Element_Palette', () => {
  before(setup);
  beforeEach(async () => {
    localStorage.removeItem('ui.palette');
    ({ el, root } = await mount({ content: CONTENT }));
    expect(bindToolbar()).to.equal(true);
    bindPalette();
    await settle();
  });
  afterEach(unmount);

  it('draws the Build group, after Push/pull, with the Place_Tool in it (Req 38.11, 37.7)', () => {
    const groups = [...root.querySelectorAll('.tb-tools > [role="group"]')];
    const names = groups.map((g) => g.getAttribute('aria-label')).join();
    expect(names).to.equal('Explore,Push/pull,Build');
    const place = item(root, 'place');
    expect(groups[2].contains(place)).to.equal(true);
    expect(place.getAttribute('aria-label')).to.equal(
      'Place atoms: choose an element, then tap empty space',
    );
    expect(aria(place)).to.deep.equal(['false', 'false']);
    expect(place.getAttribute('aria-controls')).to.equal(palette().id);
    expect(Math.min(box(place).width, box(place).height)).to.be.at.least(44);
    expect(item(root, 'hand').hasAttribute('aria-expanded'), 'only Place opens a palette').to.equal(
      false,
    );
  });

  it('opens the palette on Place, starting on the first element; a touch tap arms and closes it', async () => {
    const place = item(root, 'place');
    place.click();
    await settle();
    expect([el.tool, el.trapTool.tool().id, el.popover]).to.deep.equal(['place', 'place', 'place']);
    expect([...aria(place), palette().hidden]).to.deep.equal(['true', 'true', false]);
    expect(syms(), 'the Element_Table, no recent yet').to.deep.equal(EL_SYMBOLS);
    expect(
      pressed().map((b) => b.dataset.paletteEl),
      'starts on H',
    ).to.deep.equal(['H']);
    const all = [...palette().querySelectorAll('button')];
    expect(all.length).to.equal(EL_SYMBOLS.length + 3);
    for (const b of all) {
      const r = box(b);
      expect(Math.min(r.width, r.height), b.outerHTML).to.be.at.least(44);
      expect(b.getAttribute('aria-label'), b.outerHTML).to.match(/^(\w+ \(\w+\)|Charge \S+)$/);
    }
    expect(cells()[3].getAttribute('aria-label')).to.equal('Oxygen (O)');
    const p = box(palette());
    expect([p.left >= 0, p.right <= 1280], `inside the mount: ${p.left}..${p.right}`).to.deep.equal(
      [true, true],
    );
    tap(/** @type {HTMLElement} */ (cells()[3]));
    await settle();
    const now = () => [el.popover, palette().hidden, el.element, armed().symbol, armed().charge];
    expect([...now(), $('spawnElementSelect').value]).to.deep.equal(['', true, 'O', 'O', 0, 'O']);
    tap(/** @type {HTMLElement} */ (palette().querySelector('[data-palette-q="-1"]')));
    expect([armed().charge, $('spawnChargeSelect').value], 'the select follows').to.deep.equal([
      -1,
      '-1',
    ]);
    change('spawnElementSelect', 'Na');
    change('spawnChargeSelect', '0');
    expect(now(), 'and leads it back').to.deep.equal(['', true, 'Na', 'Na', 0]);
  });

  it('works from the keyboard: Tab into the palette, arrows move, Enter arms, Escape closes', async () => {
    const place = item(root, 'place');
    place.focus();
    await sendKeys({ press: 'Enter' });
    await settle();
    expect(el.popover).to.equal('place');
    const start = armed().symbol;
    const at = () => document.activeElement?.getAttribute('data-palette-el');
    await sendKeys({ press: 'Tab' });
    expect(at(), 'Tab reaches the armed one').to.equal(start);
    await sendKeys({ press: 'ArrowRight' });
    const next = syms()[syms().indexOf(start) + 1];
    expect(at()).to.equal(next);
    await sendKeys({ press: 'Enter' });
    await settle();
    expect([armed().symbol, el.popover, document.activeElement]).to.deep.equal([next, '', place]);
    await sendKeys({ press: 'Enter' }); // Place again: the palette reopens
    await settle();
    expect(el.popover).to.equal('place');
    await sendKeys({ press: 'Escape' });
    await settle();
    expect([el.popover, document.activeElement]).to.deep.equal(['', place]);
    item(root, 'hand').click();
    place.click();
    await settle();
    item(root, 'afm').click();
    await settle();
    expect(el.popover, 'another Tool closes the palette').to.equal('');
  });

  it('shows the armed element on the Tool_Chip while autohidden (Req 38.16)', async () => {
    item(root, 'place').click();
    await settle();
    tap(/** @type {HTMLElement} */ (cells().find((b) => b.dataset.paletteEl === 'C')));
    el.shown = false;
    await settle();
    const chip = /** @type {HTMLElement} */ (el.querySelector('[data-tb-chip]'));
    expect(chip.querySelector('.tb-chip-el')?.textContent).to.equal('C');
    expect(chip.getAttribute('aria-label')).to.match(/^Place C, Build context\. Tap for/);
  });
});
