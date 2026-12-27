#!/usr/bin/env node

/**
 * Extracts SVG path data from lucide-static for icons used in the app, and
 * composes the composite icons (`scripts/iconComposites.js`, task 19.18).
 * Generates src/icons.json — loaded by app-icon at runtime.
 * Runs on `npm postinstall`.
 */

import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { UI_ICONS } from '../src/utils/uiIcons.js';
import { COMPOSITE_ICONS, composeIcon, lucideElements } from './iconComposites.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const OUT = resolve(ROOT, 'src/icons.json');

/**
 * Icons used in the app — app name → lucide name. Keyed by app name (the
 * icons.json key) so one Lucide glyph can back several app names. The
 * canvas-first Sandbox_UI set lives in `src/utils/uiIcons.js` (documented
 * there, one place for the build and the UI) and is merged in last.
 */
const ICON_MAP = {
  plus: 'plus',
  check: 'check',
  trash: 'trash-2',
  x: 'x',
  edit: 'pencil',
  chevron: 'chevron-right',
  folder: 'folder',
  grip: 'grip-vertical',
  list: 'list',
  grid: 'layout-grid',
  filter: 'filter',
  settings: 'settings',
  pointer: 'mouse-pointer',
  pen: 'pen-tool',
  rect: 'square',
  circle: 'circle',
  line: 'minus',
  shapes: 'shapes',
  cloud: 'cloud',
  database: 'database',
  diamond: 'diamond',
  hexagon: 'hexagon',
  document: 'file-text',
  'arrow-right': 'arrow-right',
  cylinder: 'cylinder',
  server: 'server',
  monitor: 'monitor',
  globe: 'globe',
  lock: 'lock',
  shield: 'shield',
  user: 'user',
  cpu: 'cpu',
  wifi: 'wifi',
  zap: 'zap',
  box: 'box',
  star: 'star',
  text: 'type',
  ...UI_ICONS,
};

/**
 * Inner SVG markup for an icon source: a composite (`scripts/iconComposites.js`)
 * or a single Lucide glyph. `null` (with a warning) when a glyph is missing.
 * @param {string} source - A `COMPOSITE_ICONS` name or a Lucide glyph name.
 * @returns {string|null}
 */
function innerFor(source) {
  try {
    if (Object.hasOwn(COMPOSITE_ICONS, source)) return composeIcon(source);
  } catch (err) {
    console.warn(`⚠ Composite ${source}: ${/** @type {Error} */ (err).message}`);
    return null;
  }
  const inner = lucideElements(source).join('');
  if (!inner) console.warn(`⚠ Icon not found: ${source}`);
  return inner || null;
}

mkdirSync(dirname(OUT), { recursive: true });

/** @type {Record<string, string>} */
const icons = {};
let count = 0;

// Composites under their own names first, then every app name (a UI_ICONS
// key may map to a composite name).
const sources = {
  ...Object.fromEntries(Object.keys(COMPOSITE_ICONS).map((n) => [n, n])),
  ...ICON_MAP,
};
for (const [appName, source] of Object.entries(sources)) {
  const inner = innerFor(source);
  if (inner === null) continue;
  icons[appName] = inner;
  count++;
}

writeFileSync(OUT, JSON.stringify(icons, null, 2));
console.log(
  `✓ Built ${count} icons (${Object.keys(COMPOSITE_ICONS).length} composites) → src/icons.json`,
);
