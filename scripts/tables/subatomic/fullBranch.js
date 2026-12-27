/**
 * NUBASE2020 decay-mode items as the Full_Tier keeps them (task 11.1, Req
 * 26.1, 26.2): `B-=93.1 8`, `IT~100`, `p ?`, `B-n= ?`, `B-2n<1.5`,
 * `B+=8.3#`, `B-A=5.5e-5 2`, `B-n=72.2 9.3`, `IT=100[gs=0,m=100]`.
 * The intensity stays the source's decimal text in %; the uncertainty is
 * given in units of the value's last digit unless it has a decimal point.
 * @module scripts/tables/subatomic/fullBranch
 */

const ITEM =
  /^([^=~<>?\s]+)\s*(?:([=~<>])\s*)?(?:(\?)|([\d.]+)(?:[eE]([-+]?\d+))?(#?)(?:\s+(\+[\d.]+-[\d.]+|[\d.]+)#?)?)?\s*(?:\[[^\]]*\])?$/;

/**
 * @typedef {{ key: string, op: '='|'~'|'<'|'>'|'?', text: string|null, unc: string|null,
 *   estimated: boolean }} Item
 */

/**
 * Uncertainty text of `u` for a value with mantissa `mant` and exponent
 * `exp`; an asymmetric `+18-8` becomes `+0.18-0.08`.
 */
function uncText(/** @type {string} */ u, /** @type {string} */ mant, /** @type {number} */ exp) {
  const pm = u.match(/^\+([\d.]+)-([\d.]+)$/);
  if (pm) return `+${uncText(pm[1], mant, exp)}-${uncText(pm[2], mant, exp)}`;
  if (u.includes('.')) return exp ? String(Number(`${u}e${exp}`)) : u;
  const dec = mant.includes('.') ? mant.split('.')[1].length : 0;
  return String(Number(`${u}e${exp - dec}`));
}

/**
 * One BR item, or null when it is not a decay mode (`IS`, the abundance).
 * @param {string} raw
 * @returns {Item|null}
 */
export function parseItem(raw) {
  const s = raw.trim();
  const m = s.match(ITEM);
  if (!m) throw new Error(`decay-mode item "${s}" not understood`);
  const [, key, op, q, mant, exp, hash, u] = m;
  if (key === 'IS') return null;
  if (q || mant === undefined) return { key, op: '?', text: null, unc: null, estimated: false };
  const e = exp === undefined ? 0 : Number(exp);
  return {
    key,
    op: /** @type {Item['op']} */ (op ?? '='),
    text: exp === undefined ? mant : `${mant}e${exp}`,
    unc: u === undefined ? null : uncText(u, mant, e),
    estimated: hash === '#',
  };
}

/** A % text (`93.1`, `5.5e-5`) as a fraction, by decimal shift. @param {string} text */
export function fraction(text) {
  const [mant, exp = '0'] = text.split(/[eE]/);
  return Number(`${mant}e${Number(exp) - 2}`);
}

/**
 * Every decay-mode item of a NUBASE BR field: the `;`-separated list, and a
 * `?` followed by another key also ends an item (⁹⁰Pd reads `B+p ? 2p ?`).
 * @param {string} br
 */
export const parseItems = (br) =>
  br
    .split(/;|(?<=\?)\s+(?=\S)/)
    .filter((x) => x.trim())
    .map(parseItem)
    .filter((x) => x !== null);
