/**
 * Sim_Worker core: Z_Placement (subatomic-expansion task 13.3, Req 41.5;
 * design Component 23, D25). `addAtomZ` places one atom by proton count
 * with `wasm_add_atom_z`, which derives its element, mass and Atom_Composition
 * at once, layer on or off. It is applied at a frame boundary: at once
 * between two steps, or with `atFrame: f` before frame f + 1 is stepped
 * (`simCore.js` `applyDue`), as `tickle` is. Unlike the immediate
 * `addAtom`, the event log holds it in the Commands_File spelling
 * (`LOG_FORMS`), so `zPlacementEntries` turns a session's log into
 * `qas_sim --commands` entries that replay it. Relative imports only
 * (worker scope has no import map).
 * @module sim/simCoreAddAtomZ
 */
import { TICKLE_RESULTS } from './simCoreCompCmds.js';

/**
 * Names by Z_Placement code (`composition_api::CompError`; 0 = placed): 3
 * `zBelowOne`, 4 `zAboveMax`, 6 `neNegative`, 7 `neOverflow`, 8 `noNuclide`,
 * 11 `unbound`, 12 `unboundAnion`, 13 `noFreeSlot`, 14 `badInput`.
 */
export const Z_PLACEMENT_RESULTS = Object.freeze([...TICKLE_RESULTS, 'noFreeSlot', 'badInput']);
/** The code of a count that is not an integer, refused before the kernel. */
export const BAD_INPUT = 14;

/** @param {number} v @param {number} lo @param {number} hi */
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v < hi;

/**
 * The Commands_File `addAtom` entry of worker command `cmd`, as numbers,
 * with the defaults the CLI takes (`neutrons` −1, `z` and the velocity 0,
 * `charge` 0, `tEff` 298; a missing `x`, `y` or `protons` is NaN, which is
 * refused) and its `id`, which the CLI ignores; `atFrame` when stamped.
 * @param {Record<string, any>} cmd
 */
export function zPlacementEntry(cmd) {
  const n = (/** @type {string} */ k, /** @type {number} */ d) =>
    cmd[k] === undefined || cmd[k] === null ? d : Number(cmd[k]);
  return {
    ...(cmd.atFrame === undefined ? {} : { atFrame: cmd.atFrame }),
    type: 'addAtom',
    protons: n('protons', NaN),
    neutrons: n('neutrons', -1),
    x: n('x', NaN),
    y: n('y', NaN),
    z: n('z', 0),
    vx: n('vx', 0),
    vy: n('vy', 0),
    vz: n('vz', 0),
    charge: n('charge', 0),
    tEff: n('tEff', 298),
    id: cmd.id,
  };
}

/** How the event log holds a command whose log form is not the command itself (no prototype). */
export const LOG_FORMS = Object.freeze(Object.assign(Object.create(null), { addAtomZ: zPlacementEntry })); // prettier-ignore

/** Whether log entry `e` is a Z_Placement (the immediate `addAtom` has no `protons`). */
const isZPlacement = (/** @type {any} */ e) => e.cmd.type === 'addAtom' && 'protons' in e.cmd;

/**
 * The Commands_File entries of the Z_Placements in event log `log`, stamped
 * at the frame each was applied at. An entry with a non-finite value, which
 * JSON cannot hold, is left out: it was refused, and a refusal changes nothing.
 * @param {{ frame: number, cmd: Record<string, any> }[]} log
 */
export const zPlacementEntries = (log) =>
  log
    .filter(isZPlacement)
    .map(({ frame, cmd: { atFrame: _stamp, ...c } }) => ({ atFrame: frame, ...c }))
    .filter((c) => Object.values(c).every((v) => typeof v !== 'number' || Number.isFinite(v)));

/** @type {Record<string, (c: any, cmd: any) => any>} */
export const ADD_ATOM_Z_COMMANDS = {
  /**
   * Place an atom by proton count: `{ id, x, y, z, vx, vy, vz, protons,
   * neutrons = −1, charge = 0, tEff = 298, atFrame }`, `neutrons` −1 for the
   * natural nuclide of Z. Returns `{ slot, code }`: the kernel slot and 0,
   * with `id` mapped to the slot, or slot −1 and the refusal code
   * (`Z_PLACEMENT_RESULTS`) with nothing placed. A count that is not an
   * integer (`protons` 0 … 2³² − 1, `neutrons` and `charge` 32-bit) is
   * refused as 14 `badInput` without a kernel call, as the Commands_File
   * parser refuses it.
   */
  addAtomZ(c, cmd) {
    const e = zPlacementEntry(cmd);
    const i32 = (/** @type {number} */ v) => isInt(v, -(2 ** 31), 2 ** 31);
    if (!isInt(e.protons, 0, 2 ** 32) || !i32(e.neutrons) || !i32(e.charge))
      return { slot: -1, code: BAD_INPUT };
    const { x, y, z, vx, vy, vz } = e;
    const v = c.wasm.wasm_add_atom_z(x, y, z, vx, vy, vz, e.protons, e.neutrons, e.charge, e.tEff);
    if (v < 0) return { slot: -1, code: -v };
    c.slotToId.set(v, cmd.id);
    c.idToSlot.set(cmd.id, v);
    return { slot: v, code: 0 };
  },
};
