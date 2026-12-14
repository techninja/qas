/**
 * Composition command generator for the parity cases (subatomic-expansion
 * task 1.14, Req 3.7, 5.4, 6.5; carried over from tasks 1.9 and 1.13).
 * Each `tickle` picks its atom once and names it both ways, as
 * `trapArb.js` does (`caseCommands.js`): the kernel slot for the CLI
 * Commands_File and the raw Wasm_Build, the load-order index for the
 * Sim_Worker id. A `subatomic` switch turns the Subatomic_Layer on or off
 * mid-run (the Developer_Drawer box), so a case on a layer-off scene can
 * still queue ops after a switch on, and an op while the layer is off is
 * rejected (`layerOff`) by every leg.
 *
 * Generated, each at a frame in [0, frames): up to `max` ops, any of the six
 * on any atom active at load (the kernel rejects what is invalid: Z < 1, an
 * unbound anion, …, and breaks up an unbound nucleus, task 3.19), and with probability ½ a layer switch on at the
 * first op's frame or earlier, and sometimes off again later.
 * @module scripts/parity/compArb
 */
import fc from 'fast-check';
import { TICKLE_OPS } from '../../src/sim/simCoreCompCmds.js';
import { PARTICLE_KINDS } from '../../src/sim/simProtocolLayout.js';
import { beam } from './beamArb.js';

/** One `tickle` case command on scene `s` (from `sceneAtoms`) at a frame < frames. */
export function tickle(s, frames) {
  return fc
    .record({
      f: fc.nat(frames - 1),
      atom: fc.nat(s.slots.length - 1),
      op: fc.constantFrom(...TICKLE_OPS),
    })
    .map(({ f, atom, op }) => ({ atFrame: f, type: 'tickle', slot: s.slots[atom], atom, op }));
}

/** A `subatomic` layer switch at `atFrame`. */
export const layerSwitch = (atFrame, on) => ({ atFrame, type: 'subatomic', on });

/**
 * Composition case commands on scene `s` with `atFrame` < `frames`: up to
 * `max` ops, and maybe a switch on before the first and a switch off after.
 * @param {{ slots: number[] }} s @param {number} frames @param {number} [max]
 */
export function compositionCommands(s, frames, max = 4) {
  return fc
    .record({
      ops: fc.array(tickle(s, frames), { maxLength: max }),
      on: fc.boolean(),
      off: fc.option(fc.nat(frames - 1), { nil: null }),
    })
    .map(({ ops, on, off }) => {
      if (!ops.length) return [];
      const first = Math.min(...ops.map((t) => t.atFrame));
      const sw = on ? [layerSwitch(first, true)] : [];
      // Off at or after the first op: the ops before it apply, the later ones are rejected.
      if (on && off !== null) sw.push(layerSwitch(Math.max(first, off), false));
      return [...sw, ...ops];
    });
}

/**
 * Property 6 composition commands (task 1.15) on scene `s`: 1 to `max` ops,
 * always a switch on at or before the first op's frame (so a scene that
 * loads with the layer off turns it on mid-run; on atom_builder, which
 * loads with it on, the switch is a no-op), mostly a `decayScale` from
 * `DECAY_SCALES` at the same frame (task 3.2), up to 3 `particle` spawns
 * (task 3.5; the switch on comes before them too), half the time a
 * `crossSectionScale` from `XS_SCALES` with the switch (task 3.23; a spawned
 * proton above a barrier is captured too, task 3.24), up to 2 nucleon beams
 * (`beamArb.js`, task 3.32), and in a quarter of the
 * cases a switch off at or after the first op (`fc.option` would add it in
 * four fifths, and the later ops would mostly be `layerOff`), which drops the
 * live particles and refuses the later spawns. Every draw shrinks on its
 * own, toward fewer ops and spawns, frame 0, no Decay_Clock and no switch off.
 * @param {{ slots: number[], box: number[] }} s @param {number} frames @param {number} [max]
 */
export function layerOnCommands(s, frames, max = 8) {
  const off = fc.oneof(
    { withCrossShrink: true },
    { arbitrary: fc.constant(null), weight: 3 },
    { arbitrary: fc.nat(frames - 1), weight: 1 },
  );
  return fc
    .record({
      ops: fc.array(tickle(s, frames), { minLength: 1, maxLength: max }),
      on: fc.nat(frames - 1),
      off,
      decay: fc.option(fc.constantFrom(...DECAY_SCALES), { nil: null }),
      spawns: fc.array(particle(s, frames), { maxLength: 3 }),
      xs: fc.option(fc.constantFrom(...XS_SCALES), { nil: null }),
      beams: fc.array(beam(s, frames), { maxLength: 2 }), // task 3.32
    })
    .map(({ ops, on, off, decay, spawns, xs, beams }) => {
      const first = Math.min(...ops.map((t) => t.atFrame));
      // On before the first op, spawn and beam (tasks 3.5, 3.32); off after the first op.
      const sw = [layerSwitch(Math.min(on, ...[...ops, ...spawns, ...beams].map((t) => t.atFrame)), true)]; // prettier-ignore
      // The Decay_Clock with the switch on (task 3.2), so ³H and the nuclides the ops make decay.
      if (decay !== null) sw.push({ atFrame: sw[0].atFrame, type: 'decayScale', scale: decay });
      // The Cross_Section_Scale with it (task 3.23), so the neutrons are captured.
      if (xs !== null) sw.push({ atFrame: sw[0].atFrame, type: 'crossSectionScale', scale: xs });
      if (off !== null) sw.push(layerSwitch(Math.max(first, off), false));
      return [...sw, ...ops, ...spawns, ...beams];
    });
}
/** Uniform by value in [lo, hi] (`fc.double` crowds next to 0). */
const num = (lo, hi) =>
  fc.integer({ min: 0, max: 2 ** 32 - 1 }).map((i) => lo + ((hi - lo) * i) / (2 ** 32 - 1));
/**
 * One `particle` spawn (task 3.5) on scene `s` at a frame < frames: any
 * kind, anywhere in the x–y box at |z| ≤ 100 pm, any direction, and a
 * kinetic energy log-uniform in [10⁻⁵, 10⁴] keV (a thermal neutron drifts,
 * a keV electron crosses the box in a frame), or in a quarter of the spawns
 * the thermal 25.3 meV, at which a proton or α stops and becomes an atom
 * (task 3.21). The kernel refuses a spawn while the layer is off and past
 * capacity.
 */
export function particle(s, frames) {
  return fc
    .record({
      atFrame: fc.nat(frames - 1),
      kind: fc.constantFrom(...PARTICLE_KINDS),
      x: num(0, s.box[0]),
      y: num(0, s.box[1]),
      z: num(-100, 100),
      d: fc.tuple(num(-1, 1), num(-1, 1), num(-1, 1)),
      ke: fc.oneof(
        { arbitrary: num(-5, 4).map((e) => 10 ** e), weight: 3 },
        { arbitrary: fc.constant(2.53e-5), weight: 1 },
      ),
    })
    .map(({ d: [dx, dy, dz], ...p }) => ({ ...p, type: 'particle', dx, dy, dz }));
}

/**
 * Decay_Clock factors of a Property 6 case (task 3.2): decays off, real
 * half-lives, ³H in about 40 frames, every radioactive atom at once.
 */
export const DECAY_SCALES = [0, 1, 1e22, 1e30];

/**
 * Cross_Section_Scales of a Property 6 case (task 3.23): capture off, the
 * tabulated cross sections, every thermal neutron at an ¹H, every neutron
 * at any capturing atom.
 */
export const XS_SCALES = [0, 1, 1e12, 1e20];
