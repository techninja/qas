/**
 * Contact-sheet grid and file names of the Orbital_Gallery
 * (`orbitalGallery.js`, canvas-first-ui task 21.6), pure.
 *
 * One sheet per Cloud_Mode and renderer. Its rows are the sections (single
 * atoms, molecules) × the zooms, each a row of square tiles with a caption
 * strip above it and a row label on the left, under a title bar.
 * @module scripts/diag/orbitalGalleryLayout
 */

/** @typedef {import('./orbitalGallerySubjects.js').Subject} Subject */
/** @typedef {{ key: string, title: string, ppm: number }} Zoom */
/** @typedef {{ section: string, zoom: Zoom, subjects: Subject[], label: string[] }} SheetRow */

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
 * Grid of `rows` × `cols` tiles: the sheet size, each tile's top-left, each
 * caption's baseline (left-aligned over its tile) and each row label's first
 * baseline.
 * @param {{ rows: number, cols: number }} grid @param {Partial<typeof SHEET>} [o]
 */
export function sheetLayout({ rows, cols }, o = {}) {
  const { tile, gap, left, top, caption, pad } = { ...SHEET, ...o };
  const rowH = caption + tile;
  const cells = [];
  const captions = [];
  const rowLabels = [];
  for (let r = 0; r < rows; r++) {
    const y0 = top + r * (rowH + gap);
    rowLabels.push({ row: r, x: pad, y: y0 + caption + 20 });
    for (let c = 0; c < cols; c++) {
      const x = left + c * (tile + gap);
      cells.push({ row: r, col: c, x, y: y0 + caption, size: tile });
      captions.push({ row: r, col: c, x: x + 4, y: y0 + caption - 6 });
    }
  }
  return {
    width: left + cols * tile + Math.max(0, cols - 1) * gap + pad,
    height: top + rows * rowH + Math.max(0, rows - 1) * gap + pad,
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
 * Square screenshot clip of `size` px centred on the canvas centre (client px).
 * @param {{ left: number, top: number, width: number, height: number }} rect  the canvas's client rect
 * @param {number} size
 */
export function centreClip(rect, size) {
  const [cx, cy] = [rect.left + rect.width / 2, rect.top + rect.height / 2];
  return { x: Math.round(cx - size / 2), y: Math.round(cy - size / 2), width: size, height: size };
}
