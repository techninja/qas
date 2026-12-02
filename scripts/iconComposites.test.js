/**
 * Composite icons (canvas-first-ui task 19.18): each `COMPOSITE_ICONS` entry
 * is built from Lucide glyphs that exist, keeps Lucide's stroke style, is
 * generated into src/icons.json under its own name and every UI_ICONS key
 * that maps to it, and resolves to non-empty SVG.
 *
 * **Validates: Requirements 16.4, 16.5, 16.6**
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { UI_ICONS } from '../src/utils/uiIcons.js';
import {
  COMPOSITE_ICONS,
  LUCIDE_DIR,
  composeIcon,
  composeParts,
  lucideElements,
} from './iconComposites.js';

const ICONS_JSON = resolve(dirname(fileURLToPath(import.meta.url)), '../src/icons.json');
const REBUILD = 'regenerate it with `node scripts/build-icons.js`';
const NAMES = Object.keys(COMPOSITE_ICONS);
/** @param {import('./iconComposites.js').CompositeIcon} def */
const glyphParts = (def) => def.parts.filter((p) => typeof p !== 'string');

test('the Default_Tools composites are defined and the tool icons use them', () => {
  assert.ok(Object.isFrozen(COMPOSITE_ICONS));
  for (const key of ['tweezer', 'afm', 'hand', 'slingshot']) {
    assert.ok(Object.hasOwn(COMPOSITE_ICONS, UI_ICONS[key]), `UI_ICONS.${key} → ${UI_ICONS[key]}`);
  }
  const unused = NAMES.filter((n) => !Object.values(UI_ICONS).includes(n));
  assert.deepEqual(unused, [], 'every composite backs a UI_ICONS key');
});

test('each composite combines existing Lucide glyphs under a name Lucide does not use', () => {
  for (const name of NAMES) {
    const def = COMPOSITE_ICONS[name];
    assert.match(name, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.ok(!existsSync(resolve(LUCIDE_DIR, `${name}.svg`)), `${name} shadows a Lucide glyph`);
    assert.ok(def.about.length > 0, `${name} says what it shows`);
    assert.ok(glyphParts(def).length > 0, `${name} uses at least one Lucide glyph`);
    for (const { glyph } of glyphParts(def))
      assert.ok(lucideElements(glyph).length > 0, `${name}: ${glyph}`);
  }
});

test("each composite keeps Lucide's stroke style: no fill or stroke overrides, 2-unit strokes", () => {
  for (const name of NAMES) {
    const svg = composeIcon(name);
    assert.doesNotMatch(
      svg,
      /\s(fill|stroke|stroke-linecap|stroke-linejoin)=/,
      `${name} overrides style`,
    );
    for (const part of glyphParts(COMPOSITE_ICONS[name])) {
      if ((part.scale ?? 1) === 1) continue;
      const width = composeParts([part]).match(/stroke-width="([\d.]+)"/)?.[1];
      assert.ok(
        Math.abs(Number(width) * /** @type {number} */ (part.scale) - 2) < 0.01,
        `${name}: ${part.glyph}`,
      );
    }
  }
});

test('composeParts places a glyph with translate, scale, rotate and pick', () => {
  const plus = lucideElements('plus');
  assert.equal(composeParts([{ glyph: 'plus' }]), plus.join(''));
  assert.equal(
    composeParts([
      { glyph: 'plus', x: 2, y: 3, scale: 0.5, rotate: 45, pick: [1] },
      '<path d="M1 1h1"/>',
    ]),
    `<g transform="translate(2 3) scale(0.5) rotate(45 12 12)" stroke-width="4">${plus[1]}</g><path d="M1 1h1"/>`,
  );
  assert.throws(() => composeParts([{ glyph: 'no-such-glyph' }]), /not found/);
  assert.throws(() => composeParts([{ glyph: 'plus', pick: [9] }]), /pick/);
  assert.throws(() => composeIcon('no-such-composite'), /Unknown composite/);
});

test('every composite is generated into src/icons.json and resolves to non-empty SVG', () => {
  assert.ok(existsSync(ICONS_JSON), `src/icons.json is missing; ${REBUILD}`);
  /** @type {Record<string, string>} */
  const icons = JSON.parse(readFileSync(ICONS_JSON, 'utf-8'));
  for (const name of NAMES) {
    const svg = composeIcon(name);
    assert.match(svg, /^<[a-z]+\s[^>]*>.*(\/|<\/g)>$/, `${name} composes to SVG elements`);
    assert.equal(icons[name], svg, `${name} is missing or stale; ${REBUILD}`);
    for (const [key, source] of Object.entries(UI_ICONS)) {
      if (source === name) assert.equal(icons[key], svg, `UI_ICONS.${key}; ${REBUILD}`);
    }
  }
});
