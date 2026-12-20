/**
 * A scene's own particle source (subatomic-expansion task 3.33, the kernel's
 * `Ignition::Beam`): the kernel emits its bursts with no Command. Nucleon
 * scenes use the source-palette presets; `xray_tube` uses the electron-gun
 * glyph and the same schedule/marker shape. The scene meta, kept in
 * `SimState.activeExperimentSpec`, gives the point and direction in
 * pm (a zero direction is isotropic), the particle kind code (`el_a`), the
 * spectrum (`mode`), the mono energy in keV (`energy_kj`) and the frames
 * between bursts (`frames`, from frame 0). Pure.
 * @module sim/sceneBeam
 */
import { NUCLEON_KINDS } from "#sim/radiationNucleons.js";
import { PARTICLE_KINDS } from "#sim/simProtocolLayout.js";

/**
 * @typedef {{ x: number, y: number, z: number, dir: number[] | null, kind: string,
 *   since: number }} SceneBeamSource
 *   `kind` a source-palette key (its glyph), `since` the frames since the last burst
 */

/**
 * The drawn source of the scene's beam at Snapshot frame `frame`, or null
 * when the scene has none.
 * @param {any} ign  the scene meta's `ignition`
 * @param {number} frame
 * @returns {SceneBeamSource | null}
 */
export function sceneBeamSource(ign, frame) {
  if (ign?.type !== "beam" || !Array.isArray(ign.pos) || ign.pos.length !== 3)
    return null;
  const particle = PARTICLE_KINDS[ign.el_a];
  const same = (/** @type {any} */ k) =>
    k.particle === particle &&
    k.spectrum === ign.mode &&
    (ign.mode !== "mono" || k.keV === ign.energy_kj);
  const found = NUCLEON_KINDS.find(same)?.key;
  const kind =
    found ??
    (particle === "electron"
      ? "beta-"
      : particle === "proton"
        ? "p-1"
        : "n-thermal");
  const [x, y, z] = ign.pos.map(Number);
  const d = Array.isArray(ign.dir) ? ign.dir.map(Number) : [0, 0, 0];
  const len = Math.hypot(d[0], d[1], d[2]);
  const every = Number(ign.frames);
  const since = every > 0 && frame >= 0 ? frame % every : Infinity;
  return { x, y, z, dir: len > 0 ? d.map((v) => v / len) : null, kind, since };
}
