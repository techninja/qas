/**
 * Pure command records for the Photon_Source and Electron_Gun. Keeping their
 * wire shape here leaves the pointer router concerned only with tool state.
 * @module pages/sandbox/sandboxFieldRadiationEmit
 */

/** @typedef {{x: number, y: number, z: number}} WorldPoint */
/** @typedef {[number, number, number]} Direction */

/** Build one frame-stamped Photon_Source command payload. */
export function photonEmission(at, dir, wavelength) {
  return {
    x: at.x,
    y: at.y,
    z: at.z,
    dx: dir?.[0] ?? 0,
    dy: dir?.[1] ?? 0,
    dz: dir?.[2] ?? 0,
    wavelength,
  };
}

/** Build one frame-stamped Electron_Gun command payload. */
export function electronEmission(at, dir, ke) {
  return {
    x: at.x,
    y: at.y,
    z: at.z,
    dx: dir[0],
    dy: dir[1],
    dz: dir[2],
    ke,
  };
}
