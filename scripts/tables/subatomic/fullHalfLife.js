/**
 * NUBASE2020 half-life fields (T, unit, dT) of one row, as the Full_Tier
 * keeps them (task 11.1, Req 26.1, 26.2): the source's text, unit and
 * uncertainty text, the value in seconds, and whether it is stable,
 * estimated (`#`, from systematics), a limit (`<`, `>`, `~`) or absent.
 * @module scripts/tables/subatomic/fullHalfLife
 */
import { toSeconds } from './parseAmdc.js';

/** Units `toSeconds` reads. */
const UNITS = new Set(['ys', 'zs', 'as', 'fs', 'ps', 'ns', 'us', 'ms', 's', 'm', 'h', 'd', 'y']);
for (const u of ['ky', 'My', 'Gy', 'Ty', 'Py', 'Ey', 'Zy', 'Yy']) UNITS.add(u);

/** Seconds, to 10 significant digits (the source has at most 6). @param {string} v @param {string} u */
const seconds = (v, u) => Number(toSeconds(v, u).toPrecision(10));

/**
 * @typedef {{ text: string|null, unit: string|null, unc: string|null, s: number|null,
 *   stable: boolean, estimated: boolean, limit: boolean, none: boolean, measured: boolean }} HalfLife
 */

/**
 * @param {{ t: string, unit: string, dt: string }} raw - trimmed NUBASE columns 70–78, 79–80, 82–88
 * @returns {HalfLife}
 */
export function halfLife({ t, unit, dt }) {
  const base = { text: null, unit: null, unc: dt || null, s: null };
  const flags = { stable: false, estimated: false, limit: false, none: false, measured: false };
  if (t === 'stbl') return { ...base, ...flags, text: t, stable: true };
  if (t === 'p-unst') return { ...base, ...flags, text: t, none: true };
  if (!t) {
    // No value: dT alone may give a limit, e.g. `<26 ns` (¹⁸B) or `>100ns`.
    const m = dt.match(/^([<>~])\s*([\d.]+)\s*([A-Za-z]+)$/);
    if (!m) return { ...base, ...flags, unc: null, none: true };
    if (!UNITS.has(m[3])) throw new Error(`half-life unit ${m[3]} in dT "${dt}"`);
    const s = seconds(m[2], m[3]);
    return { text: `${m[1]}${m[2]}`, unit: m[3], unc: null, s, ...flags, limit: true };
  }
  const m = t.match(/^([<>~]?)([\d.]+)(#?)$/);
  if (!m) throw new Error(`half-life "${t}" not understood`);
  if (!UNITS.has(unit)) throw new Error(`half-life unit "${unit}" for "${t}"`);
  const [, op, v, hash] = m;
  return {
    text: t,
    unit,
    unc: dt || null,
    s: seconds(v, unit),
    ...flags,
    estimated: hash === '#',
    limit: op !== '',
    measured: hash === '' && op === '',
  };
}
