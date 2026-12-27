/**
 * Full_Tier JSON → the kernel copy `wasm-kernel/src/tables/nuclides_full.bin`
 * (task 11.1, design Component 14, Req 26.4), a projection of the JSON in
 * the column layout of `fullLayout.js`. `emitFullInc.js` writes its header.
 * @module scripts/tables/subatomic/emitFullBin
 */
import { KINDS } from './fullKinds.js';
import {
  FLAG,
  LETTER,
  MAX_Z,
  N_RANGE_AT,
  Z_FIRST_AT,
  branchFraction,
  columns,
  modeFlags,
  picoU,
} from './fullLayout.js';

/** Code of a JSON mode kind (a cluster key such as `14C` is the `cluster` kind). */
export const kindCode = (/** @type {string} */ key) =>
  (KINDS.get(key) ?? /** @type {any} */ (KINDS.get('cluster'))).code;

/** Nuclide flag bits of a JSON row. @param {any[]} row */
export function rowFlags(row) {
  let f = row[10] === null ? 0 : FLAG.DETAILED;
  for (const ch of row[4]) f |= LETTER[ch];
  return f;
}

/** f32 half-life: +inf stable, NaN when none, else the seconds. @param {any[]} row */
export function rowHalfLife(row) {
  const f = rowFlags(row);
  if (f & FLAG.STABLE) return Infinity;
  return f & FLAG.HL_NONE ? NaN : row[7][3];
}

/**
 * @param {any} doc - parsed `reference/nuclides.full.v1.json`
 * @returns {Buffer}
 */
export function emitFullBin(doc) {
  const rows = doc.nuclides;
  const nModes = rows.reduce((s, r) => s + r[9].length, 0);
  const { cols: c, bytes } = columns(rows.length, nModes);
  const buf = Buffer.alloc(bytes);
  const at = (/** @type {string} */ name, /** @type {number} */ k) => c[name][0] + k * c[name][1];
  const first = new Array(MAX_Z + 2).fill(-1);
  const range = Array.from({ length: MAX_Z + 1 }, () => [255, 0]);
  let mode = 0;
  rows.forEach((r, k) => {
    const [z, n, iso] = r;
    if (first[z] < 0) first[z] = k;
    if (iso === 0) range[z] = [Math.min(range[z][0], n), Math.max(range[z][1], n)];
    buf.writeBigInt64LE(picoU(r[5]), at('MASS_PU', k));
    buf.writeFloatLE(rowHalfLife(r), at('HALF_LIFE', k));
    buf.writeFloatLE(r[8] ? r[8][0] : 0, at('ABUNDANCE', k));
    buf.writeUInt16LE(rowFlags(r), at('FLAGS', k));
    buf.writeUInt16LE(mode, at('FIRST_MODE', k));
    buf.writeUInt8(z, at('Z', k));
    buf.writeUInt8(n, at('N', k));
    buf.writeUInt8(iso, at('ISOMER', k));
    buf.writeUInt8(r[9].length, at('N_MODES', k));
    const parts = r[9].some((/** @type {any[]} */ m) => m[0] === 'e+' || m[0] === 'EC');
    for (const m of r[9]) {
      const cluster = KINDS.has(m[0]) ? null : m[0].match(/^(\d+)/);
      buf.writeFloatLE(branchFraction(m[1]), at('BRANCH', mode));
      buf.writeUInt8(kindCode(m[0]), at('KIND', mode));
      buf.writeUInt8(modeFlags(m, parts), at('MODE_FLAGS', mode));
      buf.writeUInt8(cluster ? z - m[3] : 0, at('CLUSTER_Z', mode));
      buf.writeUInt8(cluster ? Number(cluster[1]) : 0, at('CLUSTER_A', mode));
      mode++;
    }
  });
  first[MAX_Z + 1] = rows.length;
  first.forEach((k, z) => {
    if (k < 0) throw new Error(`Full_Tier: no nuclide with Z = ${z}`);
    buf.writeUInt16LE(k, Z_FIRST_AT + 2 * z);
  });
  range.forEach(([lo, hi], z) => {
    buf.writeUInt8(lo, N_RANGE_AT + 2 * z);
    buf.writeUInt8(hi, N_RANGE_AT + 2 * z + 1);
  });
  return buf;
}
