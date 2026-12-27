/**
 * NUBASE2020 values as the Inspector writes them (subatomic-expansion task
 * 11.6, Req 26.12; design Component 14), for the Full_Tier rows of the
 * Nuclide_Page_Data (`nuclideFull.js`): decay names (B- → β⁻, B+ → β⁺+EC,
 * B-n → β⁻n, 14C → ¹⁴C), branches and half-lives with their operators
 * ("≈ 100 %", "< 1.5 %", "8.3 % (est.)", "> 4.6 zs", "24.99 min"), and why
 * an estimate (#) or a limit is illustrative. NUBASE2020's B+ is β⁺ and EC
 * together. Its branches are in % of all decays: a β-delayed item (β⁻n,
 * β⁺p, …) is part of its β branch, and so are the e+ and EC items listed
 * after a B+ total (²²Na: B+ 100, e+ 90.57, EC 9.43). Pure.
 * @module sim/inspectorCompFullText
 */
import { superscript } from '#sim/nuclideFormat.js';
import { FULL_FLAG } from '#sim/nuclideFull.js';

/** @typedef {import('#sim/nuclideFull.js').FullEntry} FullEntry */
/**
 * @typedef {{ text: string, bare: string, value: number, op: string, est: boolean, limit: boolean }} Value
 * `text` as shown ("8.3 % (est.)"), `bare` without the "(est.)"; `est` for
 * an estimate (#); `limit` for a limit (<, >) or, for a half-life, the
 * entry's limit flag (which also covers an approximate `~` half-life).
 */

/** NUBASE2020 units the Inspector writes out; the others (ms, h, d, y, ky, …) stay. */
const UNITS = /** @type {Record<string, string>} */ ({ m: 'min', us: 'µs' });
/** Names of the NUBASE2020 decay keys that are not built from parts. */
const NAMES = /** @type {Record<string, string>} */ ({
  ...{ 'B-': 'β⁻', 'B+': 'β⁺+EC', 'e+': 'β⁺', EC: 'EC', A: 'α', IT: 'IT (γ)', SF: 'SF' },
  ...{ '2B-': '2β⁻', '2B+': '2β⁺' },
});
const OPS = /** @type {Record<string, string>} */ ({ '': '', '~': '≈ ', '<': '< ', '>': '> ' });

/** Display name of a NUBASE2020 decay key: β⁻, β⁺+EC, β⁻n, β⁺pα, ¹⁴C, 2p. @param {string} k */
export function kindName(k) {
  if (NAMES[k]) return NAMES[k];
  const cluster = /^\d+[A-Z][a-z]?(\+\d+[A-Z][a-z]?)*$/.test(k);
  if (cluster) return k.replace(/\d+/g, (d) => superscript(Number(d)));
  return k.replace(/^B-/, 'β⁻').replace(/^B\+/, 'β⁺').replace(/A$/, 'α');
}

/** "5.5e-5" → "5.5 × 10⁻⁵". @param {string} s */
const sci = (s) =>
  s.replace(/e([-+]?)(\d+)$/, (_, m, d) => ` × 10${m === '-' ? '⁻' : ''}${superscript(+d)}`);

/**
 * A NUBASE2020 value with its operator (`~100`, `<1.5`, `8.3#`, `?`) and unit.
 * @param {string} t @param {string} unit @returns {Value}
 */
export function valueOf(t, unit) {
  if (t === '?') return { text: '?', bare: '?', value: -1, op: '?', est: false, limit: false };
  const [, op, num, est] = /** @type {RegExpExecArray} */ (/^([~<>]?)(.*?)(#?)$/.exec(t));
  const bare = `${OPS[op]}${sci(num)}${unit}`;
  const text = est ? `${bare} (est.)` : bare;
  return { text, bare, value: Number(num), op, est: Boolean(est), limit: op === '<' || op === '>' };
}

/** A text with no value ("not measured"). @param {string} text @returns {Value} */
const noValue = (text) => ({ text, bare: text, value: -1, op: '', est: false, limit: false });

/**
 * Half-life ("24.99 min", "> 4.6 zs", "2 ms (est.)") with the entry's
 * estimate and limit flags.
 * @param {FullEntry} e @returns {Value}
 */
export function halfLifeOf(e) {
  if (e.halfLife === null) return noValue('not measured');
  if (e.halfLife === 'p-unst') return noValue('particle-unbound');
  const [v, unit = ''] = e.halfLife.split(' ');
  const hl = valueOf(v, unit ? ` ${UNITS[unit] ?? unit}` : '');
  const est = (e.flags & FULL_FLAG.HL_ESTIMATED) !== 0;
  return { ...hl, est, limit: (e.flags & FULL_FLAG.HL_LIMIT) !== 0 };
}

/**
 * The decay items of an entry in NUBASE2020 order; `part` marks a
 * β-delayed item and the e+ / EC parts listed after a B+ total.
 * @param {string[]} flat  `[kind, branchText, …]`
 */
export function decayItems(flat) {
  const keys = flat.filter((_, k) => k % 2 === 0);
  const total = keys.indexOf('B+');
  return keys.map((key, i) => ({
    key,
    name: kindName(key),
    branch: valueOf(String(flat[2 * i + 1]), ' %'),
    part: /^B[-+]./.test(key) || (total >= 0 && i > total && (key === 'e+' || key === 'EC')),
  }));
}

/**
 * Why the shown estimates and limits are illustrative, or '' when none is:
 * "NUBASE2020 gives β⁻2n < 1.5 % only as a limit, so this value is illustrative."
 * @param {{ label: string, v: Value }[]} vals
 */
export function markedWhy(vals) {
  const say = (/** @type {{ label: string, v: Value }[]} */ xs) =>
    xs.map((x) => `${x.label} ${x.v.bare}`).join(', ');
  const est = vals.filter((x) => x.v.est);
  const lim = vals.filter((x) => x.v.limit);
  const parts = [];
  if (est.length) parts.push(`estimates ${say(est)} from systematics`);
  const approx = lim.some((x) => x.v.op === '~') ? ' or an approximation' : '';
  if (lim.length) parts.push(`gives ${say(lim)} only as a limit${approx}`);
  if (!parts.length) return '';
  const n = vals.filter((x) => x.v.est || x.v.limit).length;
  return `NUBASE2020 ${parts.join(' and ')}, so ${n > 1 ? 'these values are' : 'this value is'} illustrative.`;
}
