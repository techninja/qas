/**
 * Fixed-width parsers for the AMDC files (AME2020 mass.mas20 and rct1.mas20,
 * NUBASE2020 nubase_4.mas20), by the Fortran formats in their headers.
 * Numbers are kept as the source's decimal strings where exactness matters.
 * @module scripts/tables/subatomic/parseAmdc
 */
/** Seconds per year (1 y = 365.24219878 d, IAEA; matches LiveChart `half_life_sec`). */
export const YEAR_S = 365.24219878 * 86400;
/** Decimal exponent of the SI-prefixed second units. */
const SI = { ys: -24, zs: -21, as: -18, fs: -15, ps: -12, ns: -9, us: -6, ms: -3, s: 0 };
const SCALE = { m: [60, 0], h: [3600, 0], d: [86400, 0], y: [YEAR_S, 0], ky: [YEAR_S, 3] };
Object.assign(SCALE, { My: [YEAR_S, 6], Gy: [YEAR_S, 9], Ty: [YEAR_S, 12], Py: [YEAR_S, 15] });
Object.assign(SCALE, { Ey: [YEAR_S, 18], Zy: [YEAR_S, 21], Yy: [YEAR_S, 24] });
/**
 * A NUBASE half-life (or its uncertainty) in seconds: decimal shift for the
 * SI units, then one multiplication by the unit's seconds for m … Py.
 * @param {string} text - decimal string
 * @param {string} unit
 */
export function toSeconds(text, unit) {
  if (unit in SI) return Number(`${text}e${SI[unit]}`);
  const [f, e] = SCALE[unit];
  return Number(`${text}e${e}`) * f;
}
/** A decimal percentage string as a fraction, by decimal shift. @param {string} text */
export const pct = (text) => Number(`${text}e-2`);
/** A numeric field: `{ text, value, estimated }`, or null for blank or `*`. @param {string} s */
export function num(s) {
  const t = s.trim();
  if (!t || t === '*') return null;
  return {
    text: t.replace('#', '.'),
    value: Number(t.replace('#', '.')),
    estimated: t.includes('#'),
  };
}
/**
 * AME2020 mass.mas20 (`a1,i3,i5,i5,i5,1x,a3,a4,1x,f14.6,f12.6,f13.5,1x,f10.5,1x,a2,f13.5,f11.5,1x,i3,1x,f13.6,f12.6`).
 * Trailing blanks are trimmed, so a row whose last field is an estimate
 * (`2147#`, no decimals) ends at column 129: the row is read by its fields,
 * not by its length (task 11.1; the 1008 estimated rows were skipped before).
 * @param {string} text
 * @returns {Map<string, { massU: string, massUncUu: string, qBeta: ReturnType<typeof num>, qBetaUnc: ReturnType<typeof num>, estimated: boolean }>} key `${z}-${a}`
 */
export function parseAmeMass(text) {
  const out = new Map();
  for (const l of text.split('\n')) {
    if (l.length < 124 || !/^[ 0-9]$/.test(l[0]) || !l.slice(123).trim()) continue;
    const z = Number(l.slice(9, 14)),
      a = Number(l.slice(14, 19));
    const whole = l.slice(106, 109).trim(),
      frac = l.slice(110, 123).trim();
    if (!/^\d+$/.test(l.slice(14, 19).trim()) || !/^\d+$/.test(whole) || !frac) continue;
    const [ip, fp = ''] = frac.replace('#', '.').split('.');
    out.set(`${z}-${a}`, {
      massU: `${whole}.${ip.padStart(6, '0')}${fp}`,
      massUncUu: l.slice(123, 135).trim().replace('#', '.'),
      qBeta: num(l.slice(81, 94)),
      qBetaUnc: num(l.slice(94, 105)),
      estimated: frac.includes('#'),
    });
  }
  return out;
}
/**
 * AME2020 rct1.mas20 (`a1,i3,1x,a3,i3,1x,6(f12.4,f10.4)`): Q(α) is the third pair.
 * @param {string} text
 * @returns {Map<string, { qAlpha: ReturnType<typeof num>, qAlphaUnc: ReturnType<typeof num> }>}
 */
export function parseAmeRct1(text) {
  const out = new Map();
  for (const l of text.split('\n')) {
    if (l.length < 78 || !/^[ 0-9]$/.test(l[0]) || !/^\s*\d+$/.test(l.slice(1, 4))) continue;
    if (!/^\s*\d+$/.test(l.slice(8, 11))) continue;
    const a = Number(l.slice(1, 4)),
      z = Number(l.slice(8, 11));
    out.set(`${z}-${a}`, { qAlpha: num(l.slice(56, 68)), qAlphaUnc: num(l.slice(68, 78)) });
  }
  return out;
}
/**
 * One NUBASE BR item: `B-=89.28 13`, `IT~100`, `IS=99.9855 78`, `2B+ ?`.
 * The uncertainty is in units of the value's last digit.
 * @param {string} item
 */
export function parseBranch(item) {
  const m = item.trim().match(/^([^=~<> ]+)\s*([=~<>]|\?)\s*([\d.]+)?(?:\s+(\d+))?/);
  if (!m) return null;
  const [, key, op, v, u] = m;
  const dec = v?.includes('.') ? v.split('.')[1].length : 0;
  // `text`/`uncText`: the value and its uncertainty as decimal strings (in %),
  // e.g. `99.9855 78` → '99.9855', '0.0078'.
  const p = u?.padStart(dec + 1, '0');
  const uncText = p === undefined ? null : dec ? `${p.slice(0, -dec)}.${p.slice(-dec)}` : p;
  return { key, op, text: v ?? null, uncText, value: v === undefined ? null : Number(v) };
}
/**
 * NUBASE2020 nubase_4.mas20 rows (column ranges from the file header).
 * @param {string} text
 * @returns {Map<string, any>} key `${z}-${a}-${isomer}` (isomer = the `i` digit)
 */
export function parseNubase(text) {
  const out = new Map();
  for (const l of text.split('\n')) {
    if (l.startsWith('#') || l.length < 100) continue;
    const a = Number(l.slice(0, 3)),
      z = Number(l.slice(4, 7)),
      iso = Number(l.slice(7, 8));
    const t = l.slice(69, 78).trim(),
      unit = l.slice(78, 80).trim(),
      dt = l.slice(81, 88).trim();
    const stable = t === 'stbl';
    const timed =
      !stable && /^[\d.]+$/.test(t) && /^[\d.]+$/.test(dt) && (unit in SI || unit in SCALE);
    const half = timed
      ? { value: t, unit, unc: dt, s: toSeconds(t, unit), unc_s: toSeconds(dt, unit) }
      : null;
    const items = l.slice(119).split(';').map(parseBranch).filter(Boolean);
    const is = items.find((b) => b.key === 'IS');
    const abundance = is
      ? { value: pct(is.text), unc: is.uncText === null ? null : pct(is.uncText) }
      : null;
    out.set(`${z}-${a}-${iso}`, {
      a,
      z,
      isomer: iso,
      name: l.slice(11, 16).trim(),
      state: l.slice(16, 17).trim(),
      exc: num(l.slice(42, 54)),
      excUnc: num(l.slice(54, 65)),
      raw: { t, unit, dt, br: l.slice(119).trim() },
      stable,
      half,
      abundance,
      branches: items.filter((b) => b.key !== 'IS'),
    });
  }
  return out;
}
