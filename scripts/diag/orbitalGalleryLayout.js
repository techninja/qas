/**
 * Contact-sheet grid and file names of the Orbital_Gallery
 * (`orbitalGallery.js`, canvas-first-ui tasks 21.6 and 23.6), pure.
 *
 * One sheet per Cloud_Mode and renderer. Its rows are the sections (single
 * atoms, molecules) × the zooms, each a row of square tiles with a caption
 * strip above it and a row label on the left, under a title bar. Below them a
 * strip row holds wide tiles (the size-comparison row, Req 31.28), captioned
 * at each atom.
 * @module scripts/diag/orbitalGalleryLayout
 */

/** @typedef {import('./orbitalGallerySubjects.js').Subject} Subject */
/** @typedef {{ key: string, title: string, ppm: number }} Zoom */
/** @typedef {{ section: string, zoom: Zoom, subjects: Subject[], label: string[] }} SheetRow */
/** @typedef {{ count: number, width: number, marks: readonly number[] }} Strip  `count` tiles `width` px wide, captioned at each mark (px from the tile's left) */

/** Default sheet geometry, px. */
export const SHEET = Object.freeze({ tile: 300, gap: 6, left: 170, top: 48, caption: 22, pad: 12 });

const SECTION_TITLE = { atoms: 'Single atoms', molecules: 'Molecules' };

/**
 * The sheet rows: each section in subject order, at each zoom.
 * @param {Subject[]} subjects @param {readonly Zoom[]} zooms @returns {SheetRow[]}
 */
export function sheetRows(subjects, zooms) {
  const sections = [...new Set(subjects.map((s) => s.section))];
  return sections.flatMap((section) =>
    zooms.map((zoom) => ({
      section,
      zoom,
      subjects: subjects.filter((s) => s.section === section),
      label: [SECTION_TITLE[section] ?? section, `${zoom.title} · ${zoom.ppm} px/pm`],
    })),
  );
}

/**
 * The size-comparison row: the atoms along x, each in a slot `reach` × its
 * ⟨r⟩ on either side, `gap` pm apart, the row centred on 0. Returns each
 * atom's x (pm from the row centre), the row's span (pm), the tile width (the
 * row at `ppm` plus `margin` px on either side) and each atom's x in the tile
 * (px, for its caption).
 * @param {readonly number[]} radii  ⟨r⟩ per atom, pm
 * @param {{ ppm: number, reach: number, gap: number, margin: number }} o
 */
export function sizeRow(radii, { ppm, reach, gap, margin }) {
  const half = radii.map((r) => reach * r);
  /** @type {number[]} */
  const at = [];
  half.forEach((h, i) => at.push(i ? at[i - 1] + half[i - 1] + gap + h : h));
  const span = half.length ? at[at.length - 1] + half[half.length - 1] : 0;
  const xPm = at.map((x) => x - span / 2);
  const width = Math.round(span * ppm) + 2 * margin;
  return { xPm, span, width, marks: xPm.map((x) => Math.round(width / 2 + x * ppm)) };
}

/**
 * Grid of `rows` × `cols` square tiles, then an optional `strip` row: the
 * sheet size, each tile's top-left and size, each caption's baseline and
 * alignment (left over a square tile, centred on a strip mark; `k` is the
 * mark) and each row label's first baseline.
 * @param {{ rows: number, cols: number, strip?: Strip | null }} grid
 * @param {Partial<typeof SHEET>} [o]
 */
export function sheetLayout({ rows, cols, strip = null }, o = {}) {
  const { tile, gap, left, top, caption, pad } = { ...SHEET, ...o };
  const rowH = caption + tile;
  const n = rows + (strip ? 1 : 0);
  const cells = [];
  const captions = [];
  const rowLabels = [];
  for (let r = 0; r < n; r++) {
    const y0 = top + r * (rowH + gap);
    const s = r === rows ? strip : null;
    const [count, w] = s ? [s.count, s.width] : [cols, tile];
    const y = y0 + caption - 6;
    rowLabels.push({ row: r, x: pad, y: y0 + caption + 20 });
    for (let c = 0; c < count; c++) {
      const x = left + c * (w + gap);
      cells.push({ row: r, col: c, x, y: y0 + caption, w, h: tile });
      if (s)
        s.marks.forEach((m, k) =>
          captions.push({ row: r, col: c, k, x: x + m, y, align: 'center' }),
        );
      else captions.push({ row: r, col: c, k: 0, x: x + 4, y, align: 'left' });
    }
  }
  const across = (/** @type {number} */ count, /** @type {number} */ w) =>
    left + count * w + Math.max(0, count - 1) * gap;
  return {
    width: Math.max(across(cols, tile), strip ? across(strip.count, strip.width) : 0) + pad,
    height: top + n * rowH + Math.max(0, n - 1) * gap + pad,
    title: { x: pad, y: Math.round(top * 0.62) },
    cells,
    captions,
    rowLabels,
  };
}

/** A tile's path under the output directory. @param {string} renderer @param {string} mode @param {string} zoom @param {string} key */
export const tileFile = (renderer, mode, zoom, key) =>
  `tiles/${renderer}-${mode}-${zoom}-${key}.png`;

/** A sheet's path under the output directory. @param {string} mode @param {string} renderer */
export const sheetFile = (mode, renderer) => `${mode}-${renderer}.png`;

/**
 * A `width` × `height` px screenshot clip centred on the canvas centre (client px).
 * @param {{ left: number, top: number, width: number, height: number }} rect  the canvas's client rect
 * @param {number} width @param {number} [height]
 */
export function centreClip(rect, width, height = width) {
  const [cx, cy] = [rect.left + rect.width / 2, rect.top + rect.height / 2];
  return { x: Math.round(cx - width / 2), y: Math.round(cy - height / 2), width, height };
}
