/**
 * Sim_Worker core: nucleon capture commands (subatomic-expansion tasks 3.23
 * and 3.24, Req 31.4, 31.5, 31.7, 32.3). `crossSectionScale` sets the Cross_Section_Scale
 * with `wasm_set_cross_section_scale`, as the CLI `--cross-section-scale`
 * and the Commands_File `crossSectionScale` entry do; `captureLog` reads the
 * last frame's Capture_Events (`wasm_capture_log`, the `qas_sim --events` NC
 * lines); `captureInfo` gives the Inspector the scale, the capture counts,
 * the Capture_Table row of a nuclide, the Coulomb_Barrier of a proton on it
 * and the last capture. With `atFrame: f`
 * the core applies either before frame f+1 is stepped (`simCore.js`
 * `applyDue`). Merged into `simCoreParticleCmds.js`. Relative imports only
 * (worker scope has no import map).
 * @module sim/simCoreCaptureCmds
 */

/** f64 per Capture_Event (`capture::CX_STRIDE`). */
export const CAPTURE_STRIDE = 22;
/** Capture_Event columns in kernel order (`capture::CX_*`). */
export const CAPTURE_COLUMNS = Object.freeze(
  'frame particle kind slot z0 n0 z1 n1 b_pm e_rel_ev sigma_b p s_kev e_star_kev n_gamma first_photon e1_kev e2_kev e3_kev recoil_kev medium_kev flags'.split(
    ' ',
  ),
);
/** Capture_Event flag bits (`capture::CXF_*`). */
export const CAPTURE_FLAGS = Object.freeze({
  CAPPED: 1,
  UNSPAWNED: 2,
  BREAKUP: 4,
  SPLIT: 8,
  SCALED: 16,
  ELEMENT_ROW: 32,
});
/** Capture_Table channels by code (`capture.inc` `CAPTURE_*`). */
export const CAPTURE_CHANNELS = Object.freeze(['ng', 'np', 'na', 'nf']);
/** Capture_Table row flags (`CAPTURE_FLAG_*`). */
export const CAPTURE_ROW_FLAGS = Object.freeze({ LIMIT: 1, NO_UNC: 2, ELEMENT_ROW: 4 });
/** Counters before the last event in `wasm_capture_stats` (`protons`, `below_barrier` at 9, 10). */
const N_STATS = 11;
/** The reads here, which the event log does not record (`simCore.js` READS). */
export const CAPTURE_READS = ['captureLog', 'captureInfo'];

/**
 * The Inspector's capture record: `{ scale, captured, protons, row,
 * barrierKev, last }`. `captured` counts both kinds and `protons` the
 * proton captures (task 3.24). `row` is the Capture_Table row of (`z`, `n`)
 * as `{ sigma, channel, limit }` or null (no row: no capture); `barrierKev`
 * the kernel's Coulomb_Barrier for a proton on that nucleus
 * (`wasm_coulomb_barrier_kev`), null for an older build; `last` the last
 * Capture_Event since the load by column name, or null before the first,
 * with `here` true when it changed the atom of page id `id`.
 * @param {any} c @param {{ id?: number, z: number, n: number }} cmd
 */
export function captureInfo(c, cmd) {
  const [z, n] = [Number(cmd.z), Number(cmd.n)];
  const s = Array.from(c.wasm.wasm_capture_stats?.() ?? []);
  const r = Array.from(c.wasm.wasm_capture_row?.(z, n) ?? []);
  const row = r.length
    ? { sigma: r[0], channel: CAPTURE_CHANNELS[r[1]] ?? 'ng', limit: (r[2] & 1) !== 0 }
    : null;
  const [captured, protons] = [s[1] ?? 0, s[9] ?? 0];
  const barrierKev = c.wasm.wasm_coulomb_barrier_kev?.(z, z + n) ?? null;
  const ev = s.slice(N_STATS, N_STATS + CAPTURE_STRIDE);
  const last = captured > 0 ? Object.fromEntries(CAPTURE_COLUMNS.map((k, i) => [k, ev[i]])) : null;
  if (last) last.here = cmd.id !== undefined && c.slotOf(Number(cmd.id)) === last.slot;
  return { scale: s[0] ?? 1, captured, protons, row, barrierKev, last };
}

/** @type {Record<string, (c: any, cmd: any) => any>} */
export const CAPTURE_COMMANDS = {
  /**
   * Set the Cross_Section_Scale `scale` (finite, ≥ 0; 0 stops every
   * capture). It lasts until the next load or reset, which set it back to 1
   * (the tabulated cross sections) or the scene's own (neutron_activation's
   * 10⁸, task 3.33). Returns `{ ok, scale }`: ok false,
   * nothing changed, for a negative or non-finite scale.
   */
  crossSectionScale(c, cmd) {
    const ok = c.wasm.wasm_set_cross_section_scale(Number(cmd.scale));
    return { ok, scale: c.wasm.wasm_get_cross_section_scale() };
  },
  /**
   * Read: the last frame's Capture_Events, `CAPTURE_STRIDE` numbers each in
   * `CAPTURE_COLUMNS` order; empty while the layer is off or for an older
   * build. Stamped `atFrame: k`, it reads the captures of the step to frame k.
   */
  captureLog: (c) => Array.from(c.wasm.wasm_capture_log?.() ?? []),
  captureInfo,
};
