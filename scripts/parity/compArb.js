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
 * untabulated nuclide, an unbound anion, …), and with probability ½ a layer switch on at the
 * first op's frame or earlier, and sometimes off again later.
 * @module scripts/parity/compArb
 */
import fc from 'fast-check';
import { TICKLE_OPS } from '../../src/sim/simCoreCompCmds.js';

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
 * loads with it on, the switch is a no-op), and in a quarter of the cases a
 * switch off at or after the first op (`fc.option` would add it in four
 * fifths, and the later ops would mostly be `layerOff`). Every draw shrinks
 * on its own, toward fewer ops, frame 0 and no switch off.
 * @param {{ slots: number[] }} s @param {number} frames @param {number} [max]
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
    })
    .map(({ ops, on, off }) => {
      const first = Math.min(...ops.map((t) => t.atFrame));
      const sw = [layerSwitch(Math.min(on, first), true)];
      if (off !== null) sw.push(layerSwitch(Math.max(first, off), false));
      return [...sw, ...ops];
    });
}
