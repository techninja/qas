/**
 * Parsers for the `--events` (`EV\t…`) and `--trans` (`TR\t…`) stderr dumps
 * of `qas_sim` (split from parse.js).
 * @module scripts/validate/parseDumps
 */

/**
 * @typedef {object} EventLine
 * @property {number} frame
 * @property {number} i - First slot of the pair.
 * @property {number} j - Second slot.
 * @property {'FORMED' | 'BROKEN'} kind
 */

/**
 * Parse `--events` lines `EV\tframe\ti\tj\tFORMED|BROKEN` from stderr.
 * Malformed lines are skipped.
 * @param {string} stderr
 * @returns {EventLine[]}
 */
export function parseEvents(stderr) {
  const out = [];
  for (const l of String(stderr ?? '').split('\n')) {
    if (!l.startsWith('EV\t')) continue;
    const p = l.trim().split('\t');
    if (p.length !== 5 || (p[4] !== 'FORMED' && p[4] !== 'BROKEN')) continue;
    const [f, i, j] = p.slice(1, 4).map(Number);
    if (![f, i, j].every(Number.isInteger)) continue;
    out.push({ frame: f, i, j, kind: /** @type {'FORMED' | 'BROKEN'} */ (p[4]) });
  }
  return out;
}

/**
 * @typedef {object} TransitionLine
 * @property {number} frame
 * @property {number} i - Lower slot index of the Transition_Pair.
 * @property {number} j - Higher slot index.
 * @property {number} bo - Bond order of the pair at that frame.
 */

/**
 * Parse `--trans` lines `TR\tframe\ti\tj\tbo` from stderr (Req 9.5).
 * Malformed lines (wrong field count or non-numeric fields) are skipped.
 * @param {string} stderr
 * @param {number} [frame] - Keep only this frame.
 * @returns {TransitionLine[]}
 */
export function parseTransitions(stderr, frame) {
  const out = [];
  for (const l of stderr.split('\n')) {
    if (!l.startsWith('TR\t')) continue;
    const p = l.trim().split('\t');
    if (p.length !== 5) continue;
    const [f, i, j, bo] = p.slice(1).map(Number);
    if (![f, i, j, bo].every(Number.isFinite)) continue;
    if (frame !== undefined && f !== frame) continue;
    out.push({ frame: f, i, j, bo });
  }
  return out;
}
