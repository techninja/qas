/**
 * The Emitter_Markers of the loaded scene (subatomic-expansion task 15.11;
 * Req 54.1, 54.2, 54.4; design Component 29, OD32). Pure: where each scene
 * source is and what its label says, from the Emitter_Read (the scene meta's
 * `ignition`, `wasm_get_scene_meta`, which the loader keeps in
 * `SimState.currentIgnition`) and the box. `rendererEmitter.js` draws them.
 *
 * - A scene beam (`Ignition::Beam`, neutron_activation): at the kernel's
 *   origin and along its direction (none: isotropic), `sceneBeam.js`'s read,
 *   labelled with its kind and energy over its source: "Thermal neutrons ·
 *   25.7 meV" over "moderated source". A thermal beam's energy is kT at the
 *   kernel's bath, as `beam::thermal_kt_kev` samples it (293.6 K at 0 K).
 * - A Light_Source: a photolysis (ozone, knallgas_3d_ign, h2_cl2) or a
 *   photon-mode Spark (knallgas, knallgas_3d, h2_f2). The kernel kicks along
 *   bond axes, so it has no origin: the page places the lamp on the box's
 *   left face, centred (`lightSourceAt`, world (0, H/2, 0) pm, in 2D and 3D;
 *   its light enters the box from the left). Its photon energy is the scene
 *   meta's `energy_kj` (ozone 984 kJ/mol = 10.2 eV, λ = hc/E = 121.6 nm). A
 *   photolysis is a lamp, a photon-mode Spark a flash: "UV lamp · 121.6 nm",
 *   "UV flash · 199.4 nm", "Blue flash · 478.5 nm".
 * Every other ignition (none, thermal, a discharge or collision Spark, a
 * thermal pulse) has no marker. Nothing here reads the delivery: a marker is
 * there from the load.
 * @module sim/emitterMarker
 */
import { sceneBeamSource } from '#sim/sceneBeam.js';
import { NUCLEON_KINDS } from '#sim/radiationNucleons.js';
import { energyText, photonBand, photonCss, wavelengthNm } from '#sim/particlePalette.js';

/** kJ/mol per eV (`qeq::KJ_PER_EV`). */
export const KJ_PER_EV = 96.48533212;
/** Boltzmann's constant, eV/K (R / KJ_PER_EV, as the kernel's kT). */
export const KB_EV = 8.617333262e-5;
/** The moderator temperature while the bath is at 0 K (`beam::THERMAL_REF_K`). */
export const THERMAL_REF_K = 293.6;
/** A Light_Source's kind by its Photolysis_Record source code (`PHOTOLYSIS_SOURCES`). */
export const LIGHT_KINDS = Object.freeze({ 1: 'lamp', 2: 'flash' });
/** The colour name of a visible wavelength: the first whose upper edge (nm) is above it. */
const HUES = [[450, 'Violet'], [495, 'Blue'], [570, 'Green'], [590, 'Yellow'], [620, 'Orange'], [Infinity, 'Red']]; // prettier-ignore

/**
 * @typedef {{ type: 'light', x: number, y: number, z: number, source: 1 | 2,
 *   kj: number, eV: number, nm: number, band: string, style: string, colour: string,
 *   title: string, detail: string, label: string }} LightSource
 *   world pm; `source` the Photolysis_Record code (1 photolysis, 2 photon-mode
 *   Spark); `kj` and `eV` the photon energy; `nm` its wavelength; `band`,
 *   `style` and `colour` its Particle_Palette band key, line style and CSS colour
 */
/**
 * @typedef {import('#sim/sceneBeam.js').SceneBeamSource & { type: 'beam',
 *   particle: string, eV: number | null, title: string, detail: string,
 *   label: string }} BeamEmitter  `eV` the beam's energy (null for Am-Be's spectrum)
 */

/**
 * The Photolysis_Record source code of a scene meta `ignition` that is a
 * Light_Source: 1 a photolysis, 2 a photon-mode Spark; else 0.
 * @param {any} ign
 */
export const lightCode = (ign) =>
  ign?.type === 'photolysis' ? 1 : ign?.type === 'spark' && ign.mode === 'photon' ? 2 : 0;

/**
 * The Light_Source placement: the box's left face, centred, world pm (x 0,
 * y H/2, z 0: the box's mid depth). @param {ArrayLike<number>} box  [W, H, D] pm
 */
export const lightSourceAt = (box) => ({ x: 0, y: (Number(box?.[1]) || 0) / 2, z: 0 });

/** "UV", "Blue", "IR": the band of a photon of `eV`, a visible one by its colour. */
function bandName(/** @type {number} */ eV, /** @type {number} */ nm) {
  const b = photonBand(eV);
  return b.key === 'visible' ? /** @type {any[]} */ (HUES.find(([to]) => nm < to))[1] : b.short;
}

/**
 * The loaded scene's Light_Source, or null when its ignition has none (or no
 * photon energy). Task 15.13 draws its Photon_Rays from here.
 * @param {any} ign  the scene meta's `ignition`
 * @param {ArrayLike<number>} box  [W, H, D] pm
 * @returns {LightSource | null}
 */
export function lightSource(ign, box) {
  const source = lightCode(ign);
  const kj = Number(ign?.energy_kj);
  if (!source || !(kj > 0) || !Number.isFinite(kj)) return null;
  const eV = kj / KJ_PER_EV;
  const nm = wavelengthNm(eV);
  const band = photonBand(eV);
  const title = `${bandName(eV, nm)} ${LIGHT_KINDS[source]} · ${nm.toFixed(1)} nm`;
  const detail = `${energyText(eV)} photons (${kj} kJ/mol)${source === 2 ? ' · with the Spark' : ''} · origin illustrative`; // prettier-ignore
  const at = lightSourceAt(box);
  const colour = photonCss(eV);
  const look = { band: band.key, style: band.style, colour };
  return { type: 'light', ...at, source, kj, eV, nm, ...look, title, detail, label: `${title} · ${detail}` }; // prettier-ignore
}

/**
 * kT (eV) of the thermal beam's moderator at the kernel's bath `bathK`
 * (`THERMAL_REF_K` at 0 K or an unknown bath). @param {number} bathK
 */
export const thermalEv = (bathK) => KB_EV * (bathK > 0 && Number.isFinite(bathK) ? bathK : THERMAL_REF_K); // prettier-ignore

/**
 * The loaded scene's beam marker, or null when it has no scene beam.
 * @param {any} ign  the scene meta's `ignition`
 * @param {{ bathK?: number, frame?: number }} [at]  the kernel's bath (K) and the Snapshot frame
 * @returns {BeamEmitter | null}
 */
export function beamEmitter(ign, { bathK = NaN, frame = 0 } = {}) {
  const s = sceneBeamSource(ign, frame);
  if (!s) return null;
  const kind = /** @type {any} */ (NUCLEON_KINDS.find((k) => k.key === s.kind));
  const eV = ign.mode === 'thermal' ? thermalEv(bathK) : ign.mode === 'ambe' ? null : Number(ign.energy_kj) * 1e3; // prettier-ignore
  const energy = eV === null ? 'mean 4.2 MeV' : energyText(eV);
  const name = kind.particle === 'proton' ? 'Protons' : `${kind.name}s`;
  const title = `${name} · ${energy}`;
  const detail = String(kind.like).replace(/^an? /, '');
  return { ...s, type: 'beam', particle: kind.particle, eV, title, detail, label: `${title} · ${detail}` }; // prettier-ignore
}

/**
 * Every Emitter_Marker of the loaded scene: its beam or its Light_Source
 * (a scene has at most one ignition, so at most one), none for any other.
 * @param {any} ign @param {ArrayLike<number>} box  [W, H, D] pm
 * @param {{ bathK?: number, frame?: number }} [at]
 * @returns {(BeamEmitter | LightSource)[]}
 */
export function emitterMarkers(ign, box, at = {}) {
  const m = beamEmitter(ign, at) ?? lightSource(ign, box);
  return m ? [m] : [];
}
