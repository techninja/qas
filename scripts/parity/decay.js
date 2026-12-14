/**
 * Decay_Log parity (subatomic-expansion task 3.2, Req 8.3, 8.9): the
 * Decay_Events of a layer-on run, bit for bit across the CLI (`qas_sim
 * --events` DE lines), the raw Wasm_Build (`wasm_decay_log` after each step)
 * and the Sim_Worker (a `decayLog` read stamped at each frame).
 *
 * A row is the kernel's `[frame, sub, slot, z0, n0, z1, n1, parent,
 * daughter, mode, q_kev, level_kev, flags, n_particles, first_particle,
 * nu_kev, recoil_kev, medium_kev]` (`DECAY_COLUMNS`; the last three since
 * task 3.6); the DE line names the mode (`DECAY_MODES`) and prints the
 * energies in the shortest form that reads back to the same f64.
 * @module scripts/parity/decay
 */
import { DECAY_COLUMNS, DECAY_MODES, DECAY_STRIDE } from '../../src/sim/simCoreDecayCmds.js';
import { chunkRows, sameRows } from './rows.js';

/**
 * The Decay_Clock factor of a parity run on a layer-on scene (from frame
 * `DECAY_AT`): atom_builder's
 * ³H (t½ 12.32 y) then decays with p = 0.026 per frame, so a 300-frame run
 * sees it (at the boundary of frame 59, seed 0); no other atom of the scene is
 * radioactive until the op script makes one.
 */
export const DECAY_SCALE = 1e22;

/**
 * The frame the parity run sets `DECAY_SCALE` at (task 3.23; until then the
 * load's real half-lives): at 10²² a free neutron decays at its first
 * boundary, so the script's frame-0 thermal neutron would never reach the ¹H
 * that captures it. The ³H's draws of frames 0–3 are above its p, so no
 * decay of the script moves. The CLI's `--decay-scale <frame>:<s>`, the
 * Wasm_Build's `wasm_set_decay_scale` before that frame's step and the
 * worker's `decayScale` stamped at it.
 */
export const DECAY_AT = 4;
/**
 * The Decay_Clock a parity run sets at `DECAY_AT`, from the factor the
 * scene load left (`wasm_get_decay_scale`, the worker's `decayInfo`):
 * `DECAY_SCALE` on a scene with the real half-lives (factor 1, atom_builder),
 * null on a scene with its own clock (task 3.11's decay scenes,
 * `scenes.rs::SCENE_LAYERS`), whose run then compares the decays the scene
 * shows. Every leg asks the same load, so they agree.
 * @param {number} loadScale
 * @returns {number | null}
 */
export const parityDecayScale = (loadScale) => (loadScale === 1 ? DECAY_SCALE : null);

/** Decay_Event rows of a flat `wasm_decay_log` / `decayLog` read. @param {ArrayLike<number>} flat */
export const decayRows = (flat) => chunkRows(flat, DECAY_STRIDE);

/** The rows of the `DE` lines, in print order. @param {string} err */
export const cliDecays = (err) =>
  err
    .split('\n')
    .filter((l) => l.startsWith('DE\t'))
    .map((l) => l.split('\t').slice(1))
    .map((c) => [
      ...c.slice(0, 9).map(Number),
      DECAY_MODES.indexOf(c[9]),
      ...c.slice(10).map(Number),
    ]);

/**
 * The first difference between a leg's Decay_Event rows and the CLI's, or null.
 * @param {number[][]} rows @param {string} cliErr
 */
export function decayMismatch(rows, cliErr) {
  const cli = cliDecays(cliErr);
  if (sameRows(rows, cli)) return null;
  const k = rows.findIndex((r, i) => !sameRows([r], cli[i] ? [cli[i]] : []));
  const i = k < 0 ? Math.min(rows.length, cli.length) : k;
  const col = rows[i] && cli[i] ? rows[i].findIndex((x, c) => !sameRows([[x]], [[cli[i][c]]])) : -1;
  const name = col >= 0 ? DECAY_COLUMNS[col] : 'row';
  return `decay row ${i} (${rows.length} vs ${cli.length} rows) ${name}: ${rows[i]?.[col]} ≠ CLI ${cli[i]?.[col]}`;
}
