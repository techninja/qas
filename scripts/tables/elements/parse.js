/**
 * Readers of the Element_Display_Record sources (subatomic-expansion task
 * 11.7): Jmol's `PAL.argbsCpk` table and the committed CSVs. Pure.
 * @module scripts/tables/elements/parse
 */

/**
 * The Jmol CPK colours of `PAL.java`: `int[] argbsCpk = { 0xFFFF1493, // Xx 0
 * … };`, one ARGB literal per line with its symbol and Z in a comment. Entry
 * 0 (the dummy atom Xx) is skipped. Throws unless the entries run 0, 1, 2, …
 * in order and every alpha byte is FF.
 * @param {string} text
 * @returns {{ z: number, symbol: string, color: string }[]}  colour as `#rrggbb`
 */
export function parsePal(text) {
  const start = text.indexOf('int[] argbsCpk = {');
  if (start < 0) throw new Error('PAL.java: no `int[] argbsCpk = {` table');
  const block = text.slice(start, text.indexOf('};', start));
  const out = [];
  const re = /0x([0-9A-Fa-f]{2})([0-9A-Fa-f]{6}),?\s*\/\/\s*([A-Z][a-z]?)\s+(\d+)/g;
  let k = 0;
  for (const [, alpha, rgb, symbol, z] of block.matchAll(re)) {
    if (Number(z) !== k) throw new Error(`PAL.java: argbsCpk entry ${k} is labelled ${z}`);
    if (alpha.toUpperCase() !== 'FF') throw new Error(`PAL.java: ${symbol} ${z} alpha ${alpha}`);
    if (k > 0) out.push({ z: k, symbol, color: `#${rgb.toLowerCase()}` });
    k++;
  }
  if (!out.length) throw new Error('PAL.java: argbsCpk has no entries');
  return out;
}

/**
 * A comma-separated file with `#` comment lines: the comments (without the
 * `# `), the header fields and the data rows. Blank lines are skipped.
 * @param {string} text
 * @returns {{ comments: string[], header: string[], rows: string[][] }}
 */
export function readCsv(text) {
  const lines = text.split('\n').map((l) => l.replace(/\r$/, ''));
  const comments = lines.filter((l) => l.startsWith('#')).map((l) => l.replace(/^# ?/, ''));
  const [header = [], ...rows] = lines
    .filter((l) => l.trim() && !l.startsWith('#'))
    .map((l) => l.split(',').map((c) => c.trim()));
  return { comments, header, rows };
}
