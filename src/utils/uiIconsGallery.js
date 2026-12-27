/**
 * The Lab_Gallery category glyphs of the Icon_Set (split from uiIcons.js,
 * which merges them into `UI_ICONS`). Keys are `category-<slug>`, where the
 * slug is the Experiment_Catalog `category` label lower-cased with every run
 * of non-alphanumerics replaced by `-` (`Acids & bases` → `acids-bases`);
 * `category-other` is the fallback for a label without its own glyph.
 * Values are Lucide (lucide-static) glyph names.
 * @module utils/uiIconsGallery
 */

export const GALLERY_ICONS = Object.freeze({
  /** `Combustion`. */
  'category-combustion': 'flame',
  /** `Reactions`: reactants turn into products. */
  'category-reactions': 'arrow-right-left',
  /** `Acids & bases`. */
  'category-acids-bases': 'test-tube',
  /** `Dissolving`. */
  'category-dissolving': 'droplets',
  /** `Water`. */
  'category-water': 'waves',
  /** `Gases & phases`. */
  'category-gases-phases': 'wind',
  /** `Molecules`: a ring, as in a structural formula. */
  'category-molecules': 'hexagon',
  /** `Atoms & nuclei`: the Subatomic_Layer scenes (subatomic-expansion task 1.14). */
  'category-atoms-nuclei': 'atom',
  /** `Validation`: Target_Test controls and checks. */
  'category-validation': 'clipboard-check',
  /** `Gases`. */
  'category-gases': 'wind',
  /** `Reference`. */
  'category-reference': 'book-open',
  /** Any category without its own glyph. */
  'category-other': 'flask-conical',
});
