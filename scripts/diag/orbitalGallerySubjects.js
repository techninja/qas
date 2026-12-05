/**
 * Subjects, Cloud_Modes, renderers and zooms of the Orbital_Gallery
 * (`orbitalGallery.js`, canvas-first-ui tasks 21.6 and 23.6, Req 30.27,
 * 31.27), pure data; the size-comparison row is `orbitalGallerySize.js`, and
 * the Lobe_Styles and sheet variants are `orbitalGalleryStyle.js`.
 *
 * Molecules with a catalog scene take its geometry, charges and bond
 * parameters from the scene's first Snapshot (loaded paused, with `SEED`).
 * The others are built here and injected through the worker's own `clear`,
 * `setBounds`, `addAtom` and `seedBond` commands. Every subject is drawn
 * alone in the mol_* scenes' 4000 pm cube with its centroid at the box
 * centre, so it sits at the canvas centre at any zoom.
 * @module scripts/diag/orbitalGallerySubjects
 */
import { ELEMENTS } from '#data/elements.js';
import { CLOUD_CYCLE, DEFAULT_CLOUD_MODE } from '#sim/splat/splatCloudMode.js';

/** Layout seed passed to every scene load (`qas_sim --seed`); the sim is never stepped. */
export const SEED = 1;
/** The box every subject is drawn in: the mol_* scenes' periodic cube, pm. */
export const BOX = Object.freeze([4000, 4000, 4000]);
/** Where the subject's centroid goes: the box centre in x, y and the midplane z = 0. */
export const CENTRE = Object.freeze([BOX[0] / 2, BOX[1] / 2, 0]);

/**
 * @typedef {object} GalleryAtom
 * @property {string} sym  element symbol
 * @property {number} mass  amu
 * @property {number} q  charge carried in the Snapshot, e
 * @property {number[]} pos  pm
 */
/** @typedef {{ a: number, b: number, De: number, r0: number, alpha: number }} GalleryBond */
/** @typedef {{ atoms: GalleryAtom[], bonds: GalleryBond[] }} Molecule */
/**
 * @typedef {object} Subject
 * @property {string} key  file-name key
 * @property {string} label  caption (Unicode subscripts)
 * @property {'atoms' | 'molecules'} section
 * @property {string} [scene]  catalog scene the geometry comes from
 * @property {string} [root]  the scene molecule is the bond component of the first atom of this element
 * @property {Molecule} [mol]  the built geometry, for a subject with no scene
 * @property {string} source  where the geometry comes from (index.html)
 */

/** One neutral atom of `sym` (at the origin). @param {string} sym @param {number[]} [pos] @returns {GalleryAtom} */
export const atom = (sym, pos = [0, 0, 0]) => ({
  sym,
  mass: ELEMENTS[sym].defaultMass,
  q: 0,
  pos,
});

/**
 * A homonuclear diatomic along x at bond length r0 with the kernel's bond parameters.
 * @param {string} sym @param {{ De: number, r0: number, alpha: number }} p
 * @returns {Molecule}
 */
export const diatomic = (sym, p) => ({
  atoms: [atom(sym, [-p.r0 / 2, 0, 0]), atom(sym, [p.r0 / 2, 0, 0])],
  bonds: [{ a: 0, b: 1, ...p }],
});

/** The single atoms, in sheet order (also the size-comparison row's). */
export const ATOM_SYMBOLS = Object.freeze(['H', 'C', 'N', 'O', 'F', 'Na', 'Cl', 'Ar']);

/** @type {Subject[]} */
export const SUBJECTS = [
  ...ATOM_SYMBOLS.map((sym) => ({
    key: sym.toLowerCase(),
    label: sym,
    section: /** @type {const} */ ('atoms'),
    mol: { atoms: [atom(sym)], bonds: [] },
    source: 'injected: one neutral atom',
  })),
  {
    key: 'h2',
    label: 'H₂',
    section: 'molecules',
    // The pair-table H–H bond (src/data/elements.js), as the n2_h2 scene seeds it.
    mol: diatomic('H', { De: 432, r0: 74, alpha: 1.942 }),
    source: 'injected: pair-table H–H (432 kJ/mol, 74 pm)',
  },
  { key: 'h2o', label: 'H₂O', section: 'molecules', scene: 'mol_h2o', source: 'scene mol_h2o' },
  { key: 'nh3', label: 'NH₃', section: 'molecules', scene: 'mol_nh3', source: 'scene mol_nh3' },
  {
    key: 'ch4',
    label: 'CH₄',
    section: 'molecules',
    scene: 'isotope_ch4',
    root: 'C',
    source: 'scene isotope_ch4, its CH₂D₂ without the Ar (the clouds do not depend on mass)',
  },
  { key: 'hf', label: 'HF', section: 'molecules', scene: 'mol_hf', source: 'scene mol_hf' },
  { key: 'nacl', label: 'NaCl', section: 'molecules', scene: 'mol_nacl', source: 'scene mol_nacl' },
  {
    key: 'o2',
    label: 'O₂',
    section: 'molecules',
    // The pair-table O=O bond, the O₂ model of the knallgas_3d and ozone scenes.
    mol: diatomic('O', { De: 498, r0: 121, alpha: 2.659 }),
    source: 'injected: pair-table O=O (498 kJ/mol, 121 pm)',
  },
  {
    key: 'n2',
    label: 'N₂',
    section: 'molecules',
    // The n2_h2 scene's N₂: the triple-bond well depth on the pair-table N–N r0 and α.
    mol: diatomic('N', { De: 941.2, r0: 145, alpha: 2.1 }),
    source: 'injected: the n2_h2 N₂ model (941.2 kJ/mol, 145 pm)',
  },
];

/** Each Cloud_Mode's title on a sheet. */
export const MODE_TITLE = Object.freeze({
  combined: 'Combined_Mode',
  orbitals: 'Orbitals_Mode',
  density: 'Density_Mode',
});
/** The three Cloud_Modes (Req 31.27) in the Toolbar's cycle order, the default (Combined) first. */
export const MODES = Object.freeze(
  CLOUD_CYCLE.map((key) => ({
    key,
    title: `${MODE_TITLE[key]}${key === DEFAULT_CLOUD_MODE ? ' (default)' : ''}`,
  })),
);

/** The two zooms, as drawn px per pm (the page zoom is this over `SimState.pxPerPm`). */
export const ZOOMS = Object.freeze([
  { key: 'wide', title: 'wide', ppm: 0.6 },
  { key: 'close', title: 'close', ppm: 1.5 },
]);

/** WebGPU flags of the §11 live checks (`.check/cfui-15.2/webgpuArgs.mjs`). */
export const GPU_ARGS = Object.freeze(['--enable-unsafe-webgpu', '--use-angle=metal']);

/** The renderers: WebGPU on Metal, and the splat Canvas fallback with `navigator.gpu` hidden. */
export const RENDERERS = Object.freeze([
  { key: 'webgpu', title: 'WebGPU', args: GPU_ARGS, hideGpu: false, kind: 'webgpu' },
  { key: 'canvas', title: 'Canvas fallback', args: [], hideGpu: true, kind: 'splat-canvas' },
]);
