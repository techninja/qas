/**
 * The Neutron_Source's kinds (subatomic-expansion task 3.32; Req 33.1, 33.2,
 * 17.1, 17.8; design Component 18). Pure: the nucleon kinds of the source
 * palette and the `emitNucleon` Command a placed one sends.
 *
 * They are kinds of the Radioactive_Source (`radiationSources.js`), placed
 * and aimed the same way (a tap sets the point, a drag the direction) and on
 * the same emission schedule, so the Toolbar gains no button. Unlike the α,
 * β and γ kinds, which send one `particle` Command per particle with an
 * energy drawn here, a nucleon source sends one `emitNucleon` Command per
 * Snapshot with the count it owes, and the kernel draws the energies
 * (`physics::beam`), so a scene's `Ignition::Beam` and the CLI `--beam`
 * sample the same spectra.
 *
 * Kinds (Illustrative_Marker quantities: the spectra are the kernel's, the
 * rates are chosen to be seen):
 * - n thermal (the default nucleon): the moderated spectrum, a Maxwellian
 *   flux at the scene's bath temperature (most probable kT = 25.7 meV at
 *   298 K, mean 2kT), 4 per second at 1×;
 * - n Am-Be: fast neutrons, a coarse shape after ISO 8529-1 (mean 4.16 MeV,
 *   to 11 MeV), 4 per second; captured far less often (σ ∝ 1/v);
 * - p: a mono-energetic proton beam of 0.1, 1, 5, 10 or 20 MeV, 2 per second.
 *   A proton fuses only above the target's Coulomb barrier, which the
 *   Inspector shows (¹²⁷I 10.55 MeV, ³⁵Cl 4.78 MeV).
 * @module sim/radiationNucleons
 */

/** The proton beam's energies (MeV), one palette toggle each. */
export const PROTON_MEV = Object.freeze([0.1, 1, 5, 10, 20]);

/** @param {number} mev */
const proton = (mev) => ({
  ...{
    key: `p-${mev}`,
    particle: 'proton',
    glyph: 'p',
    name: 'Proton beam',
    like: 'an accelerator',
  },
  ...{ spectrum: 'mono', keV: 1e3 * mev, rate: 2, tag: `${mev}M`, mode: `p ${mev} MeV` },
});
// prettier-ignore
const KINDS = [
  { key: 'n-thermal', particle: 'neutron', glyph: 'n', name: 'Thermal neutron', like: 'a moderated source', spectrum: 'thermal', rate: 4, tag: 'kT', mode: 'n thermal', energy: 'a Maxwellian at the scene temperature' },
  { key: 'n-ambe', particle: 'neutron', glyph: 'n', name: 'Fast neutron', like: '²⁴¹Am-Be', spectrum: 'ambe', rate: 4, tag: '≈4M', mode: 'n Am-Be', energy: 'up to 11 MeV, mean 4.2 MeV' },
  ...PROTON_MEV.map(proton),
];
/** @type {readonly import('#sim/radiationSources.js').SourceKind[]} */
export const NUCLEON_KINDS = Object.freeze(KINDS.map((k) => Object.freeze(k)));

/** The palette hint over the nucleon toggles. */
export const NUCLEON_HINT = 'Neutrons and protons: tap to place a source, drag to aim a beam';
/** The teaching hint under the proton toggles (Req 32; the Inspector shows each atom's barrier). */
export const BARRIER_HINT =
  'Protons fuse only above the Coulomb barrier (¹²⁷I: 10.55 MeV, ³⁵Cl: 4.78 MeV); select an atom to see its barrier in the Inspector';
/** The Illustrative_Marker note of the nucleon kinds. */
export const NUCLEON_NOTE =
  'Illustrative: the thermal spectrum is a Maxwellian at the scene temperature, the Am-Be shape a coarse fit after ISO 8529-1 (mean 4.16 MeV); the mean rates are chosen to be seen; neutron trails keep 0.8 s of page-side positions and are not ionisation tracks';

/**
 * The `emitNucleon` Command arguments of `count` emissions of the placed
 * source `s` of nucleon kind `k`: along its beam, or isotropic (a zero
 * direction, the kernel draws one per nucleon).
 * @param {import('#sim/radiationSources.js').Source} s
 * @param {import('#sim/radiationSources.js').SourceKind} k @param {number} count
 */
export function nucleonEmission(s, k, count) {
  const [dx, dy, dz] = s.dir ?? [0, 0, 0];
  const { x, y, z } = s;
  return { kind: k.particle, x, y, z, dx, dy, dz, spectrum: k.spectrum, ke: k.keV ?? 0, count };
}
