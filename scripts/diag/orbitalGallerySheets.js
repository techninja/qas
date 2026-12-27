/**
 * The Orbital_Gallery's sheets (`orbitalGallery.js`, canvas-first-ui tasks
 * 21.6, 23.6 and 25.1): the grid of the subject rows at each zoom over the
 * size-comparison strip, and per renderer the Lobe_Style comparison sheet
 * (`orbitalGalleryStyle.js`) then one sheet per variant (a Cloud_Mode in a
 * Lobe_Style), composed from the captured tiles.
 * @module scripts/diag/orbitalGallerySheets
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SUBJECTS, ZOOMS } from './orbitalGallerySubjects.js';
import * as G from './orbitalGalleryLayout.js';
import { composeSheet } from './orbitalGalleryDraw.js';
import * as Size from './orbitalGallerySize.js';
import { VARIANTS, writeStyleSheet } from './orbitalGalleryStyle.js';

/** The variant sheets' rows (each section at each zoom), grid and caption texts. */
export const ROWS = G.sheetRows(SUBJECTS, ZOOMS);
const cols = Math.max(...ROWS.map((r) => r.subjects.length));
export const LAYOUT = G.sheetLayout({ rows: ROWS.length, cols, strip: Size.SIZE_STRIP });
/** The text of each caption: the subject over a square tile, the atom over a size-row mark. */
export const CAPTIONS = LAYOUT.captions.map((p) =>
  p.row < ROWS.length ? (ROWS[p.row].subjects[p.col]?.label ?? '') : Size.SIZE_ROW.symbols[p.k],
);

/**
 * Compose and write renderer `r`'s sheets from its tiles `shots` (keyed `sheet/zoom/subject`),
 * recording each in `run.sheets` and its path in `written`.
 * @param {import('playwright').BrowserContext} context @param {{ key: string, title: string }} r
 * @param {Map<string, Buffer>} shots
 * @param {{ out: string, run: { sheets: { file: string, title: string }[] }, written: string[] }} o
 */
export async function writeSheets(context, r, shots, { out, run, written }) {
  const blank = await context.newPage();
  const b64 = (/** @type {string} */ k) => shots.get(k)?.toString('base64') ?? null;
  const style = await writeStyleSheet(blank, r, b64, out);
  run.sheets.push({ file: style.file, title: `${style.title} · ${r.title}` });
  written.push(join(out, style.file));
  for (const m of VARIANTS) {
    const file = G.sheetFile(m.key, r.key);
    const title = `Orbital_Gallery · ${m.title} · ${r.title}`;
    const tiles = [
      ...ROWS.map((row) => row.subjects.map((s) => b64(`${m.key}/${row.zoom.key}/${s.key}`))),
      Size.SIZE_ROW.variants.map((v) => b64(`${m.key}/${Size.SIZE_ROW.key}/${v.key}`)),
    ];
    const rowLabels = [...ROWS.map((x) => x.label), [...Size.SIZE_LABEL]];
    const png = await composeSheet(blank, {
      L: LAYOUT,
      title,
      rowLabels,
      captions: CAPTIONS,
      tiles,
    });
    writeFileSync(join(out, file), Buffer.from(png, 'base64'));
    run.sheets.push({ file, title: `${m.title} · ${r.title}` });
    written.push(join(out, file));
  }
  await blank.close();
}
