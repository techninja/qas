/**
 * Nucleon beam generator for the Property 6 parity cases (subatomic-expansion
 * task 3.32, Req 33.3; `compArb.js::layerOnCommands` draws up to two). A
 * beam is an `emitNucleon` case command (`beams.js`, `caseCommands.js`): the
 * Commands_File entry and the worker message as is, `wasm_emit_nucleon` on
 * the raw Wasm_Build.
 *
 * Generated, at a frame in [0, frames): mostly a neutron or a proton, and in
 * one draw of eight any other kind, which every leg refuses (`badKind`);
 * anywhere in the x–y box at |z| ≤ 100 pm; an isotropic burst (a zero
 * direction) or a beam along any direction; any spectrum, with a mono
 * energy log-uniform in [10⁻⁵, 2·10⁴] keV (a thermal neutron that drifts and
 * is captured, a proton that stops and becomes H⁺, one above a Coulomb
 * barrier) and `ke` 0 in a quarter of the draws (refused for a mono beam,
 * ignored by the two spectra); and 0 to 6 nucleons. The kernel draws each
 * nucleon's energy and direction, refuses while the layer is off and drops
 * past capacity.
 * @module scripts/parity/beamArb
 */
import fc from 'fast-check';
import { PARTICLE_KINDS } from '../../src/sim/simProtocolLayout.js';
import { BEAM_SPECTRA } from '../../src/sim/simCoreBeamCmds.js';

/** Uniform by value in [lo, hi] (`fc.double` crowds next to 0). */
const num = (lo, hi) =>
  fc.integer({ min: 0, max: 2 ** 32 - 1 }).map((i) => lo + ((hi - lo) * i) / (2 ** 32 - 1));

/** One `emitNucleon` case command on scene `s` (`{ box }`) at a frame < frames. */
export function beam(s, frames) {
  const dir = fc.oneof(fc.constant([0, 0, 0]), fc.tuple(num(-1, 1), num(-1, 1), num(-1, 1)));
  return fc
    .record({
      atFrame: fc.nat(frames - 1),
      kind: fc.oneof(
        { arbitrary: fc.constantFrom('neutron', 'proton'), weight: 7 },
        { arbitrary: fc.constantFrom(...PARTICLE_KINDS), weight: 1 },
      ),
      x: num(0, s.box[0]),
      y: num(0, s.box[1]),
      z: num(-100, 100),
      d: dir,
      spectrum: fc.constantFrom(...BEAM_SPECTRA),
      ke: fc.oneof(
        { arbitrary: num(-5, Math.log10(2e4)).map((e) => 10 ** e), weight: 3 },
        { arbitrary: fc.constant(0), weight: 1 },
      ),
      count: fc.integer({ min: 0, max: 6 }),
    })
    .map(({ d: [dx, dy, dz], ...b }) => ({ ...b, type: 'emitNucleon', dx, dy, dz }));
}
