/**
 * Preset categories for the KernelConfig_Preset selector. `baseline` is the
 * default and is not labelled. A preset in `DIAGNOSTIC` is a reference or
 * legacy configuration kept for validation runs (pre-fold physics, `diag-*`
 * ablations, plain QEq, report reproductions); every other preset is
 * experimental. A preset the kernel adds later shows as experimental until
 * it is listed here. The names are checked against the kernel source in
 * `presetCategories.test.js`.
 * @module sim/presetCategories
 */
export const DEFAULT_PRESET = 'baseline';
/** Reference and legacy presets, by kernel name. */
export const DIAGNOSTIC = Object.freeze(
  new Set([
    'legacy-40a8639',
    'report-055-025',
    'baseline-pre-wf3',
    'baseline-pre-b',
    'baseline-pre-hb',
    'baseline-pre-val',
    'diag-g36-no-taper',
    'diag-g36-no-cons',
    'diag-g36-no-oclin',
    'diag-g36-no-ooblend',
    'diag-g36-no-hoh',
    'diag-g36-no-hode',
    'qeq-dsf',
    'qeq-ewald',
    'qeq-dsf-sub1',
  ]),
);
/**
 * Category of a preset: `'default'`, `'diagnostic'` or `'experimental'`.
 * @param {string} name @returns {'default' | 'diagnostic' | 'experimental'}
 */
export function presetCategory(name) {
  if (name === DEFAULT_PRESET) return 'default';
  return DIAGNOSTIC.has(name) ? 'diagnostic' : 'experimental';
}
/**
 * Split the kernel's preset list into selector groups, keeping the kernel
 * order inside each group. Empty groups are dropped.
 * @param {string[]} names
 * @returns {{ category: 'default' | 'experimental' | 'diagnostic', label: string, names: string[] }[]}
 */
export function groupPresets(names) {
  const labels = {
    default: '',
    experimental: 'Experimental',
    diagnostic: 'Diagnostic',
  };
  return /** @type {const} */ (['default', 'experimental', 'diagnostic'])
    .map((category) => ({
      category,
      label: labels[category],
      names: names.filter((n) => presetCategory(n) === category),
    }))
    .filter((g) => g.names.length);
}
