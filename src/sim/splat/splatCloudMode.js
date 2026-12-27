/**
 * The Cloud_Modes of the orbital clouds (canvas-first-ui Req 30.14, 30.24,
 * 31.20–31.25; design §23, §24), pure and dependency-free so the view
 * persistence, the Toolbar and the renderer share them without loading the
 * Orbital_Fits.
 *
 * - `density`: the summed valence density (Density_Mode, task 21.4);
 * - `orbitals`: the orbital lobe silhouettes (Orbitals_Mode, tasks 21.5, 23.1);
 * - `combined` (the default since task 23.5, Req 31.21, which changes Req
 *   30.14): the density as a faint, desaturated backdrop with the lobes drawn
 *   on top (splatBackdrop.js).
 *
 * A mixture set is what one pass draws (`mixtureModeOf`): Combined_Mode has
 * none of its own, so the renderer draws its density pass and its lobe pass
 * with the Density and Orbitals mixtures.
 * @module sim/splat/splatCloudMode
 */

/** @typedef {'density' | 'orbitals' | 'combined'} CloudMode */

/** The Cloud_Modes, in the order the drawer's switch lists them. */
export const CLOUD_MODES = Object.freeze(['density', 'orbitals', 'combined']);
/** Cloud_Mode drawn when none is given or the stored one is unknown (Req 31.21). */
export const DEFAULT_CLOUD_MODE = 'combined';
/** The order the Toolbar's `clouds` button steps through (Req 31.25, design Property 21). */
export const CLOUD_CYCLE = Object.freeze(['combined', 'orbitals', 'density']);

/**
 * A known Cloud_Mode, or the default for anything else.
 * @param {unknown} mode @returns {CloudMode}
 */
export const cloudModeOf = (mode) =>
  /** @type {CloudMode} */ (
    typeof mode === 'string' && CLOUD_MODES.includes(mode) ? mode : DEFAULT_CLOUD_MODE
  );

/**
 * The Cloud_Mode after `mode` in the Toolbar cycle (an unknown mode counts as the default).
 * @param {unknown} mode @returns {CloudMode}
 */
export const nextCloudMode = (mode) =>
  /** @type {CloudMode} */ (CLOUD_CYCLE[(CLOUD_CYCLE.indexOf(cloudModeOf(mode)) + 1) % 3]);

/** Whether Cloud_Mode `mode` draws the orbital lobes (Orbitals and Combined). @param {unknown} mode */
export const drawsLobes = (mode) => cloudModeOf(mode) !== 'density';
/** Whether Cloud_Mode `mode` draws the density (Density and Combined). @param {unknown} mode */
export const drawsDensity = (mode) => cloudModeOf(mode) !== 'orbitals';

/**
 * The fitted mixture set one pass draws: 'density' for `density`, else 'orbitals' (the
 * mixtures' default, as before task 23.5).
 * @param {unknown} mode @returns {'density' | 'orbitals'}
 */
export const mixtureModeOf = (mode) => (mode === 'density' ? 'density' : 'orbitals');
