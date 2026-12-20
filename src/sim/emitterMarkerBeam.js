/** Scene-beam Emitter_Marker labels and energies. */
import { sceneBeamSource } from "#sim/sceneBeam.js";
import { NUCLEON_KINDS } from "#sim/radiationNucleons.js";
import { PARTICLE_KINDS } from "#sim/simProtocolLayout.js";
import { energyText } from "#sim/particlePalette.js";

/** Boltzmann's constant, eV/K (R / KJ_PER_EV, as the kernel's kT). */
export const KB_EV = 8.617333262e-5;
/** The moderator temperature while the bath is at 0 K (`beam::THERMAL_REF_K`). */
export const THERMAL_REF_K = 293.6;

/**
 * @typedef {import('#sim/sceneBeam.js').SceneBeamSource & { type: 'beam',
 *   particle: string, eV: number | null, title: string, detail: string,
 *   label: string }} BeamEmitter
 */

/** kT (eV) of the thermal beam's moderator at the kernel's bath `bathK`. */
export const thermalEv = (bathK) =>
  KB_EV * (bathK > 0 && Number.isFinite(bathK) ? bathK : THERMAL_REF_K);

/** The loaded scene's beam marker, or null when it has no scene beam. */
export function beamEmitter(ign, { bathK = NaN, frame = 0 } = {}) {
  const source = sceneBeamSource(ign, frame);
  if (!source) return null;
  const particle = PARTICLE_KINDS[ign.el_a];
  const kind =
    particle === "electron"
      ? { particle, name: "Electron", like: "an electron gun" }
      : /** @type {any} */ (NUCLEON_KINDS.find((k) => k.key === source.kind));
  if (!kind) return null;
  const eV =
    ign.mode === "thermal"
      ? thermalEv(bathK)
      : ign.mode === "ambe"
        ? null
        : Number(ign.energy_kj) * 1e3;
  const energy = eV === null ? "mean 4.2 MeV" : energyText(eV);
  const name =
    kind.particle === "proton"
      ? "Protons"
      : kind.particle === "electron"
        ? "Electrons"
        : `${kind.name}s`;
  const title = `${name} · ${energy}`;
  const detail = String(kind.like).replace(/^an? /, "");
  return {
    ...source,
    type: "beam",
    particle: kind.particle,
    eV,
    title,
    detail,
    label: `${title} · ${detail}`,
  };
}
