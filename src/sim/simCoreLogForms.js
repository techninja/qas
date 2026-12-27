/**
 * Sim_Worker core: how the event log holds a command whose log form is not
 * the command itself (`simCore.js` `applyNow`), so that a session's log
 * replays on `qas_sim --commands`. Every other command is logged as sent,
 * without its typed arrays (`stripLarge`).
 * - `addAtomZ` (Z_Placement, subatomic-expansion task 13.3): the
 *   Commands_File `addAtom` entry with the CLI's defaults
 *   (`simCoreAddAtomZ.js` `zPlacementEntry`).
 * - `sceneBeam` (the Scene_Beam_Switch, task 15.5, Req 52.2; design
 *   Component 28, D30): `{ atFrame?, type: 'sceneBeam', on }` with `on` the
 *   boolean the worker applied (`simCoreControlCmds.js`), which the CLI parser
 *   requires.
 * `sceneBeamEntries` turns a log's switches into stamped Commands_File entries.
 * Relative imports only (worker scope has no import map).
 * @module sim/simCoreLogForms
 */
import { zPlacementEntry } from './simCoreAddAtomZ.js';

/**
 * The Commands_File `sceneBeam` entry of worker command `cmd`.
 * @param {Record<string, any>} cmd
 */
export const sceneBeamEntry = (cmd) => ({
  ...(cmd.atFrame === undefined ? {} : { atFrame: cmd.atFrame }),
  type: 'sceneBeam',
  on: Boolean(cmd.on),
});

/** The log forms by command type (no prototype). */
export const LOG_FORMS = Object.freeze(
  Object.assign(Object.create(null), { addAtomZ: zPlacementEntry, sceneBeam: sceneBeamEntry }),
);

/**
 * The Commands_File entries of the Scene_Beam_Switches in event log `log`,
 * stamped at the frame each was applied at.
 * @param {{ frame: number, cmd: Record<string, any> }[]} log
 */
export const sceneBeamEntries = (log) =>
  log
    .filter((e) => e.cmd.type === 'sceneBeam')
    .map(({ frame, cmd }) => sceneBeamEntry({ ...cmd, atFrame: frame }));
