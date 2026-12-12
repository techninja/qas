/**
 * The Orbital_Fits extension (subatomic-expansion task 11.9, Req 29.5–29.7),
 * pure: what it fits and the sources of its density and index modules. Its
 * shapes modules are `modules.js` `shapeModules`, so they match the
 * committed ones in grouping, format and header.
 *
 * - Density_Mode: the display-only elements He, Li, Be, B and Ne
 *   (`DISPLAY_ELEMENTS`), whose orbitals use the committed n* = 1 and 2.
 * - Shapes: the n* that Z up to 118 needs beyond `orbitalFits.js`: the d set
 *   at n* = 3.7 (4d) and 4.0 (5d), whose s, p and hybrids are committed, and
 *   the whole n* = 4.2 set (n = 6 and 7: s, p, sp, sp², sp³ and the 6d).
 * @module scripts/orbitals/extModules
 */
import { DISPLAY_ELEMENTS } from '#data/elementsDisplay.js';
import { DENSITY_DIGITS, ERROR_GRID, FIT_GRID, SHAPE_DIGITS } from './build.js';
import { fmt, header } from './emit.js';
import { densityEntry, shapeName } from './modules.js';

/** The generating script, named in each module's header. */
export const EXT_BY = 'fitOrbitalsExt.js';
/** Density_Mode elements of the extension, symbol → Z. */
export const EXT_DENSITY = Object.freeze(
  Object.fromEntries(Object.values(DISPLAY_ELEMENTS).map((e) => [e.symbol, e.Z])),
);
/** Extension shape sets: n* and whether only its d set is new. */
export const EXT_SHAPES = Object.freeze([
  [3.7, true],
  [4, true],
  [4.2, false],
]);
const DENSITY = {
  file: 'src/sim/splat/orbitalDensityExt.js',
  module: 'sim/splat/orbitalDensityExt',
};
const grid = (/** @type {{ nr: number, nu: number, nphi: number }} */ g) =>
  `${g.nr}×${g.nu}×${g.nphi}`;

/** Density_Mode module of the extension. @param {Record<string, import('./modules.js').DensityFit>} fits */
export function extDensityModule(fits) {
  const doc = header(
    DENSITY.module,
    [
      `Density_Mode fits of the Orbital_Fits extension: ${Object.keys(fits).join(', ')}, as`,
      '`orbitalDensity.js` stores the page elements: the spherically averaged valence',
      'density (the core omitted) as concentric isotropic Gaussians at the nucleus,',
      'weights `w` in electrons adding up to the valence count, widths `sigma` in pm.',
    ],
    EXT_BY,
  );
  const body = Object.entries(fits)
    .map(([sym, f]) => densityEntry(sym, f))
    .join('\n');
  return { file: DENSITY.file, text: `${doc}\nexport const DENSITY_FITS_EXT = {\n${body}\n};\n` };
}

/**
 * The `orbitalFitsExt.js` index.
 * @param {[number, string[]][]} sets  n* and its group tags @param {Record<string, number>} worst
 */
export function extIndexModule(sets, worst) {
  const doc = header(
    'sim/splat/orbitalFitsExt',
    [
      'Orbital_Fits extension (subatomic-expansion Req 29.5–29.7): the shapes that',
      'Z up to 118 needs beyond `orbitalFits.js`, by n* (`ORBITAL_SHAPES_EXT`,',
      'reduced units: the 4d and 5d sets at n* = 3.7 and 4.0, and the n* = 4.2',
      's, p, hybrid and d set of n = 6 and 7), and the Density_Mode fits of the',
      'display-only elements (`DENSITY_FITS_EXT`, pm). Same fit, seeding and',
      `rounding as \`orbitalFits.js\`: ${grid(FIT_GRID)} fit grid, errors on ${grid(ERROR_GRID)} after`,
      `rounding to ${SHAPE_DIGITS} decimals (Density_Mode σ to ${DENSITY_DIGITS}), each within its ORBITAL_FIT_BOUND.`,
    ],
    EXT_BY,
  );
  const names = sets.map(([ns, tags]) => ({ ns, mods: tags.map((t) => shapeName(ns, t)) }));
  const lines = [
    doc,
    ...names.flatMap(({ mods }) => mods.map((m) => `import { ${m.name} } from '#${m.module}.js';`)),
    `import { DENSITY_FITS_EXT } from '#${DENSITY.module}.js';`,
    '',
    '/** Largest stored error of each family in the extension. */',
    `export const ORBITAL_FIT_WORST_EXT = { ${Object.entries(worst)
      .map(([k, v]) => `${k}: ${fmt(v, 4)}`)
      .join(', ')} };`,
    '/** Fitted shapes by n* that `ORBITAL_SHAPES` lacks, reduced units. */',
    `export const ORBITAL_SHAPES_EXT = { ${names
      .map(({ ns, mods }) => `'${ns}': { ${mods.map((m) => `...${m.name}`).join(', ')} }`)
      .join(', ')} };`,
    'export { DENSITY_FITS_EXT };',
    '',
  ];
  return { file: 'src/sim/splat/orbitalFitsExt.js', text: lines.join('\n') };
}
