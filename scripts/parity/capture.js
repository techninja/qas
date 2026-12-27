/**
 * Capture_Event parity (subatomic-expansion tasks 3.23 and 3.24, Req 31.4,
 * 31.5, 32.2, 6.5): the neutron and proton captures of a layer-on run, bit for bit across the CLI
 * (`qas_sim --events` NC lines), the raw Wasm_Build (`wasm_capture_log`
 * after each step) and the Sim_Worker (a `captureLog` read stamped at each
 * frame).
 *
 * A row is the kernel's `[frame, particle, kind, slot, z0, n0, z1, n1, b_pm,
 * e_rel_ev, sigma_b, p, s_kev, e_star_kev, n_gamma, first_photon, e1_kev,
 * e2_kev, e3_kev, recoil_kev, medium_kev, flags]` (`CAPTURE_COLUMNS`); the
 * NC line names the kind (`PARTICLE_KINDS`) and prints the reals in the
 * shortest form that reads back to the same f64.
 * @module scripts/parity/capture
 */
import { CAPTURE_COLUMNS, CAPTURE_STRIDE } from '../../src/sim/simCoreCaptureCmds.js';
import { PARTICLE_KINDS } from '../../src/sim/simProtocolLayout.js';
import { chunkRows, sameRows } from './rows.js';

/**
 * The Cross_Section_Scale of a layer-on parity run: the script's frame-0
 * thermal neutron (`particles.js`) is captured by atom_builder's lone ¹H at
 * p = 1, ¹H(n,γ)²H with its 2223.25 keV photon, and its frame-0 20 MeV
 * proton by the ²H above the Coulomb barrier at p = 0.999 (task 3.24).
 */
export const XS_SCALE = 1e12;

/** Capture_Event rows of a flat `wasm_capture_log` / `captureLog` read. @param {ArrayLike<number>} flat */
export const captureRows = (flat) => chunkRows(flat ?? [], CAPTURE_STRIDE);

/** The rows of the `NC` lines, in print order. @param {string} err */
export const cliCaptures = (err) =>
  err
    .split('\n')
    .filter((l) => l.startsWith('NC\t'))
    .map((l) => l.split('\t').slice(1))
    .map((c) => [
      Number(c[0]),
      Number(c[1]),
      PARTICLE_KINDS.indexOf(c[2]),
      ...c.slice(3).map(Number),
    ]);

/**
 * The first difference between a leg's Capture_Event rows and the CLI's, or
 * null. @param {number[][]} rows @param {string} cliErr
 */
export function captureMismatch(rows, cliErr) {
  const cli = cliCaptures(cliErr);
  if (sameRows(rows, cli)) return null;
  const k = rows.findIndex((r, i) => !sameRows([r], cli[i] ? [cli[i]] : []));
  const i = k < 0 ? Math.min(rows.length, cli.length) : k;
  const col = rows[i] && cli[i] ? rows[i].findIndex((x, c) => !sameRows([[x]], [[cli[i][c]]])) : -1;
  const name = col >= 0 ? CAPTURE_COLUMNS[col] : 'row';
  return `capture row ${i} (${rows.length} vs ${cli.length} rows) ${name}: ${rows[i]?.[col]} ≠ CLI ${cli[i]?.[col]}`;
}
