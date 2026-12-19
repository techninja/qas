/**
 * Radiation_Particle buffer parity (subatomic-expansion task 3.5, Req 6.3,
 * 6.5, 34.1): the live particles after every frame of a layer-on run, bit
 * for bit across the CLI (`qas_sim --particles` P lines), the raw Wasm_Build
 * (`get_particles` after each step) and the Sim_Worker (a `particles` read
 * stamped at each frame), and the spawn replies.
 *
 * A row is `[frame, id, kind, x, y, z, ke]`: the frame counter after the
 * step, then the kernel's Snapshot record (kind by code, ke in keV). A spawn
 * is a case command `{ atFrame, type: 'particle', kind, x, y, z, dx, dy, dz,
 * ke }`: the Commands_File entry and the worker message as is, the CLI
 * `--particle` option, and `wasm_spawn_particle` (`wasmSpawn`). A born row
 * `[slot, particleId]` (task 3.21) names an atom made from a stopped proton
 * or α: the CLI `BORN` lines, `get_born_atoms`, the worker's `bornAtoms`.
 * @module scripts/parity/particles
 */
import { PARTICLE_KINDS, PARTICLE_STRIDE } from '../../src/sim/simProtocolLayout.js';
import { particleReply } from '../../src/sim/simCoreParticleCmds.js';
import { chunkRows, sameRows } from './rows.js';
import { BEAMS, beamArg, wasmBeam } from './beams.js';
import { SWITCHES, switchOpts } from './sceneBeams.js';
const P = (kind, x, y, z, dx, dy, dz, ke) => ({ type: 'particle', kind, x, y, z, dx, dy, dz, ke });
/**
 * The spawns of a layer-on parity run as [fraction of the run, spawn], in a
 * box of at least 2000 × 1200 × 400 pm (atom_builder's): a thermal neutron
 * (under `decay.js::DECAY_SCALE` it β⁻-decays at its first boundary into a
 * proton and an electron, task 3.21), a 661.657 keV photon that leaves at
 * a face, a 5 MeV α and a 100 keV electron that wrap and are spent within
 * their frame, a 1 eV proton that wraps at x = 2000 pm and drifts, a
 * 250 keV positron, and a thermal proton that stops at its first boundary
 * and becomes an H⁺ atom in the next free slot (task 3.21; slot 7 on
 * atom_builder). Task 3.9 adds, at frame 0, a 5 MeV α along y = 380 pm that
 * passes atom_builder's lone H at well under a pm and ionises it (a δ
 * electron of 2.7 keV), and, one frame after the thermal proton, a 1 eV
 * electron along y = 200 pm that the new H⁺ captures (a recombination
 * photon). Task 3.23 adds, at frame 0 after that α, a thermal neutron along
 * +x 1.5 pm before the lone H's frame-0 boundary position, 3 pm off its
 * track: at the `capture.js::XS_SCALE` it is captured there, ¹H(n,γ)²H with
 * one 2223.25 keV photon (the Decay_Clock waits for `decay.js::DECAY_AT`).
 * Task 3.24 adds, at frame 0, a 20 MeV proton along +z 2 pm off the ²H,
 * far above its 0.53 MeV Coulomb barrier: ²H + p → ³He⁺ with one 18.7 MeV
 * photon (p = 0.999 per pass at `XS_SCALE`). The ²H, not the Cl⁻ or Na⁺,
 * because the op script's +p on it at 1/8 then makes ⁴Li, which sheds the
 * proton back to the same ³He⁺, so every later op and decay keeps its target.
 * Task 3.27 slows the charged ones (α → He²⁺, 1 eV p → H⁺) and adds a 20 keV
 * positron at 15/16 that annihilates. A spawn is [fraction, spawn, frames
 * after it]; none meets another's frame on runs ≥ 16 frames but frame 0's.
 * Task 3.32 appends the beams of `beams.js` (`--beam`), task 15.5 the switches of `sceneBeams.js`.
 */
const SPAWNS = [
  [1 / 16, P('neutron', 400, 1000, 0, 1, 0.2, 0, 2.53e-5)],
  [3 / 16, P('photon', 700, 450, 0, 1, -1, 0.3, 661.657)],
  [5 / 16, P('alpha', 836.08, 780, 0, 0.2, 0.1, 1, 5000)],
  [7 / 16, P('electron', 1500, 300, 50, -1, 0.4, 0, 100)],
  [9 / 16, P('proton', 1990, 600, 0, 1, 0, 0.1, 1e-3)],
  [11 / 16, P('positron', 10, 10, 10, 1, 1, 1, 250)],
  [13 / 16, P('proton', 1700, 200, 0, 0.6, 0.8, 0, 2.53e-5)],
  [0, P('alpha', 600, 380, 0, 1, 0, 0, 5000)],
  [13 / 16, P('electron', 1650, 200, 0, 1, 0, 0, 1e-3), 1],
  [0, P('neutron', 999.8, 377.2, -0.4, 1, 0, 0, 2.53e-5)],
  [0, P('proton', 1352, 450, -150, 0, 0, 1, 2e4)],
  [15 / 16, P('positron', 300, 900, 0, 0.3, -1, 0.2, 20)],
];
/** The spawn script of a run of `frames` frames. @param {number} frames */
export const particleScript = (frames) =>
  [...SPAWNS, ...BEAMS, ...SWITCHES].map(([f, s, after = 0]) => ({
    atFrame: Math.min(frames - 1, Math.floor(Number(f) * frames) + Number(after)),
    ...s,
  }));
/** `--particle` value of spawn `s`. */
export const particleArg = (s) =>
  `${s.atFrame}:${s.kind}:${s.x},${s.y},${s.z}:${s.dx},${s.dy},${s.dz}:${s.ke}`;
/** `qas_sim` options: the P lines, the TV and PR lines (task 3.27), the PB (13.1) and PH (15.8) lines, each spawn, beam (3.32) and switch (15.5). */
// prettier-ignore
export const cliParticleArgs = (/** @type {any[]} */ spawns) => ['--particles', '--tracks', '--births', '--photolysis', ...spawns.flatMap((s) => (s.type === 'particle' ? ['--particle', particleArg(s)] : s.type === 'sceneBeam' ? switchOpts(s) : ['--beam', beamArg(s)]))];
/** Spawn `s` in the raw Wasm_Build: the id, or −code; a beam's count spawned (`wasmBeam`); a switch's `wasm_scene_beam`. */
// prettier-ignore
export const wasmSpawn = (w, s) => (s.type === 'emitNucleon' ? wasmBeam(w, s) : s.type === 'sceneBeam' ? w.wasm_scene_beam(s.on) : w.wasm_spawn_particle(PARTICLE_KINDS.indexOf(s.kind), s.x, s.y, s.z, s.dx, s.dy, s.dz, s.ke));
/** Rows of one read at `frame` (`get_particles` or the worker's `particles`). */
export const particleRows = (/** @type {number} */ frame, /** @type {ArrayLike<number>} */ flat) =>
  chunkRows(flat ?? [], PARTICLE_STRIDE).map((r) => [frame, ...r]);
/** The rows of the `P` lines, in print order. @param {string} err */
export const cliParticles = (err) =>
  err
    .split('\n')
    .filter((l) => l.startsWith('P\t'))
    .map((l) => l.split('\t').slice(1))
    .map((c) => [
      Number(c[0]),
      Number(c[1]),
      PARTICLE_KINDS.indexOf(c[2]),
      ...c.slice(3).map(Number),
    ]);
/** `[frame, kind, reason]` of each `[particle]` (or `[beam]`, task 3.32) refusal line. @param {string} err */
export const cliParticleRefusals = (err) =>
  [...err.matchAll(/^\[(?:particle|beam)\] frame (\d+) (\w+): (\w+)$/gm)].map((m) => [
    Number(m[1]),
    m[2],
    m[3],
  ]);
/** `[slot, particleId]` rows of a `get_born_atoms` read (task 3.21). @param {ArrayLike<number>} flat */
export const bornRows = (flat) => chunkRows(flat ?? [], 2);
/** `[slot, particleId]` of each `BORN` line after the run (`--particles`, task 3.21). @param {string} err */
export const cliBorn = (err) =>
  err
    .split('\n')
    .filter((l) => l.startsWith('BORN\t'))
    .map((l) => l.split('\t').slice(1).map(Number));
/**
 * The first difference between a leg's kernel-born atoms and the CLI's
 * `BORN` lines, or null (task 3.21). @param {number[][]} rows @param {string} cliErr
 */
export function bornMismatch(rows, cliErr) {
  const cli = cliBorn(cliErr);
  return sameRows(rows, cli)
    ? null
    : `born atoms: leg ${JSON.stringify(rows)}, CLI ${JSON.stringify(cli)}`;
}
/**
 * The first difference between a leg's particle rows and the CLI's, or null.
 * @param {number[][]} rows @param {string} cliErr
 */
export function particleMismatch(rows, cliErr) {
  const cli = cliParticles(cliErr);
  if (sameRows(rows, cli)) return null;
  const k = rows.findIndex((r, i) => !sameRows([r], cli[i] ? [cli[i]] : []));
  const i = k < 0 ? Math.min(rows.length, cli.length) : k;
  return `particle row ${i} (${rows.length} vs ${cli.length} rows): ${rows[i]?.join(' ')} ≠ CLI ${cli[i]?.join(' ')}`;
}
/**
 * The first spawn-reply disagreement of a case, or null: a worker reply
 * other than `particleReply` of the Wasm_Build's, or CLI `[particle]`
 * refusals (apply order) other than the spawns the Wasm_Build refused.
 * @param {any[]} cmds @param {any[]} wasmReplies @param {any[]} workerReplies @param {any[][]} cliRefusals
 */
export function particleReplyMismatch(cmds, wasmReplies, workerReplies, cliRefusals) {
  const kinds = new Set(['particle', 'emitNucleon']); // a beam replies its count (task 3.32)
  const spawns = cmds.map((m, i) => [m, i]).filter(([m]) => kinds.has(m.type));
  for (const [m, i] of spawns)
    if (workerReplies[i] !== particleReply(wasmReplies[i]))
      return `command ${i} (particle ${m.kind}): worker ${workerReplies[i]}, Wasm_Build ${wasmReplies[i]}`;
  const refused = spawns
    .sort((a, b) => a[0].atFrame - b[0].atFrame || a[1] - b[1])
    .filter(([, i]) => wasmReplies[i] < 0)
    .map(([m, i]) => [m.atFrame, m.kind, particleReply(wasmReplies[i])]);
  const same = JSON.stringify(refused) === JSON.stringify(cliRefusals);
  return same
    ? null
    : `refused spawns: CLI ${JSON.stringify(cliRefusals)}, Wasm_Build ${JSON.stringify(refused)}`;
}
