/**
 * Byte layout of the Full_Tier kernel copy `nuclides_full.bin` (task 11.1,
 * design Component 14), little-endian, version 1. Each nuclide takes 24
 * bytes and each mode 8, stored column by column (one array per field, the
 * widest first, so every column is aligned to its width) because the
 * interleaved records gzip to 84 KB, over the 72 KiB Wasm budget, and the
 * columns to 67 KB:
 *
 *   z_first     u16 × 120   first nuclide of each Z (0–118), then the count
 *   n_range     u8 × 2 × 119, padded to 8 bytes: ground-state n_min, n_max of each Z
 *   mass_pu     i64         neutral-atom mass in 1e-12 u (mass_u = mass_pu / 1e12, exact)
 *   half_life_s f32         +inf stable, NaN none
 *   abundance   f32         0 when not primordial
 *   flags       u16         FLAG bits
 *   first_mode  u16
 *   z, n, isomer, n_modes   u8 each
 *   branch      f32         fraction of all decays, 0 when unknown
 *   kind, mode_flags, cluster_z, cluster_a   u8 each
 * @module scripts/tables/subatomic/fullLayout
 */
export const LAYOUT_VERSION = 1;
export const MAX_Z = 118;
export const NUCLIDE_BYTES = 24;
export const MODE_BYTES = 8;
export const Z_FIRST_AT = 0;
export const N_RANGE_AT = 2 * (MAX_Z + 2);
export const NUCLIDES_AT = Math.ceil((N_RANGE_AT + 2 * (MAX_Z + 1)) / 8) * 8;
const NUCLIDE_COLS = [
  ['MASS_PU', 8],
  ['HALF_LIFE', 4],
  ['ABUNDANCE', 4],
  ['FLAGS', 2],
  ['FIRST_MODE', 2],
  ['Z', 1],
  ['N', 1],
  ['ISOMER', 1],
  ['N_MODES', 1],
];
const MODE_COLS = [
  ['BRANCH', 4],
  ['KIND', 1],
  ['MODE_FLAGS', 1],
  ['CLUSTER_Z', 1],
  ['CLUSTER_A', 1],
];

/**
 * Byte offset and width of every column for `n` nuclides and `m` modes,
 * and the blob length.
 * @param {number} n @param {number} m
 * @returns {{ cols: Record<string, [number, number]>, bytes: number }}
 */
export function columns(n, m) {
  /** @type {Record<string, [number, number]>} */
  const cols = {};
  let at = NUCLIDES_AT;
  for (const [name, w] of NUCLIDE_COLS) [cols[name], at] = [[at, w], at + n * w];
  for (const [name, w] of MODE_COLS) [cols[name], at] = [[at, w], at + m * w];
  return { cols, bytes: at };
}
/** Nuclide flag bits (u16). */
export const FLAG = {
  STABLE: 1,
  UNBOUND: 2,
  MASS_ESTIMATED: 4,
  HL_ESTIMATED: 8,
  HL_LIMIT: 16,
  HL_NONE: 32,
  DETAILED: 64,
};
/** Mode flag bits (u8). TOTAL: a B+ item that is the total of its listed e+ and EC parts. */
export const MODE_FLAG = {
  UNKNOWN: 1,
  APPROX: 2,
  UPPER_LIMIT: 4,
  LOWER_LIMIT: 8,
  ESTIMATED: 16,
  NO_Q: 32,
  TOTAL: 64,
};
/** JSON flag letters → nuclide flag bits. */
export const LETTER = { S: 1, U: 2, m: 4, e: 8, l: 16, n: 32 };

/** Mode flags of a JSON mode row in an entry with `parts` (e+ or EC listed next to B+). */
export function modeFlags(/** @type {any[]} */ m, /** @type {boolean} */ parts) {
  const [kind, branch, , zd, , q] = m;
  const op = branch[0];
  let f = 0;
  if (branch === '?') f |= MODE_FLAG.UNKNOWN;
  if (op === '~') f |= MODE_FLAG.APPROX;
  if (op === '<') f |= MODE_FLAG.UPPER_LIMIT;
  if (op === '>') f |= MODE_FLAG.LOWER_LIMIT;
  if (branch.endsWith('#')) f |= MODE_FLAG.ESTIMATED;
  if (q === null || zd === null) f |= MODE_FLAG.NO_Q;
  if (kind === 'B+' && parts) f |= MODE_FLAG.TOTAL;
  return f;
}

/** Branch fraction of a JSON branch text (`93.1`, `~100`, `<1.5`, `8.3#`; `?` → 0). */
export function branchFraction(/** @type {string} */ text) {
  if (text === '?') return 0;
  const [mant, exp = '0'] = text.replace(/^[~<>]|#$/g, '').split(/[eE]/);
  return Number(`${mant}e${Number(exp) - 2}`);
}

/** A mass in u (at most 12 decimals) as an integer count of 1e-12 u. @param {number} u */
export function picoU(u) {
  const s = String(u);
  const [w, f = ''] = s.split('.');
  if (!/^\d+$/.test(w) || !/^\d{0,12}$/.test(f)) throw new Error(`mass ${s} not to 1e-12 u`);
  const p = BigInt(w + f.padEnd(12, '0'));
  if (Number(p) / 1e12 !== u) throw new Error(`mass ${s}: pico-u does not round-trip`);
  return p;
}
