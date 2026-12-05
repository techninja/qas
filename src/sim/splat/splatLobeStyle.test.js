/**
 * The Lobe_Style (canvas-first-ui task 25.1; Req 32.1–32.3, 32.6, 32.7,
 * design §25): `lobeStyleOf` knows the two styles and restores anything else
 * as the default Faithful_Lobe; the committed textbook fits are at or below
 * the Orbital_Fit_Bound; and the textbook lobe is cusped toward the nucleus
 * where the faithful egg is blunt (design Property 26), measured on the
 * Canvas fallback's CPU contour of each lobe's projected column at the iso
 * level, seen side on (splatLobeContour.js, as `.check/cfui-23.1/lobeStats`).
 * **Validates: Requirements 32.3, 32.6, 32.7**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ORBITAL_FIT_BOUND } from '#sim/splat/orbitalFits.js';
import { TEXTBOOK_FIT_WORST } from '#sim/splat/orbitalTextbookFits.js';
import { CONTOUR_RAYS, TILT_STEPS, contour, shapeIndex } from '#sim/splat/splatLobeContour.js';
import { lobeMixture } from '#sim/splat/splatOrbitals.js';
import {
  DEFAULT_LOBE_STYLE,
  LOBE_STYLE,
  LOBE_STYLES,
  lobeStyleOf,
} from '#sim/splat/splatLobeStyle.js';

/** Width of contour `p` (CONTOUR_RAYS points, the lobe axis along +x) across the line at `x`. @param {Float32Array} p @param {number} x */
function widthAt(p, x) {
  let [lo, hi] = [Infinity, -Infinity];
  for (let i = 0; i < CONTOUR_RAYS; i++) {
    const j = (i + 1) % CONTOUR_RAYS;
    const [x0, y0, x1, y1] = [p[2 * i], p[2 * i + 1], p[2 * j], p[2 * j + 1]];
    if ((x0 - x) * (x1 - x) > 0 || x0 === x1) continue;
    const y = y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    [lo, hi] = [Math.min(lo, y), Math.max(hi, y)];
  }
  return hi > lo ? hi - lo : 0;
}

/**
 * The side-on silhouette of a lobe's + phase at the iso level: its extent along the axis from
 * the end nearest the nucleus, and its width at 75 % of that length over its width at 25 %.
 * @param {number} Z @param {string} form  a hybrid kind or 'pz' @param {string} style
 */
function asymmetry(Z, form, style) {
  const mix = lobeMixture(Z, 0, form, false, style);
  assert.ok(mix, `${Z} ${form} ${style}: no lobe mixture`);
  const p = contour(shapeIndex(mix, 'atom'), 0, TILT_STEPS, LOBE_STYLE.iso);
  assert.ok(p, `${Z} ${form} ${style}: no contour`);
  const xs = Array.from({ length: CONTOUR_RAYS }, (_, k) => p[2 * k]);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const w = (/** @type {number} */ t) => widthAt(p, x0 + t * (x1 - x0));
  return { ratio: w(0.75) / w(0.25), x0, x1 };
}

test('lobeStyleOf: faithful (the default) and textbook; anything else falls back', () => {
  assert.deepEqual([...LOBE_STYLES], ['faithful', 'textbook']);
  assert.equal(DEFAULT_LOBE_STYLE, 'faithful');
  for (const s of LOBE_STYLES) assert.equal(lobeStyleOf(s), s);
  for (const v of [undefined, null, '', 'Textbook', 'egg', 1, true, ['textbook'], {}])
    assert.equal(lobeStyleOf(v), 'faithful', JSON.stringify(v));
});

test('the committed textbook fits are at or below the Orbital_Fit_Bound in every family', () => {
  for (const [fam, e] of Object.entries(TEXTBOOK_FIT_WORST))
    assert.ok(e > 0 && e <= ORBITAL_FIT_BOUND, `${fam}: ${e}`);
});

test('Property 26: the textbook lobe is cusped toward the nucleus, the faithful egg is not', () => {
  // Feature: canvas-first-ui, Property 26: The textbook lobe is cusped toward the nucleus
  for (const [sym, Z] of /** @type {const} */ ([
    ['C', 6],
    ['N', 7],
    ['O', 8],
  ]))
    for (const form of ['sp', 'sp2', 'sp3', 'pz']) {
      const tb = asymmetry(Z, form, 'textbook');
      const fa = asymmetry(Z, form, 'faithful');
      assert.ok(tb.ratio > 1, `${sym} ${form} textbook w75/w25 ${tb.ratio}`);
      assert.ok(fa.ratio < 1, `${sym} ${form} faithful w75/w25 ${fa.ratio}`);
      // Both lobes start near the nucleus and reach about ⟨r⟩: the size follows the element.
      assert.ok(tb.x0 < 0.3 * tb.x1 && fa.x0 < 0.3 * fa.x1, `${sym} ${form} near end`);
      assert.ok(tb.x1 > fa.x1 && tb.x1 < 1.6 * fa.x1, `${sym} ${form} far ends ${tb.x1}, ${fa.x1}`);
    }
});
