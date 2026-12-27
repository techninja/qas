/**
 * Nucleon beam parity (subatomic-expansion task 3.32, Req 33.3): a beam is
 * a case command `{ atFrame, type: 'emitNucleon', kind, x, y, z, dx, dy,
 * dz, spectrum, ke, count }`, the Commands_File entry and the worker message
 * as is, the CLI `--beam` option (`beamArg`) and `wasm_emit_nucleon`
 * (`wasmBeam`). The kernel draws each nucleon's energy and isotropic
 * direction, so the particle rows, track vertices, captures and decays the
 * legs already compare cover what a beam emits.
 *
 * The fixed beams of a layer-on parity run (`particles.js::particleScript`
 * appends them to its spawns, so every layer-on scene of `parity-presets.js`
 * and `experiments.js` runs them on all three legs): in a box of at least
 * 1600 pm (atom_builder's 2000 × 1200 × 400, the decay scenes' cube), an
 * isotropic burst of 3 thermal neutrons at 3/16 of the run (after
 * `decay.js::DECAY_AT` on atom_builder each decays at its first boundary,
 * task 3.21), 2 Am-Be neutrons along a beam at 1/2, and 2 protons of 5 MeV
 * at 5/8 that cross the box and slow in the medium.
 * @module scripts/parity/beams
 */
import { PARTICLE_KINDS } from '../../src/sim/simProtocolLayout.js';
import { BEAM_SPECTRA, nucleonKind } from '../../src/sim/simCoreBeamCmds.js';

const B = (kind, x, y, z, dx, dy, dz, spectrum, ke, count) =>
  ({ type: 'emitNucleon', kind, x, y, z, dx, dy, dz, spectrum, ke, count }); // prettier-ignore
/** [fraction of the run, beam] (see the module comment). */
export const BEAMS = [
  [3 / 16, B('neutron', 1000, 1000, 0, 0, 0, 0, 'thermal', 0, 3)],
  [8 / 16, B('neutron', 200, 300, 0, 1, 0.3, 0.2, 'ambe', 0, 2)],
  [10 / 16, B('proton', 1500, 600, 0, -1, 0.1, 0, 'mono', 5000, 2)],
];

/** `--beam` value of beam `b`: a mono beam by its energy in keV, the others by the spectrum. */
export const beamArg = (b) =>
  `${b.atFrame}:${b.kind}:${b.spectrum === 'mono' ? b.ke : b.spectrum}:${b.x},${b.y},${b.z}:${b.dx},${b.dy},${b.dz}:${b.count}`;

/** Beam `b` in the raw Wasm_Build: the number spawned, or −code (an unknown spectrum is code 255). */
export function wasmBeam(w, b) {
  const s = BEAM_SPECTRA.indexOf(b.spectrum);
  const k = nucleonKind(b.kind);
  return w.wasm_emit_nucleon(k < 0 ? PARTICLE_KINDS.length : k, b.x, b.y, b.z, b.dx, b.dy, b.dz, s < 0 ? 255 : s, b.ke ?? 0, b.count); // prettier-ignore
}
