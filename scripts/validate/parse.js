/**
 * Parsers for `qas_sim` CLI_Harness output used by the Validation_Suite.
 * stdout carries the per-frame TSV table; stderr carries the summary lines
 * and the optional per-line dumps (`A\t…` from `--atoms`, `TR\t…` from
 * `--trans`).
 * `EV` / `TR` line parsers are in `parseDumps.js` (re-exported here).
 * @module scripts/validate/parse
 */
export { parseEvents, parseTransitions } from './parseDumps.js';

/**
 * Parse the per-frame table on stdout. `#` lines are skipped; the first
 * remaining line is the header. Tab-separated, falling back to commas.
 * @param {string} stdout
 * @returns {Record<string, string>[]} One object per frame row, keyed by header.
 */
export function parseTSV(stdout) {
  const lines = stdout
    .trim()
    .split('\n')
    .filter((l) => l && !l.startsWith('#'));
  if (lines.length < 2) return [];
  const sep = lines[0].includes('\t') ? '\t' : ',';
  const headers = lines[0].split(sep).map((h) => h.trim());
  return lines.slice(1).map((l) => {
    const vals = l.split(sep);
    return Object.fromEntries(headers.map((h, i) => [h, vals[i]?.trim() ?? '']));
  });
}

/**
 * @typedef {object} AtomLine
 * @property {number} frame
 * @property {number} i - Slot index.
 * @property {string} sym - Element symbol.
 * @property {number} x
 * @property {number} y
 * @property {number} z
 * @property {number} vx
 * @property {number} vy
 */

/**
 * Parse `--atoms` lines `A\tframe\ti\tsym\tx\ty\tz\tvx\tvy` from stderr.
 * @param {string} stderr
 * @param {number} [frame] - Keep only this frame.
 * @returns {AtomLine[]}
 */
export function parseAtoms(stderr, frame) {
  const out = [];
  for (const l of stderr.split('\n')) {
    if (!l.startsWith('A\t')) continue;
    const p = l.split('\t');
    const f = +p[1];
    if (frame !== undefined && f !== frame) continue;
    out.push({
      frame: f,
      i: +p[2],
      sym: p[3],
      x: +p[4],
      y: +p[5],
      z: +p[6],
      vx: +p[7],
      vy: +p[8],
    });
  }
  return out;
}

/**
 * Parse the `  bonds  OH:4 OO:2 …` summary line from stderr.
 * @param {string} stderr
 * @returns {Record<string, number>} Bond count per pair key; `{}` if absent.
 */
export function parseBondSummary(stderr) {
  const m = stderr.match(/^ {2}bonds {2}(.+)/m);
  if (!m) return {};
  return Object.fromEntries(
    m[1]
      .trim()
      .split(/\s+/)
      .map((s) => {
        const [k, v] = s.split(':');
        return [k, +v];
      }),
  );
}

/**
 * Parse the `--molecules` line `  molecules  H2O:4 O2:1` from stderr: final-state
 * formula counts, the same map as Matrix_Row `products`. `-` means no atoms.
 * @param {string} stderr
 * @returns {Record<string, number> | null} Count per formula; `null` if the line is absent.
 */
export function parseMolecules(stderr) {
  const m = stderr.match(/^ {2}molecules {2}(.+)$/m);
  if (!m) return null;
  const out = {};
  for (const s of m[1].trim().split(/\s+/)) {
    const k = s.lastIndexOf(':');
    if (k <= 0) continue;
    const n = Number(s.slice(k + 1));
    if (Number.isInteger(n)) out[s.slice(0, k)] = n;
  }
  return out;
}
/**
 * Parse the `--reaction` summary `bond types = OH:n OO:n HH:n` from stderr.
 * @param {string} stderr
 * @returns {{oh: number, oo: number, hh: number} | null}
 */
export function parseBondTypes(stderr) {
  const m = stderr.match(/bond types\s*=\s*OH:(\d+)\s+OO:(\d+)\s+HH:(\d+)/);
  return m ? { oh: +m[1], oo: +m[2], hh: +m[3] } : null;
}
export { parseCentreMap, parsePathProfile } from './parsePath.js';
export { parseRelax } from './parseRelax.js';
