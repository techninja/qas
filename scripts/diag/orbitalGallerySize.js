/**
 * The size-comparison row of the Orbital_Gallery (`orbitalGallery.js`,
 * canvas-first-ui task 23.6, Req 31.28): the single atoms H, C, N, O, F, Na,
 * Cl and Ar injected side by side (`SIZE_ROW`, `sizeRow`) and drawn at one
 * zoom in every Cloud_Mode with the page's own per-atom display mapping
 * (task 23.2), once with only the cloud canvas and once with the
 * Size_Reference rings at ⟨r⟩ (`rendererSizeRing.js`). The rings draw on
 * #simCanvas, so that variant also shows its grid, the Nucleus_Markers and
 * the element labels.
 * @module scripts/diag/orbitalGallerySize
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ELEMENTS } from '#data/elements.js';
import { cloudRadius } from '#sim/splat/splatCharge.js';
import { ATOM_SYMBOLS, BOX, CENTRE, atom } from './orbitalGallerySubjects.js';
import { VARIANTS } from './orbitalGalleryStyle.js';
import * as G from './orbitalGalleryLayout.js';
import { canvasRect, frameAt, inject } from './orbitalGalleryDraw.js';

/** @typedef {import('playwright').Page} Page */

/**
 * The row: each atom gets a slot `reach` × its neutral ⟨r⟩ (`cloudRadius`)
 * on either side, `gap` pm from the next (the Density_Mode silhouette ends
 * at 1.465 ⟨r⟩, `splatDisplay.js`). At 0.38 px/pm, the zoom of the task
 * 23.2 size check, it fits the 1024 px canvas.
 */
export const SIZE_ROW = Object.freeze({
  key: 'size',
  title: 'Size comparison',
  ppm: 0.38,
  symbols: ATOM_SYMBOLS,
  radii: Object.freeze(ATOM_SYMBOLS.map((sym) => cloudRadius(ELEMENTS[sym].Z, 0))),
  reach: 1.5,
  gap: 40,
  margin: 12,
  variants: Object.freeze([
    { key: 'clouds', title: 'clouds only', rings: false },
    { key: 'rings', title: '+ ⟨r⟩ rings', rings: true },
  ]),
});

/**
 * The row as one injected subject: its atoms at `xPm` (from the row centre) on the x line through CENTRE.
 * @param {readonly number[]} xPm @returns {import('./orbitalGallerySubjects.js').Molecule}
 */
export const sizeRowMolecule = (xPm) => ({
  atoms: SIZE_ROW.symbols.map((sym, i) => atom(sym, [CENTRE[0] + xPm[i], CENTRE[1], CENTRE[2]])),
  bonds: [],
});

/** The size row's geometry: each atom's x (pm), the tile width and the caption marks (px). */
export const SIZE = G.sizeRow(SIZE_ROW.radii, SIZE_ROW);

/** The size row's sheet strip: one wide tile per variant, captioned at each atom. */
export const SIZE_STRIP = Object.freeze({
  count: SIZE_ROW.variants.length,
  width: SIZE.width,
  marks: SIZE.marks,
});

/** The size row's row label: its title, zoom and which tile is which variant. */
export const SIZE_LABEL = Object.freeze([
  SIZE_ROW.title,
  `${SIZE_ROW.ppm} px/pm`,
  ...SIZE_ROW.variants.map((v, i) => `${i ? 'right' : 'left'}: ${v.title}`),
]);

/** The size row as `gallery.json` records it (pm, one decimal). */
export const sizeRecord = () => ({
  ppm: SIZE_ROW.ppm,
  reach: SIZE_ROW.reach,
  gap: SIZE_ROW.gap,
  pageZoom: /** @type {number | null} */ (null),
  atoms: SIZE_ROW.symbols.map((sym, i) => ({
    sym,
    r: Math.round(10 * SIZE_ROW.radii[i]) / 10,
    x: Math.round(10 * SIZE.xPm[i]) / 10,
  })),
});

/**
 * Turn the Size_Reference rings on or off; #simCanvas shows over the clouds only while they are on.
 * @param {Page} page @param {boolean} on
 */
export const showRings = (page, on) =>
  page.evaluate(async (on) => {
    const S = (await import('/store/SimState.js')).default;
    S.showSizeRings = on;
    const id = 'orbital-gallery-sim';
    let s = /** @type {HTMLStyleElement | null} */ (document.getElementById(id));
    if (!s) {
      s = Object.assign(document.createElement('style'), { id });
      s.textContent = '#simCanvas { visibility: visible !important; }';
      document.head.append(s);
    }
    s.disabled = !on;
    await document.fonts.ready;
  }, on);

/**
 * Draw the size row in every sheet variant (Cloud_Mode and Lobe_Style) and
 * ring variant for renderer `r`, write its tiles under `out` and return them
 * keyed `sheet/size/variant`; problems and the page zoom go to `run`.
 * @param {Page} page @param {{ key: string, title: string, kind: string }} r
 * @param {{ problems: string[], sizeRow: ReturnType<typeof sizeRecord> }} run @param {string} out
 */
export async function captureSizeRow(page, r, run, out) {
  /** @type {Map<string, Buffer>} */
  const shots = new Map();
  await inject(page, sizeRowMolecule(SIZE.xPm), BOX);
  const rect = await canvasRect(page);
  if (SIZE.width > rect.width)
    run.problems.push(`${r.title} size row: ${SIZE.width} px is wider than the canvas`);
  for (const m of VARIANTS)
    for (const v of SIZE_ROW.variants) {
      await showRings(page, v.rings);
      const f = await frameAt(page, m.mode, SIZE_ROW.ppm, m.style);
      run.sizeRow.pageZoom = f.zoom;
      const late = f.stuck ? ' (no clouds within 2 s)' : '';
      if (f.stuck || f.kind !== r.kind || f.mode !== m.mode || f.lobeStyle !== m.style)
        run.problems.push(`${r.title} ${m.key} size ${v.key}: ${f.kind}, ${f.mode}${late}`);
      const png = await page.screenshot({ clip: G.centreClip(rect, SIZE.width, G.SHEET.tile) });
      writeFileSync(join(out, G.tileFile(r.key, m.key, SIZE_ROW.key, v.key)), png);
      shots.set(`${m.key}/${SIZE_ROW.key}/${v.key}`, png);
    }
  await showRings(page, false);
  return shots;
}
