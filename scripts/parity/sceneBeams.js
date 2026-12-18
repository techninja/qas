/**
 * Scene_Beam_Switch parity (subatomic-expansion task 15.5, Req 52.1, 52.2,
 * 52.6; design Component 28, D30, extending Property 6). A switch is the case
 * command `{ atFrame, type: 'sceneBeam', on }`, the Commands_File entry and
 * the worker message as is:
 *
 *   CLI:     the entry, or `--scene-beam <frame>:<on|off>` → `[beam] frame=… on=…`
 *   worker:  ['sceneBeam', { on }]                         → `{ on, beam }`
 *   Wasm:    wasm_scene_beam(on)                           → whether the scene has a beam
 *
 * What a stopped beam does not emit (its particles, births, tracks, captures,
 * decays and the hash) the legs already compare. The generator draws up to
 * three switches on any scene; `caseArb.js::compCaseArb` draws a third of
 * its cases on a scene with a beam (neutron_activation). The fixed script
 * of a layer-on parity run (`SWITCHES`, appended to `particles.js`'s spawns,
 * so every layer-on scene of `parity-presets.js` and `experiments.js` runs
 * it): the beam off at 5/16 of the run and on again at 9/16, which drops
 * neutron_activation's bursts at 135 of 300 frames and 225–315 of 600.
 * @module scripts/parity/sceneBeams
 */
import fc from 'fast-check';

/** [fraction of the run, switch] (see the module comment). */
export const SWITCHES = [
  [5 / 16, { type: 'sceneBeam', on: false }],
  [9 / 16, { type: 'sceneBeam', on: true }],
];

/** The `qas_sim` option of switch `m`. */
export const switchOpts = (/** @type {{ atFrame: number, on: boolean }} */ m) => [
  '--scene-beam',
  `${m.atFrame}:${m.on ? 'on' : 'off'}`,
];

/** Up to `max` switches on any scene, each at a frame < frames. */
export const sceneBeams = (/** @type {number} */ frames, max = 3) =>
  fc.array(
    fc.record({ atFrame: fc.nat(frames - 1), type: fc.constant('sceneBeam'), on: fc.boolean() }),
    { maxLength: max },
  );

/** True for a scene table row (`caseArb.js::sceneTable`) whose scene has a beam. */
export const hasBeam = (/** @type {{ ignition?: any }} */ s) => s.ignition?.type === 'beam';

/** `[frame, on]` of each `[beam] frame=… on=…` line, in apply order. @param {string} err */
export const cliSceneBeams = (err) =>
  [...err.matchAll(/^\[beam\] frame=(\d+) on=(true|false)$/gm)].map((m) => [Number(m[1]), m[2] === 'true']); // prettier-ignore

/**
 * The first Scene_Beam_Switch disagreement of a case on a scene with
 * (`beam`) or without a beam, or null: a Wasm_Build return other than
 * `beam`, a worker reply other than `{ on, beam }`, or CLI `[beam]` lines
 * other than the switches in apply order (frame, then case order).
 * @param {any[]} cmds @param {any[]} wasmReplies @param {any[]} workerReplies
 * @param {[number, boolean][]} lines @param {boolean} beam
 */
export function sceneBeamReplyMismatch(cmds, wasmReplies, workerReplies, lines, beam) {
  const sw = cmds.map((m, i) => [m, i]).filter(([m]) => m.type === 'sceneBeam');
  for (const [m, i] of sw) {
    const got = workerReplies[i];
    if (wasmReplies[i] !== beam || got?.on !== m.on || got?.beam !== beam)
      return `command ${i} (sceneBeam ${m.on}): worker ${JSON.stringify(got)}, Wasm_Build ${wasmReplies[i]}, beam ${beam}`; // prettier-ignore
  }
  const want = sw.sort((a, b) => a[0].atFrame - b[0].atFrame || a[1] - b[1]).map(([m]) => [m.atFrame, m.on]); // prettier-ignore
  return JSON.stringify(want) === JSON.stringify(lines)
    ? null
    : `[beam] lines: CLI ${JSON.stringify(lines)}, case ${JSON.stringify(want)}`;
}
