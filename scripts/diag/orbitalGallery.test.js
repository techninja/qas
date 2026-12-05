/**
 * Unit tests for the Orbital_Gallery's pure helpers (canvas-first-ui tasks
 * 21.6, 23.6 and 25.1): the subject list and the three Cloud_Modes, the
 * Lobe_Style variants and comparison sheet, the sheet grid with its
 * size-comparison strip, the size row, the file names, the index page, and
 * the fixed molecule tilt.
 * **Validates: Requirements 30.27, 31.27, 31.28, 32.15**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLOUD_CYCLE, DEFAULT_CLOUD_MODE } from '#sim/splat/splatCloudMode.js';
import { MODES, RENDERERS, SUBJECTS, ZOOMS, diatomic } from './orbitalGallerySubjects.js';
import { CENTRE } from './orbitalGallerySubjects.js';
import * as G from './orbitalGalleryLayout.js';
import { esc, indexHtml } from './orbitalGalleryIndex.js';
import * as O from './orbitalGalleryOrient.js';
import { VIEWPORT } from './orbitalGalleryPage.js';
import { SIZE, SIZE_LABEL, SIZE_ROW, SIZE_STRIP, sizeRecord } from './orbitalGallerySize.js';
import { sizeRowMolecule } from './orbitalGallerySize.js';
import { STYLES, STYLE_SHEET, VARIANTS, styleRows } from './orbitalGalleryStyle.js';

const A = (sym, x, y, z) => ({ sym, mass: 1, q: 0, pos: [x, y, z] });
const B = (a, b) => ({ a, b, De: 1, r0: 1, alpha: 1 });
/** mol_h2o's catalog geometry: the molecule in the screen plane (wasm-kernel/src/scenes.rs). */
const WATER = {
  atoms: [A('O', 2000, 2000, 0), A('H', 2075.906, 2058.773, 0), A('H', 1924.094, 2058.773, 0)],
  bonds: [B(0, 1), B(0, 2)],
};
/** isotope_ch4's CH₂D₂, seen down an S4 axis: its four bonds already project 90° apart. */
const METHANE = {
  atoms: [
    [0, 0, 0],
    [1, 1, 1],
    [-1, -1, 1],
    [-1, 1, -1],
    [1, -1, -1],
  ].map(([x, y, z], k) => A(k ? 'H' : 'C', 62.931 * x, 62.931 * y, 62.931 * z)),
  bonds: [B(0, 1), B(0, 2), B(0, 3), B(0, 4)],
};
const dist = (m, i, j) =>
  Math.hypot(...[0, 1, 2].map((c) => m.atoms[i].pos[c] - m.atoms[j].pos[c]));

test('subjects: the Req 30.27 atoms and molecules, three modes, two zooms, two renderers', () => {
  const of = (s) => SUBJECTS.filter((x) => x.section === s).map((x) => x.label);
  assert.deepEqual(of('atoms'), ['H', 'C', 'N', 'O', 'F', 'Na', 'Cl', 'Ar']);
  assert.deepEqual(of('molecules'), ['H₂', 'H₂O', 'NH₃', 'CH₄', 'HF', 'NaCl', 'O₂', 'N₂']);
  assert.equal(new Set(SUBJECTS.map((s) => s.key)).size, SUBJECTS.length);
  for (const s of SUBJECTS)
    assert.ok(Boolean(s.scene) !== Boolean(s.mol), `${s.key}: scene or built`);
  // Req 31.27: every Cloud_Mode, the default (Combined) first, in the Toolbar's cycle order.
  assert.deepEqual(
    MODES.map((m) => m.key),
    ['combined', 'orbitals', 'density'],
  );
  assert.deepEqual(
    MODES.map((m) => m.key),
    [...CLOUD_CYCLE],
  );
  assert.equal(MODES[0].key, DEFAULT_CLOUD_MODE);
  assert.deepEqual(
    MODES.map((m) => m.title),
    ['Combined_Mode (default)', 'Orbitals_Mode', 'Density_Mode'],
  );
  assert.equal(ZOOMS.length, 2);
  assert.ok(ZOOMS[0].ppm < ZOOMS[1].ppm);
  assert.deepEqual(
    RENDERERS.map((r) => r.kind),
    ['webgpu', 'splat-canvas'],
  );
  const n2 = diatomic('N', { De: 941.2, r0: 145, alpha: 2.1 });
  assert.equal(dist(n2, 0, 1), 145);
  assert.deepEqual(n2.bonds, [{ a: 0, b: 1, De: 941.2, r0: 145, alpha: 2.1 }]);
});

test('Lobe_Style variant (Req 32.15): the faithful sheets as before, then textbook Combined and Orbitals', () => {
  assert.deepEqual(
    VARIANTS.map((v) => `${v.key}=${v.mode}/${v.style}`),
    [
      ...['combined=combined/faithful', 'orbitals=orbitals/faithful', 'density=density/faithful'],
      ...['combined-textbook=combined/textbook', 'orbitals-textbook=orbitals/textbook'],
    ],
  );
  assert.deepEqual(
    STYLES.map((s) => s.title),
    ['Faithful_Lobe (default)', 'Textbook_Lobe'],
  );
  assert.equal(VARIANTS[4].title, 'Orbitals_Mode · Textbook_Lobe');
  // The comparison sheet: per section its faithful row, then its textbook row, at the close zoom.
  const rows = styleRows();
  assert.deepEqual(
    rows.map((r) => `${r.section}/${r.variant}/${r.subjects.length}`),
    ['atoms/orbitals/8', 'atoms/orbitals-textbook/8', 'molecules/orbitals/8', 'molecules/orbitals-textbook/8'], // prettier-ignore
  );
  assert.deepEqual(rows[0].label, ['Single atoms', 'Faithful_Lobe', 'Orbitals · 1.5 px/pm']);
  assert.deepEqual(rows[1].label, ['Single atoms', 'Textbook_Lobe', 'Orbitals · 1.5 px/pm']);
  assert.equal(G.sheetFile(STYLE_SHEET.key, 'webgpu'), 'lobe-style-webgpu.png');
  assert.equal(G.sheetFile(VARIANTS[3].key, 'canvas'), 'combined-textbook-canvas.png');
});

test('sheetRows: each section at each zoom, in subject order', () => {
  const rows = G.sheetRows(SUBJECTS, ZOOMS);
  assert.deepEqual(
    rows.map((r) => `${r.section}/${r.zoom.key}/${r.subjects.length}`),
    ['atoms/wide/8', 'atoms/close/8', 'molecules/wide/8', 'molecules/close/8'],
  );
  assert.deepEqual(rows[1].label, ['Single atoms', 'close · 1.5 px/pm']);
  assert.equal(rows[2].subjects[1].key, 'h2o');
});

test('sheetLayout: tiles inside the sheet, apart, with captions above and labels on the left', () => {
  const S = G.SHEET;
  const strip = { count: 2, width: 1001, marks: [45, 500, 956] };
  const L = G.sheetLayout({ rows: 4, cols: 8, strip });
  assert.equal(L.width, S.left + 8 * S.tile + 7 * S.gap + S.pad);
  assert.equal(L.height, S.top + 5 * (S.caption + S.tile) + 4 * S.gap + S.pad);
  assert.equal(L.cells.length, 32 + 2);
  for (const c of L.cells) {
    assert.ok(c.x >= S.left && c.y >= S.top && c.x + c.w <= L.width && c.y + c.h <= L.height);
    assert.deepEqual([c.w, c.h], [c.row === 4 ? strip.width : S.tile, S.tile]);
    for (const d of L.cells) {
      if (d === c) continue;
      const apart = c.x + c.w <= d.x || d.x + d.w <= c.x || c.y + c.h <= d.y || d.y + d.h <= c.y;
      assert.ok(apart, `cells ${c.row},${c.col} and ${d.row},${d.col} overlap`);
    }
    const caps = L.captions.filter((p) => p.row === c.row && p.col === c.col);
    assert.equal(caps.length, c.row === 4 ? strip.marks.length : 1);
    for (const cap of caps) {
      assert.ok(cap.y < c.y && cap.y > c.y - S.caption && cap.x >= c.x && cap.x < c.x + c.w);
      assert.equal(cap.align, c.row === 4 ? 'center' : 'left');
    }
    if (c.row === 4)
      assert.deepEqual(
        caps.map((p) => p.x - c.x),
        strip.marks,
      );
  }
  for (const p of L.rowLabels) assert.ok(p.x < S.left && p.y > L.cells[8 * p.row].y);
  assert.ok(L.title.y < S.top);
  assert.deepEqual(
    G.sheetLayout({ rows: 4, cols: 8 }).height,
    L.height - S.caption - S.tile - S.gap,
  );
  const tiny = { tile: 10, gap: 0, left: 0, top: 0, caption: 0, pad: 0 };
  assert.deepEqual(G.sheetLayout({ rows: 1, cols: 1 }, tiny).cells, [
    { row: 0, col: 0, x: 0, y: 0, w: 10, h: 10 },
  ]);
  // A strip wider than the square rows widens the sheet.
  const wide = G.sheetLayout({ rows: 1, cols: 1, strip: { count: 2, width: 30, marks: [] } }, tiny);
  assert.equal(wide.width, 60);
});

test('sizeRow: slots reach × ⟨r⟩ either side, gap apart, centred; the tile holds the row', () => {
  const o = { ppm: 0.5, reach: 1.5, gap: 40, margin: 10 };
  const r = G.sizeRow([20, 100, 40], o);
  // Slot half-widths 30, 150, 60: centres 30, 250, 500 of a 560 pm row, less its 280 pm middle.
  assert.deepEqual(r.xPm, [-250, -30, 220]);
  assert.equal(r.span, 2 * 1.5 * 160 + 2 * 40);
  assert.equal(r.width, 0.5 * 560 + 20);
  assert.deepEqual(r.marks, [150 - 125, 150 - 15, 150 + 110]);
  assert.deepEqual(G.sizeRow([], o), { xPm: [], span: 0, width: 20, marks: [] });
  // The gallery's row: H … Ar at the neutral ⟨r⟩, in one tile on the Reference_Device canvas.
  assert.deepEqual(SIZE_ROW.symbols, ['H', 'C', 'N', 'O', 'F', 'Na', 'Cl', 'Ar']);
  const at = (s) => SIZE_ROW.radii[SIZE_ROW.symbols.indexOf(s)];
  assert.ok(at('Na') > 4.9 * at('F') && at('Na') === Math.max(...SIZE_ROW.radii));
  assert.ok(SIZE.width <= VIEWPORT.width, `${SIZE.width} px row`);
  // The Density_Mode silhouette ends at 1.465 ⟨r⟩: Na's fits the tile height and its slot.
  assert.ok(2 * 1.465 * at('Na') * SIZE_ROW.ppm < G.SHEET.tile && SIZE_ROW.reach > 1.465);
  for (let i = 1; i < SIZE.xPm.length; i++) {
    const slot = SIZE_ROW.reach * (SIZE_ROW.radii[i - 1] + SIZE_ROW.radii[i]) + SIZE_ROW.gap;
    assert.ok(Math.abs(SIZE.xPm[i] - SIZE.xPm[i - 1] - slot) < 1e-9);
    assert.ok(SIZE.marks[i] > SIZE.marks[i - 1]);
  }
  assert.ok(SIZE.marks[0] > 0 && SIZE.marks.at(-1) < SIZE.width);
  assert.deepEqual(SIZE_STRIP, { count: 2, width: SIZE.width, marks: SIZE.marks });
  assert.deepEqual(SIZE_LABEL, [
    'Size comparison',
    '0.38 px/pm',
    'left: clouds only',
    'right: + ⟨r⟩ rings',
  ]);
  assert.deepEqual(
    SIZE_ROW.variants.map((v) => v.rings),
    [false, true],
  );
  const m = sizeRowMolecule(SIZE.xPm);
  assert.deepEqual(
    m.atoms.map((a) => a.sym),
    SIZE_ROW.symbols,
  );
  assert.deepEqual(m.bonds, []);
  for (const [i, a] of m.atoms.entries()) {
    assert.deepEqual([a.pos[0], a.pos[1], a.pos[2], a.q], [CENTRE[0] + SIZE.xPm[i], 2000, 0, 0]);
  }
  const rec = sizeRecord();
  assert.deepEqual([rec.ppm, rec.pageZoom, rec.atoms.length], [0.38, null, 8]);
  assert.equal(rec.atoms[5].sym, 'Na');
});

test('file names and the centred clip', () => {
  assert.equal(
    G.tileFile('webgpu', 'orbitals', 'close', 'h2o'),
    'tiles/webgpu-orbitals-close-h2o.png',
  );
  assert.equal(
    G.tileFile('canvas', 'combined', 'size', 'rings'),
    'tiles/canvas-combined-size-rings.png',
  );
  assert.equal(G.sheetFile('density', 'canvas'), 'density-canvas.png');
  // #simCanvas below a 99.5 px Toolbar row: the clip is centred on the canvas centre.
  const rect = { left: 0, top: 99.5, width: 1024, height: 668.5 };
  assert.deepEqual(G.centreClip(rect, 300), { x: 362, y: 284, width: 300, height: 300 });
  assert.deepEqual(G.centreClip(rect, 1001, 300), { x: 12, y: 284, width: 1001, height: 300 });
});

test('indexHtml: every sheet linked, text escaped, problems listed only when present', () => {
  const run = {
    at: '2026-01-01T00:00:00Z',
    url: 'http://localhost:6342/sandbox',
    seed: 1,
    box: [4000, 4000, 4000],
    zooms: [{ key: 'wide', ppm: 0.6, pageZoom: 1.27 }],
    sheets: [{ file: 'orbitals-webgpu.png', title: 'Orbitals_Mode · WebGPU' }],
    subjects: [
      { key: 'h2o', label: 'H₂O', source: 'scene <mol_h2o>', atoms: 3, a: 0, b: -40, score: 89.4 },
    ],
    browsers: { webgpu: 'webgpu' },
    problems: [],
  };
  const html = indexHtml(run);
  assert.match(html, /<a href="orbitals-webgpu\.png"><img src="orbitals-webgpu\.png"/);
  assert.match(html, /scene &lt;mol_h2o&gt;/);
  assert.match(html, /a 0°, b -40°/);
  assert.doesNotMatch(html, /Problems/);
  assert.match(indexHtml({ ...run, problems: ['x & y'] }), /<li>x &amp; y<\/li>/);
  assert.doesNotMatch(html, /Size comparison row/);
  const sized = indexHtml({ ...run, sizeRow: { ...sizeRecord(), pageZoom: 0.5 } });
  assert.match(
    sized,
    /Size comparison row: the single atoms side by side at 0\.38 px\/pm \(page zoom 0\.500\)/,
  );
  assert.match(sized, /H 79\.4, C 81\.4, .*Na 252\.6, Cl 91\.1, Ar 82\.3\./);
  assert.equal(esc(`"'<>&`), '&quot;&#39;&lt;&gt;&amp;');
});

test('tilt is a rotation; place keeps the bond lengths and centres the molecule', () => {
  // + 0 turns the −0 of −sin 0 into 0 for the strict comparison.
  assert.deepEqual(
    O.tilt(0, 0).map((v) => v + 0),
    [1, 0, 0, 0, 1, 0, 0, 0, 1],
  );
  for (const [a, b] of [
    [30, -40],
    [-80, 80],
    [12.5, 0],
  ]) {
    const R = O.tilt(a, b);
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        const dot = [0, 1, 2].reduce((t, k) => t + R[3 * i + k] * R[3 * j + k], 0);
        assert.ok(Math.abs(dot - (i === j ? 1 : 0)) < 1e-12);
      }
  }
  const m = O.place(WATER, O.tilt(25, -40), [2000, 2000, 0]);
  assert.ok(Math.abs(dist(m, 0, 1) - dist(WATER, 0, 1)) < 1e-9);
  assert.ok(Math.abs(dist(m, 1, 2) - dist(WATER, 1, 2)) < 1e-9);
  O.centroid(m).forEach((v, k) => assert.ok(Math.abs(v - [2000, 2000, 0][k]) < 1e-9));
});

test('bestTilt: lone pairs hidden in the screen plane are turned into view', () => {
  // Flat water: both lone pairs project onto the bisector, shorter than MIN_PROJECTED.
  assert.equal(O.screenScore(O.lobeDirs(WATER)), -1);
  const t = O.bestTilt(WATER);
  assert.ok(t.score > 80, `water's four lobes ${t.score}° apart`);
  const dirs = O.lobeDirs(O.place(WATER, t.R, [0, 0, 0]));
  assert.equal(dirs.length, 1);
  assert.equal(dirs[0].length, 4);
  for (const v of dirs[0]) assert.ok(Math.hypot(v[0], v[1]) >= O.MIN_PROJECTED);
  assert.deepEqual(O.bestTilt(WATER), t, 'deterministic');
});

test('bestTilt keeps an orientation that already shows the lobes, or has none to show', () => {
  const ch4 = O.bestTilt(METHANE);
  assert.deepEqual([ch4.a, ch4.b], [0, 0]);
  assert.ok(Math.abs(ch4.score - 90) < 1e-9);
  const atom = O.bestTilt({ atoms: [A('Ar', 0, 0, 0)], bonds: [] });
  assert.deepEqual([atom.a, atom.b, atom.score], [0, 0, null]);
  const h2 = O.bestTilt(diatomic('H', { De: 432, r0: 74, alpha: 1.942 }));
  assert.deepEqual([h2.a, h2.b, h2.score], [0, 0, null]);
  const n2 = O.bestTilt(diatomic('N', { De: 941.2, r0: 145, alpha: 2.1 }));
  assert.deepEqual([n2.a, n2.b, n2.score], [0, 0, 180]);
});
