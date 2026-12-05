/**
 * Sources of the generated Textbook_Lobe modules (canvas-first-ui task 25.1,
 * Req 32.7), pure: the fitted shapes (textbook.js) in four modules under the
 * 150-line rule (p and sp; sp² and sp³; d_xy, d_x²−y², d_xz; d_yz, d_z²) and
 * the `orbitalTextbookFits.js` index with the target's constants and the
 * largest error of each shape family.
 * @module scripts/orbitals/textbookModules
 */
import { fmt, header } from './emit.js';
import { entry } from './modules.js';
import { TEXTBOOK, TEXTBOOK_LAMBDA } from './targets.js';
import { TEXTBOOK_ERROR_GRID, TEXTBOOK_FIT_GRID } from './textbook.js';

const BY = 'fitTextbook.js';
/** Module groups: tag and the forms each holds. */
const GROUPS = [
  { tag: '', has: (/** @type {string} */ f) => f[0] === 'p' || f === 'sp' },
  { tag: 'H', has: (/** @type {string} */ f) => f === 'sp2' || f === 'sp3' },
  { tag: 'D', has: (/** @type {string} */ f) => ['dxy', 'dx2y2', 'dxz'].includes(f) },
  { tag: 'D2', has: (/** @type {string} */ f) => f === 'dyz' || f === 'dz2' },
];
/** File, export name and module id of a group. @param {string} tag */
export const textbookName = (tag) => ({
  file: `src/sim/splat/orbitalShapesTextbook${tag}.js`,
  name: `SHAPES_TEXTBOOK${tag ? `_${tag}` : ''}`,
  module: `sim/splat/orbitalShapesTextbook${tag}`,
});
const grid = (/** @type {{ nr: number, nu: number, nphi: number }} */ g) =>
  `${g.nr}×${g.nu}×${g.nphi}`;

/**
 * Every module of the set, `{ file, text }`, the index last.
 * @param {Record<string, any>} set  form → fit (build.js `buildShapeSet`)
 * @param {Record<string, number>} worst  largest error per family
 */
export function textbookModules(set, worst) {
  const forms = Object.keys(set);
  const groups = GROUPS.map((gr) => ({ g: forms.filter(gr.has), ...textbookName(gr.tag) })).filter(
    ({ g }) => g.length,
  );
  const files = groups.map(({ g, file, name, module }) => {
    const what = g.map((f) => (set[f].lobes ? `${f} (${set[f].lobes.length} lobes)` : f));
    const doc = header(
      module,
      [
        `Textbook_Lobe shapes: ${what.join(', ')}.`,
        'Lengths in the orbital’s ⟨r⟩: multiply means by an element’s valence',
        '⟨r⟩ (pm) and covariances by its square. Each entry is one electron',
        '(`g`, flat, GAUSS_STRIDE numbers per Gaussian, see `orbitalMixture.js`)',
        'with its normalised L2 error ‖f − g‖₂/‖f‖₂.',
      ],
      BY,
    );
    const body = g.map((f) => entry(f, set[f])).join('\n');
    return { file, text: `${doc}\nexport const ${name} = {\n${body}\n};\n` };
  });
  const doc = header(
    'sim/splat/orbitalTextbookFits',
    [
      'Textbook_Lobe fits (canvas-first-ui task 25.1, Req 32.3–32.7): the',
      'textbook density |Y|^(2m)·E(r), E(r) = e^(−λr)·r²/(r² + ε²) in lengths',
      'of the orbital’s ⟨r⟩ (its radial probability r²E peaks at ⟨r⟩), fitted',
      'by the faithful pipeline (seeded EM per lobe, symmetry images, Adam on',
      `the L2 error) on a ${grid(TEXTBOOK_FIT_GRID)} grid; errors on ${grid(TEXTBOOK_ERROR_GRID)} after rounding.`,
      'The p, hybrid and d forms only: an s orbital draws its faithful fit.',
    ],
    BY,
  );
  const lines = [
    doc,
    ...groups.map((s) => `import { ${s.name} } from '#${s.module}.js';`),
    '',
    '/** The target: the angular power m, the core ε and the decay λ (lengths in ⟨r⟩). */',
    `export const TEXTBOOK_TARGET = { m: ${TEXTBOOK.m}, eps: ${TEXTBOOK.eps}, lambda: ${fmt(TEXTBOOK_LAMBDA, 6)} };`,
    '/** Largest stored error of each shape family. */',
    `export const TEXTBOOK_FIT_WORST = { ${Object.entries(worst)
      .map(([k, v]) => `${k}: ${fmt(v, 4)}`)
      .join(', ')} };`,
    '/** The fitted shapes by form, lengths in ⟨r⟩. */',
    `export const TEXTBOOK_SHAPES = { ${groups.map((s) => `...${s.name}`).join(', ')} };`,
    '',
  ];
  files.push({ file: 'src/sim/splat/orbitalTextbookFits.js', text: lines.join('\n') });
  return files;
}
