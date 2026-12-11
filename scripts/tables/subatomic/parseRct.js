/**
 * AME2020 reaction and separation energies, both files
 * (`a1,i3,1x,a3,i3,1x,6(f12.4,f10.4)`, Full_Tier task 11.1):
 * rct1.mas20 holds S(2n), S(2p), Q(α), Q(2β⁻), Q(εp), Q(β⁻n) and
 * rct2_1.mas20 holds S(n), S(p), Q(4β⁻), Q(d,α), Q(p,α), Q(n,α).
 * A `#` in place of the decimal point marks an estimate; `*` is "not
 * calculable" (null).
 * @module scripts/tables/subatomic/parseRct
 */
import { num } from './parseAmdc.js';

/** Field names of the six value/uncertainty pairs of each file. */
export const RCT1 = ['s2n', 's2p', 'qa', 'q2bm', 'qep', 'qbmn'];
export const RCT2 = ['sn', 'sp', 'q4bm', 'qda', 'qpa', 'qna'];

/**
 * @param {string} text
 * @param {string[]} names - the six field names (`RCT1` or `RCT2`)
 * @returns {Map<string, Record<string, { value: number, unc: number, text: string, estimated: boolean } | null>>}
 *   key `${z}-${a}`
 */
export function parseRct(text, names) {
  const out = new Map();
  for (const l of text.split('\n')) {
    if (l.length < 34 || !/^[ 0-9]$/.test(l[0])) continue;
    if (!/^\s*\d+$/.test(l.slice(1, 4)) || !/^\s*\d+$/.test(l.slice(8, 11))) continue;
    const row = {};
    names.forEach((name, k) => {
      const v = num(l.slice(12 + 22 * k, 24 + 22 * k)),
        u = num(l.slice(24 + 22 * k, 34 + 22 * k));
      row[name] =
        v && u
          ? { value: v.value, unc: u.value, text: v.text, estimated: v.estimated || u.estimated }
          : null;
    });
    out.set(`${Number(l.slice(8, 11))}-${Number(l.slice(1, 4))}`, row);
  }
  return out;
}
