/**
 * Sources of the generated Orbital_Fits modules (pure): one shapes module
 * per n* (the d set of an n* in its own module, to keep each file under the
 * 150-line rule), the Density_Mode module, and the `orbitalFits.js` index.
 * @module scripts/orbitals/modules
 */
import { DENSITY_DIGITS, ERROR_GRID, FIT_GRID, SHAPE_DIGITS } from './build.js';
import { fitText, fmt, header } from './emit.js';

/** Orbital_Fit_Bound: the largest normalised L2 error a stored fit may have. */
export const ORBITAL_FIT_BOUND = 0.1;

/** Module groups of one n*: s, p and sp; sp² and sp³ (`h`); the d set (`d`). */
const GROUPS = [
  { tag: '', has: (/** @type {string} */ f) => f === 's' || f[0] === 'p' || f === 'sp' },
  { tag: 'h', has: (/** @type {string} */ f) => f === 'sp2' || f === 'sp3' },
  { tag: 'd', has: (/** @type {string} */ f) => f[0] === 'd' },
];
/** File, export name and module id of one group of n*. @param {number} ns @param {string} tag */
export const shapeName = (ns, tag) => {
  const stem = String(ns).replace('.', '_') + tag;
  return {
    file: `src/sim/splat/orbitalShapes${stem}.js`,
    name: `SHAPES_${stem.toUpperCase()}`,
    module: `sim/splat/orbitalShapes${stem}`,
  };
};
const grid = (/** @type {{ nr: number, nu: number, nphi: number }} */ g) =>
  `${g.nr}×${g.nu}×${g.nphi}`;

/** One form's entry of a shapes module. @param {string} form @param {any} v */
export const entry = (form, v) =>
  v.lobes
    ? `${form}: { dirs: ${JSON.stringify(v.dirs).replace(/,/g, ', ')}, lobes: [${v.lobes.map((l) => fitText(l, SHAPE_DIGITS)).join(', ')}] },`
    : `${form}: ${fitText(v, SHAPE_DIGITS)},`;

/** Group tags present in a fitted set of forms. @param {string[]} forms */
export const groupTags = (forms) => GROUPS.filter((gr) => forms.some(gr.has)).map((gr) => gr.tag);

/**
 * Shapes modules of one n*, `{ file, text }` per group present.
 * @param {number} ns @param {Record<string, any>} set @param {string} [by]  the generating script
 */
export function shapeModules(ns, set, by) {
  const forms = Object.keys(set);
  return GROUPS.map((gr) => ({ g: forms.filter(gr.has), ...shapeName(ns, gr.tag) }))
    .filter(({ g }) => g.length)
    .map(({ g, file, name, module }) => {
      const what = g
        .map((f) => (set[f].lobes ? `${f} (${set[f].lobes.length} lobes)` : f))
        .join(', ');
      const doc = header(
        module,
        [
          `Orbital_Fits shapes of n* = ${ns}: ${what}.`,
          'Reduced units: lengths in 1/ζ (ζ = Z_eff/n*); multiply means by an',
          "element's n*·a₀/Z_eff (pm) and covariances by its square. Each entry is",
          'one electron (`g`, flat, GAUSS_STRIDE numbers per Gaussian, see',
          '`orbitalMixture.js`) with its normalised L2 error ‖f − g‖₂/‖f‖₂.',
        ],
        by,
      );
      return {
        file,
        text: `${doc}\nexport const ${name} = {\n${g.map((f) => entry(f, set[f])).join('\n')}\n};\n`,
      };
    });
}

/** @typedef {{ valence: number, error: number, w: number[], sigma: number[] }} DensityFit */
const list = (/** @type {number[]} */ a, /** @type {number} */ d) =>
  a.map((v) => fmt(v, d)).join(', ');
/** One element's entry of a Density_Mode module. @param {string} sym @param {DensityFit} f */
export const densityEntry = (sym, f) =>
  `${sym}: { valence: ${f.valence}, error: ${fmt(f.error, 4)}, w: [${list(f.w, 5)}], sigma: [${list(f.sigma, DENSITY_DIGITS)}] },`;

/** Density_Mode module. @param {Record<string, DensityFit>} fits */
export function densityModule(fits) {
  const doc = header('sim/splat/orbitalDensity', [
    'Density_Mode fits of the Orbital_Fits: each element’s spherically averaged',
    'valence density (the core omitted) as concentric isotropic Gaussians at the',
    'nucleus, ρ(r) = Σ w_k·(2πσ_k²)^(−3/2)·e^(−r²/2σ_k²): weights `w` in electrons',
    'adding up to the valence count, widths `sigma` in pm, growing. A hollow',
    'Slater shell (n* > 1) needs signed weights; the summed density is ≥ 0.',
  ]);
  const body = Object.entries(fits)
    .map(([sym, f]) => densityEntry(sym, f))
    .join('\n');
  return {
    file: 'src/sim/splat/orbitalDensity.js',
    text: `${doc}\nexport const DENSITY_FITS = {\n${body}\n};\n`,
  };
}

/**
 * The `orbitalFits.js` index.
 * @param {[number, string[]][]} sets  n* and its group tags
 * @param {Record<string, number>} worst  largest error per family
 */
export function indexModule(sets, worst) {
  const doc = header('sim/splat/orbitalFits', [
    'Orbital_Fits (canvas-first-ui Req 30.1–30.5): the illustrative Slater',
    'orbital densities |ψ|² of `slaterRules.js` × `orbitalSampling.js` fitted',
    'to anisotropic 3D Gaussian mixtures, by n* (`ORBITAL_SHAPES`, reduced',
    'units; `orbitalFitLookup.js` scales them to an element in pm), and each',
    'element’s Density_Mode fit (`DENSITY_FITS`, pm).',
    '',
    `Fit: weighted EM per lobe on a ${grid(FIT_GRID)} spherical grid, seeded`,
    'k-means++ starts, symmetry images, then Adam on the L2 error; s shells and',
    'Density_Mode are concentric least-squares fits. Errors are measured on a',
    `${grid(ERROR_GRID)} grid after rounding to ${SHAPE_DIGITS} decimals (Density_Mode σ to`,
    `${DENSITY_DIGITS} decimals in pm). Weights carry 5 decimals and add up exactly.`,
  ]);
  const names = (/** @type {number} */ ns, /** @type {string[]} */ tags) =>
    tags.map((t) => shapeName(ns, t).name);
  const imports = sets.flatMap(([ns, tags]) => tags.map((t) => shapeName(ns, t)));
  const lines = [
    doc,
    ...imports.map((s) => `import { ${s.name} } from '#${s.module}.js';`),
    "import { DENSITY_FITS } from '#sim/splat/orbitalDensity.js';",
    '',
    '/** Orbital_Fit_Bound: the largest normalised L2 error ‖f − g‖₂/‖f‖₂ of any stored fit. */',
    `export const ORBITAL_FIT_BOUND = ${ORBITAL_FIT_BOUND};`,
    '/** Largest stored error of each family. */',
    `export const ORBITAL_FIT_WORST = { ${Object.entries(worst)
      .map(([k, v]) => `${k}: ${fmt(v, 4)}`)
      .join(', ')} };`,
    '/** Fitted shapes by n*, reduced units. */',
    `export const ORBITAL_SHAPES = { ${sets
      .map(
        ([ns, tags]) =>
          `'${ns}': { ${names(ns, tags)
            .map((n) => `...${n}`)
            .join(', ')} }`,
      )
      .join(', ')} };`,
    'export { DENSITY_FITS };',
    '',
  ];
  return { file: 'src/sim/splat/orbitalFits.js', text: lines.join('\n') };
}
