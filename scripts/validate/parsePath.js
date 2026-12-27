/** Path_Profile parser split from parse.js. */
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
