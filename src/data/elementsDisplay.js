/**
 * Display-only page records of the kernel elements with no page force-field
 * row: He, Li, Be, B, Ne (kernel indices 16–20, subatomic-expansion task 1.4)
 * (task 1.14). The canvas draws an atom with one of these as its Snapshot
 * composition Z (a transmuted atom, `#sim/atomDraw.js`) and the Inspector
 * names it. They are not in `ELEMENTS`, so the Element_Palette, the
 * periodic-table picker, the spawn list, the element table sent to the
 * kernel and the audio tables keep their 16 elements (task 1.4 decision).
 *
 * No Orbital_Fit and no splat element: the clouds take the existing
 * unknown-element fallback (none), and the canvas draws the plain atom.
 * `Z`, `name`, `defaultMass` (CIAAW standard atomic weights; conventional
 * values for Li and B), `isotopes` (the stable ones, as the Nuclide_Table)
 * and `config` (ground state) are physical; `chi` is the Pauling
 * electronegativity (0 for He and Ne); `color`, `glow` and `covRadius` are
 * display values in the style of the 16 page records (lighter tints, radii
 * between H and Na). `maxBonds` is 0: every kernel pair with these
 * elements is non-bonding.
 * @module data/elementsDisplay
 */

/** @param {string} symbol @param {string} name @param {number} Z @param {object} rest */
const rec = (symbol, name, Z, rest) =>
  Object.freeze({ symbol, name, Z, maxBonds: 0, displayOnly: true, ...rest });

export const DISPLAY_ELEMENTS = Object.freeze({
  He: rec('He', 'Helium', 2, {
    defaultMass: 4.0026,
    isotopes: [3, 4],
    isotopeNames: { 3: 'Helium-3', 4: 'Helium-4' },
    chi: 0,
    covRadius: 30,
    color: '#a5f3fc',
    glow: 'rgba(165,243,252,0.45)',
    config: '1s²',
  }),
  Li: rec('Li', 'Lithium', 3, {
    defaultMass: 6.94,
    isotopes: [6, 7],
    isotopeNames: { 6: 'Lithium-6', 7: 'Lithium-7' },
    chi: 0.98,
    covRadius: 54,
    color: '#d8b4fe',
    glow: 'rgba(216,180,254,0.45)',
    config: '[He] 2s¹',
  }),
  Be: rec('Be', 'Beryllium', 4, {
    defaultMass: 9.0122,
    isotopes: [9],
    isotopeNames: { 9: 'Beryllium-9' },
    chi: 1.57,
    covRadius: 48,
    color: '#bef264',
    glow: 'rgba(190,242,100,0.45)',
    config: '[He] 2s²',
  }),
  B: rec('B', 'Boron', 5, {
    defaultMass: 10.81,
    isotopes: [10, 11],
    isotopeNames: { 10: 'Boron-10', 11: 'Boron-11' },
    chi: 2.04,
    covRadius: 44,
    color: '#fca5a5',
    glow: 'rgba(252,165,165,0.45)',
    config: '[He] 2s² 2p¹',
  }),
  Ne: rec('Ne', 'Neon', 10, {
    defaultMass: 20.18,
    isotopes: [20, 21, 22],
    isotopeNames: { 20: 'Neon-20', 21: 'Neon-21', 22: 'Neon-22' },
    chi: 0,
    covRadius: 40,
    color: '#fdba74',
    glow: 'rgba(253,186,116,0.45)',
    config: '[He] 2s² 2p⁶',
  }),
});

/**
 * The look of an element with no page record at all (an Unsupported_Element
 * such as Al or Pb, Req 4.2): the existing fallbacks of the renderer, the
 * far-LOD grey (`#94a3b8`) and the 40 pm radius of `?? 40`.
 * @param {string} symbol @param {number} Z
 */
export const fallbackElement = (symbol, Z) =>
  rec(symbol, symbol, Z, {
    defaultMass: 0,
    isotopes: [],
    isotopeNames: {},
    chi: 0,
    covRadius: 40,
    color: '#94a3b8',
    glow: 'rgba(148,163,184,0.40)',
    config: '',
    unsupported: true,
  });
