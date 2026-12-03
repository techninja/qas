/**
 * The Cloud_Modes of the orbital clouds (canvas-first-ui Req 30.14, 30.24;
 * design §23), pure and dependency-free so the view persistence, the
 * Toolbar and the renderer share them without loading the Orbital_Fits.
 * @module sim/splat/splatCloudMode
 */

/** The Cloud_Modes, in the order the Density / Orbitals switch lists them. */
export const CLOUD_MODES = Object.freeze(['density', 'orbitals']);
/** Cloud_Mode drawn when none is given (Req 30.14). */
export const DEFAULT_CLOUD_MODE = 'orbitals';

/**
 * A known Cloud_Mode, or the default for anything else.
 * @param {unknown} mode @returns {'density' | 'orbitals'}
 */
export const cloudModeOf = (mode) =>
  /** @type {'density' | 'orbitals'} */ (
    typeof mode === 'string' && CLOUD_MODES.includes(mode) ? mode : DEFAULT_CLOUD_MODE
  );
