/**
 * Composite icons (canvas-first-ui task 19.18, Requirements 16.4–16.6).
 *
 * Where one Lucide glyph does not say what a Default_Tool does, the icon is
 * composed from Lucide (lucide-static) glyphs placed with a translate,
 * scale, or rotate inside one 24 × 24 viewBox, plus small custom strokes
 * drawn in Lucide's style (2-unit stroke, round caps and joins, no fill).
 * A scaled glyph's stroke width is divided by its scale, so every stroke
 * renders at Lucide's 2 units. `scripts/build-icons.js` writes each
 * composite into `src/icons.json` under its own name and under every
 * `UI_ICONS` key that maps to it; `app-icon` renders it unchanged.
 * `THIRD_PARTY_NOTICES.md` lists the Lucide glyphs each one is built from.
 *
 * @module scripts/iconComposites
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
export const LUCIDE_DIR = resolve(ROOT, 'node_modules/lucide-static/icons');
const ELEMENT = /<(path|line|circle|rect|polyline|ellipse)\s[^>]*\/>/g;

/**
 * A Lucide glyph placed in the composite: `x`/`y` is where the glyph's
 * 24 × 24 box's top-left corner lands, `scale` its size, `rotate` a turn in
 * degrees about the glyph centre, `pick` the indices of the glyph's
 * elements to keep (all when omitted).
 * @typedef {{ glyph: string, x?: number, y?: number, scale?: number,
 *   rotate?: number, pick?: number[] }} GlyphPart
 */

/**
 * @typedef {{ about: string, parts: Array<GlyphPart | string> }} CompositeIcon
 * `about` says what the picture shows; a string part is a custom element.
 */

/**
 * Composite name → design. Names must not be Lucide glyph names; each
 * design keeps at least one Lucide glyph. A Lucide `circle` scaled by
 * r / 10 to (cx − 1.2 r, cy − 1.2 r) is a circle of radius r at (cx, cy).
 * @type {Readonly<Record<string, CompositeIcon>>}
 */
export const COMPOSITE_ICONS = Object.freeze({
  'optical-tweezer': {
    about: 'a bead held in the narrow waist of a focused laser beam',
    parts: [
      '<path d="M4 2c0 6 3 7 3 10s-3 4-3 10"/>',
      '<path d="M20 2c0 6-3 7-3 10s3 4 3 10"/>',
      { glyph: 'circle', scale: 0.2, x: 9.6, y: 9.6 },
    ],
  },
  'afm-tip': {
    about: 'a cantilever on its holder with a sharp tip over an atom',
    parts: [
      '<rect x="2" y="3" width="6" height="5" rx="1"/>',
      '<path d="M8 5.5h12"/>',
      '<path d="m14 5.5 3 7 3-7"/>',
      { glyph: 'circle', scale: 0.25, x: 14, y: 15.5 },
    ],
  },
  'force-hand': {
    about: 'an open hand with a sparkle: a sandbox force, not a real instrument',
    parts: [
      { glyph: 'hand', scale: 0.8, x: 4.4, y: 4.4 },
      { glyph: 'sparkle', scale: 0.38, x: -0.5, y: -0.5 },
    ],
  },
  slingshot: {
    about: 'a slingshot fork with its band pulled back on a stone',
    parts: [
      '<path d="M12 14v8"/>',
      '<path d="M4 3v3a8 8 0 0 0 16 0V3"/>',
      '<path d="m4 3.5 5.6 3.9"/>',
      '<path d="m20 3.5-5.6 3.9"/>',
      { glyph: 'circle', scale: 0.2, x: 9.6, y: 6.1 },
    ],
  },
  'atom-plus': {
    about: 'an atom with a plus badge: add atoms',
    parts: [
      { glyph: 'atom', scale: 0.72 },
      { glyph: 'plus', scale: 0.43, x: 13.84, y: 13.34 },
    ],
  },
});

/**
 * The drawable elements of a Lucide glyph, in file order; empty when
 * lucide-static has no such glyph.
 * @param {string} name - Lucide glyph name.
 * @returns {string[]}
 */
export function lucideElements(name) {
  const file = resolve(LUCIDE_DIR, `${name}.svg`);
  return existsSync(file) ? (readFileSync(file, 'utf-8').match(ELEMENT) ?? []) : [];
}

/** @param {number} n */
const num = (n) => String(+n.toFixed(3));

/**
 * Place one glyph: a `<g>` with its transform and compensated stroke width.
 * @param {GlyphPart} part
 * @returns {string}
 */
function placeGlyph({ glyph, x = 0, y = 0, scale = 1, rotate = 0, pick }) {
  const all = lucideElements(glyph);
  if (!all.length) throw new Error(`Lucide glyph not found: ${glyph}`);
  const els = pick ? pick.map((i) => all[i]) : all;
  if (els.some((el) => !el)) throw new Error(`pick out of range for ${glyph}: ${pick}`);
  const transform = [
    x || y ? `translate(${num(x)} ${num(y)})` : '',
    scale !== 1 ? `scale(${num(scale)})` : '',
    rotate ? `rotate(${num(rotate)} 12 12)` : '',
  ].filter(Boolean);
  if (!transform.length) return els.join('');
  const width = scale !== 1 ? ` stroke-width="${num(2 / scale)}"` : '';
  return `<g transform="${transform.join(' ')}"${width}>${els.join('')}</g>`;
}

/**
 * Compose parts into the inner markup of one 24 × 24 icon.
 * @param {Array<GlyphPart | string>} parts
 * @returns {string}
 */
export function composeParts(parts) {
  return parts.map((part) => (typeof part === 'string' ? part : placeGlyph(part))).join('');
}

/**
 * The inner SVG markup of a named composite icon.
 * @param {string} name - A `COMPOSITE_ICONS` key.
 * @returns {string}
 */
export function composeIcon(name) {
  const def = COMPOSITE_ICONS[name];
  if (!def) throw new Error(`Unknown composite icon: ${name}`);
  return composeParts(def.parts);
}
