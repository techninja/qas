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
    out.push({ frame: f, i: +p[2], sym: p[3], x: +p[4], y: +p[5], z: +p[6], vx: +p[7], vy: +p[8] });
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
/**
 * @typedef {object} PathProfile
 * @property {number | null} barrier - `barrier_nr_kj` when present (the
 *   non-relativistic barrier, Req 39.11), else `barrier_kj`.
 * @property {number | null} barrier_kj
 * @property {number | null} barrier_nr_kj
 * @property {number | null} reaction_kj
 * @property {number | null} reaction_nr_kj - Reaction energy without the
 *   spin–orbit term (printed only under a spin–orbit preset, Req 39.9).
 * @property {Record<string, number> | null} s_at_ts - Switching factor S per
 *   Spin_Orbit_Centre at the barrier maximum (`s_at_ts=Cl0.atom:0,…`), null
 *   when not printed.
 * @property {number | null} e_reactant_kj
 * @property {number | null} e_product_kj
 * @property {number | null} unconverged
 * @property {string | null} reaction
 * @property {Record<string, number>[]} rows - Numeric table rows keyed by header.
 */
/**
 * Parse a `name:value,name:value` list (centre names may contain `.`; the
 * value follows the last `:`). Non-numeric values are dropped.
 * @param {string | undefined} text
 * @returns {Record<string, number> | null}
 */
export function parseCentreMap(text) {
  if (text === undefined) return null;
  /** @type {Record<string, number>} */
  const out = {};
  for (const part of text.split(',')) {
    const i = part.lastIndexOf(':');
    if (i <= 0) continue;
    const v = Number(part.slice(i + 1));
    if (Number.isFinite(v)) out[part.slice(0, i)] = v;
  }
  return out;
}
/**
 * Parse `qas_sim --path-profile` stdout: `# key=value` comment lines and the
 * tab-separated ξ table (`xi_pm e_kj …`).
 * @param {string} stdout
 * @returns {PathProfile}
 */
export function parsePathProfile(stdout) {
  /** @type {Record<string, string>} */
  const kv = {};
  const table = [];
  for (const line of String(stdout ?? '').split(/\r?\n/)) {
    if (!line) continue;
    if (line.startsWith('#')) {
      for (const m of line.matchAll(/(\w+)=(\S+)/g)) kv[m[1]] = m[2];
    } else table.push(line);
  }
  const num = (/** @type {string} */ k) =>
    kv[k] !== undefined && Number.isFinite(Number(kv[k])) ? Number(kv[k]) : null;
  const headers = table.length ? table[0].split('\t').map((h) => h.trim()) : [];
  const rows = table
    .slice(1)
    .map((l) => Object.fromEntries(l.split('\t').map((v, i) => [headers[i], Number(v)])));
  const barrier_kj = num('barrier_kj');
  const barrier_nr_kj = num('barrier_nr_kj');
  return {
    barrier: barrier_nr_kj ?? barrier_kj,
    barrier_kj,
    barrier_nr_kj,
    reaction_kj: num('reaction_kj'),
    reaction_nr_kj: num('reaction_nr_kj'),
    s_at_ts: parseCentreMap(kv.s_at_ts),
    e_reactant_kj: num('e_reactant_kj'),
    e_product_kj: num('e_product_kj'),
    unconverged: num('unconverged'),
    reaction: kv.reaction ?? null,
    rows,
  };
}

/**
 * @typedef {object} Relax
 * @property {Record<string, string>} header - `key=value` pairs of the `#` lines
 *   (`scene`, `config`, `charge_model`, `steps`, `converged`, `fmax_kj_pm`, `e_tot_kj`, …).
 * @property {string | null} chargeDetail - The `# charge_detail` text, if any.
 * @property {boolean} converged
 * @property {number} eKj - E_tot (kernel PE at 0 K), kJ/mol.
 * @property {{ i: number, el: string, x: number, y: number, z: number, q: number }[]} atoms
 * @property {{ formula: string, atoms: number[], q: number, dipoleD: number }[]} molecules
 */
/**
 * Parse `qas_sim <scene> --relax` stdout (`wasm-kernel/src/bin/qas_sim/relax.rs`).
 * @param {string} stdout
 * @returns {Relax}
 */
export function parseRelax(stdout) {
  /** @type {Record<string, string>} */
  const header = {};
  let chargeDetail = null;
  const atoms = [];
  const molecules = [];
  for (const l of String(stdout ?? '').split(/\r?\n/)) {
    if (l.startsWith('# charge_detail ')) chargeDetail = l.slice('# charge_detail '.length);
    else if (l.startsWith('#')) for (const [, k, v] of l.matchAll(/(\w+)=(\S+)/g)) header[k] = v;
    else if (l.startsWith('atom\t') && !l.startsWith('atom\ti\t')) {
      const p = l.split('\t');
      atoms.push({ i: +p[1], el: p[2], x: +p[3], y: +p[4], z: +p[5], q: +p[6] });
    } else if (l.startsWith('molecule\t') && !l.startsWith('molecule\tformula\t')) {
      const p = l.split('\t');
      molecules.push({ formula: p[1], atoms: p[2].split(',').map(Number), q: +p[3], dipoleD: +p[4] });
    }
  }
  return { header, chargeDetail, converged: header.converged === '1', eKj: Number(header.e_tot_kj), atoms, molecules };
}
