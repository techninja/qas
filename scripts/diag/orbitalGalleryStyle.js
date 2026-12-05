/**
 * The Lobe_Style comparison sheet of the Orbital_Gallery
 * (`orbitalGallery.js`, canvas-first-ui task 25.1, Req 32.15): the single
 * atoms and the molecules at the close zoom in Orbitals_Mode, each section's
 * Faithful_Lobe row directly above its Textbook_Lobe row, so each subject's
 * egg and teardrop sit one above the other. It is composed from the tiles
 * the variant sheets already captured.
 * @module scripts/diag/orbitalGalleryStyle
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { drawsLobes } from '#sim/splat/splatCloudMode.js';
import { DEFAULT_LOBE_STYLE, LOBE_STYLES } from '#sim/splat/splatLobeStyle.js';
import { MODES, MODE_TITLE, SUBJECTS, ZOOMS } from './orbitalGallerySubjects.js';
import * as G from './orbitalGalleryLayout.js';
import { composeSheet } from './orbitalGalleryDraw.js';

/** The Lobe_Styles (Req 32.15), the default (Faithful) first. */
export const STYLES = Object.freeze(
  LOBE_STYLES.map((key) => ({
    key,
    title: `${key === 'textbook' ? 'Textbook' : 'Faithful'}_Lobe${key === DEFAULT_LOBE_STYLE ? ' (default)' : ''}`,
  })),
);
/**
 * The sheets drawn: every Cloud_Mode in the default Lobe_Style (its file key the mode's, as
 * before task 25.1), then each Cloud_Mode the Lobe_Style changes (Combined, Orbitals) in the
 * other style, keyed `<mode>-<style>`.
 */
export const VARIANTS = Object.freeze([
  ...MODES.map((m) => ({ key: m.key, mode: m.key, style: DEFAULT_LOBE_STYLE, title: m.title })),
  ...MODES.filter((m) => drawsLobes(m.key)).flatMap((m) =>
    STYLES.filter((s) => s.key !== DEFAULT_LOBE_STYLE).map((s) => ({
      key: `${m.key}-${s.key}`,
      mode: m.key,
      style: s.key,
      title: `${MODE_TITLE[/** @type {keyof typeof MODE_TITLE} */ (m.key)]} · ${s.title}`,
    })),
  ),
]);

/** What the comparison sheet shows: its Cloud_Mode, zoom, file key and title. */
export const STYLE_SHEET = Object.freeze({
  mode: 'orbitals',
  zoom: 'close',
  key: 'lobe-style',
  title: 'Lobe_Style: Faithful_Lobe and Textbook_Lobe',
});

/**
 * The sheet's rows: per section, one per Lobe_Style (the default first), each with the variant
 * (a VARIANTS key) its tiles come from and its row label.
 * @param {import('./orbitalGallerySubjects.js').Subject[]} [subjects]
 */
export function styleRows(subjects = SUBJECTS) {
  const zoom = /** @type {(typeof ZOOMS)[number]} */ (
    ZOOMS.find((z) => z.key === STYLE_SHEET.zoom)
  );
  return G.sheetRows(subjects, [zoom]).flatMap((row) =>
    STYLES.map((st) => {
      const v = VARIANTS.find((x) => x.mode === STYLE_SHEET.mode && x.style === st.key);
      // Short lines: the row label column is SHEET.left (170 px) wide.
      const label = [
        row.label[0],
        st.title.replace(' (default)', ''),
        `Orbitals · ${zoom.ppm} px/pm`,
      ];
      return { section: row.section, variant: v?.key ?? '', subjects: row.subjects, label };
    }),
  );
}

/**
 * Compose and write renderer `r`'s comparison sheet from its tiles (`b64` of a
 * `sheet/zoom/subject` key) on the blank `page`; returns its file and title.
 * @param {import('playwright').Page} page @param {{ key: string, title: string }} r
 * @param {(key: string) => string | null} b64 @param {string} out
 */
export async function writeStyleSheet(page, r, b64, out) {
  const rows = styleRows();
  const cols = Math.max(...rows.map((x) => x.subjects.length));
  const L = G.sheetLayout({ rows: rows.length, cols });
  const captions = L.captions.map((p) => rows[p.row].subjects[p.col]?.label ?? '');
  const tiles = rows.map((row) =>
    row.subjects.map((s) => b64(`${row.variant}/${STYLE_SHEET.zoom}/${s.key}`)),
  );
  const title = `Orbital_Gallery · ${STYLE_SHEET.title} · ${r.title}`;
  const rowLabels = rows.map((x) => x.label);
  const png = await composeSheet(page, { L, title, rowLabels, captions, tiles });
  const file = G.sheetFile(STYLE_SHEET.key, r.key);
  writeFileSync(join(out, file), Buffer.from(png, 'base64'));
  return { file, title: STYLE_SHEET.title };
}
