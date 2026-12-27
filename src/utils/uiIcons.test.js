/**
 * Icon_Set resolution: every icon name the Sandbox_UI uses (the keys of
 * UI_ICONS) resolves in the generated src/icons.json, and every source —
 * a Lucide glyph in lucide-static or a composite in
 * scripts/iconComposites.js — exists, so the build cannot skip it.
 *
 * **Validates: Requirements 16.1, 16.2, 16.6**
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { UI_ICONS } from './uiIcons.js';
import { COMPOSITE_ICONS, composeIcon, lucideElements } from '../../scripts/iconComposites.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const ICONS_JSON = resolve(ROOT, 'src/icons.json');
const LUCIDE_DIR = resolve(ROOT, 'node_modules/lucide-static/icons');
const REBUILD = 'regenerate it with `node scripts/build-icons.js` (runs on `npm install`)';

/** @param {string} source */
const isComposite = (source) => Object.hasOwn(COMPOSITE_ICONS, source);

/** SVG inner markup: starts with an element and ends closing one. @param {unknown} s */
const isSvgMarkup = (s) =>
  typeof s === 'string' && /^<[a-z]+\s[^>]*>/.test(s) && /(\/|<\/[a-z]+)>$/.test(s);

test('UI_ICONS is a frozen, non-empty map of kebab-case names to icon sources', () => {
  assert.ok(Object.isFrozen(UI_ICONS));
  const entries = Object.entries(UI_ICONS);
  assert.ok(entries.length > 0);
  for (const [name, source] of entries) {
    assert.match(name, /^[a-z0-9]+(-[a-z0-9]+)*$/, `app name "${name}"`);
    assert.match(source, /^[a-z0-9]+(-[a-z0-9]+)*$/, `source "${source}" for "${name}"`);
  }
});

test('every UI_ICONS source is a lucide-static glyph or a composite icon', () => {
  const missing = Object.entries(UI_ICONS)
    .filter(([, src]) => !isComposite(src) && !existsSync(resolve(LUCIDE_DIR, `${src}.svg`)))
    .map(([name, src]) => `${name} → ${src}`);
  assert.deepEqual(missing, [], `icon sources not found: ${missing.join(', ')}`);
});

test('every UI icon name resolves to SVG markup in src/icons.json', () => {
  assert.ok(existsSync(ICONS_JSON), `src/icons.json is missing; ${REBUILD}`);
  /** @type {Record<string, string>} */
  const icons = JSON.parse(readFileSync(ICONS_JSON, 'utf-8'));
  const unresolved = Object.keys(UI_ICONS).filter((name) => !isSvgMarkup(icons[name]));
  assert.deepEqual(unresolved, [], `not in src/icons.json: ${unresolved.join(', ')}; ${REBUILD}`);
});

test('each UI icon in src/icons.json is built from its mapped source', () => {
  /** @type {Record<string, string>} */
  const icons = JSON.parse(readFileSync(ICONS_JSON, 'utf-8'));
  for (const [name, source] of Object.entries(UI_ICONS)) {
    const want = isComposite(source) ? composeIcon(source) : lucideElements(source).join('');
    assert.equal(icons[name], want, `"${name}" is stale vs ${source}; ${REBUILD}`);
  }
});
