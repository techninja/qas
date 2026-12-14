/**
 * The Radiation context's Toolbar items (subatomic-expansion tasks 3.13 and
 * 3.28; Req 17.1, 17.8, 34.9): the Radioactive_Source and the Geiger_Counter
 * are Tools in the Radiation group after Build, followed by the
 * Cloud_Chamber_View toggle, with short labels and resolving icons; the
 * source opens its palette by the TOOL_POPOVERS rule (and another Tool closes
 * it); the toggle is pressed while `cloudChamber` is on; while `radiationWhy`
 * is set all three are disabled with the reason in their name (the
 * canvas-first-ui task 31.2 pattern), and nothing else is.
 * **Validates: Requirements 17.1, 17.8, 34.9**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ITEM_BY_KEY, TOOLBAR_ITEMS, toolbarFace } from './toolbarItems.js';
import { CHAMBER_ITEM, GEIGER_ITEM, RADIATION_ITEMS, SOURCE_ITEM } from './toolbarRadiation.js';
import { radiationFace } from './toolbarRadiation.js';
import { SOURCE_PALETTE_ID, TOOL_POPOVERS, toolPopover, toolPopoverId } from './toolbarPlace.js';
import { contextOf } from './toolbarContexts.js';
import { itemText } from './toolbarText.js';
import { UI_ICONS } from './uiIcons.js';

const VIEW = { tool: 'hand', audio: false, paused: false, autohide: false, popover: '', drawerOpen: false }; // prettier-ignore
const WHY = 'This scene has the subatomic layer off';

test('the two Tools and the chamber toggle follow Build in the Radiation group', () => {
  const keys = TOOLBAR_ITEMS.map((it) => it.key);
  assert.deepEqual(keys.slice(keys.indexOf('undo'), keys.indexOf('undo') + 4), [
    'undo',
    'source',
    'geiger',
    'chamber',
  ]);
  assert.deepEqual(RADIATION_ITEMS, [SOURCE_ITEM, GEIGER_ITEM, CHAMBER_ITEM]);
  for (const it of RADIATION_ITEMS) {
    assert.deepEqual(
      [it.kind, contextOf(it.key)?.label, ITEM_BY_KEY[it.key]],
      [it === CHAMBER_ITEM ? 'toggle' : 'tool', 'Radiation', it],
    );
    assert.ok(Object.hasOwn(UI_ICONS, it.icon), it.icon);
  }
  assert.deepEqual(
    ['source', 'geiger', 'chamber'].map((k) => itemText(k)),
    ['Source', 'Geiger', 'Tracks'],
  );
  assert.match(SOURCE_ITEM.label, /^Radioactive source: pick α, β or γ/);
  assert.equal(CHAMBER_ITEM.label, 'Cloud chamber view: show only the particle tracks');
});

test('the source opens its palette by the TOOL_POPOVERS rule; another Tool closes it', () => {
  assert.deepEqual(TOOL_POPOVERS, { place: 'toolbarPalette', source: SOURCE_PALETTE_ID });
  assert.deepEqual([toolPopoverId('source'), toolPopoverId('geiger')], [SOURCE_PALETTE_ID, null]);
  const host = { popover: '' };
  toolPopover(host, 'source');
  assert.equal(host.popover, 'source');
  assert.deepEqual(toolbarFace(SOURCE_ITEM, { ...VIEW, tool: 'source', popover: 'source' }), {
    ...{ icon: 'source', label: SOURCE_ITEM.label, disabled: false, pressed: true, expanded: true },
  });
  toolPopover(host, 'place');
  assert.equal(host.popover, 'place', 'one Tool palette for another');
  toolPopover(host, 'geiger');
  assert.equal(host.popover, '', 'a Tool with none closes it');
  host.popover = 'brand';
  toolPopover(host, 'geiger');
  assert.equal(host.popover, 'brand', 'any other popover stays');
  assert.equal(toolbarFace(GEIGER_ITEM, VIEW).expanded, undefined);
});

test('the chamber toggle is pressed while cloudChamber is on, and never selects a Tool', () => {
  const off = toolbarFace(CHAMBER_ITEM, VIEW);
  assert.deepEqual(off, { icon: 'chamber', label: CHAMBER_ITEM.label, disabled: false, pressed: false }); // prettier-ignore
  assert.equal(toolbarFace(CHAMBER_ITEM, { ...VIEW, cloudChamber: true }).pressed, true);
  assert.equal(toolbarFace(SOURCE_ITEM, { ...VIEW, cloudChamber: true }).pressed, false);
  assert.equal(toolPopoverId('chamber'), null);
  assert.equal(UI_ICONS.chamber, 'line-squiggle');
});

test('while radiationWhy is set the Radiation items are disabled and say why; nothing else is', () => {
  const off = { ...VIEW, radiationWhy: WHY };
  for (const it of RADIATION_ITEMS) {
    const f = toolbarFace(it, off);
    assert.deepEqual([f.disabled, f.label], [true, `${it.label}, unavailable. ${WHY}`]);
    assert.equal(toolbarFace(it, VIEW).disabled, false);
  }
  const others = TOOLBAR_ITEMS.filter((i) => !RADIATION_ITEMS.includes(i));
  for (const it of others)
    assert.equal(toolbarFace(it, { ...off, paused: true, canUndo: true }).disabled, false, it.key);
  const f = { icon: 'x', label: 'L', disabled: false };
  assert.equal(radiationFace(f, 'hand', off), f, 'another item is left as it was');
});
