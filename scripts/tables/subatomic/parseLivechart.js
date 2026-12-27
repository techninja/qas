/**
 * IAEA LiveChart `decay_rads` CSV reader (ENSDF decay radiations). Columns are
 * looked up by name; the β⁻ table repeats `unc_me` (mean, then max energy),
 * so a repeated name is addressed by its occurrence.
 * @module scripts/tables/subatomic/parseLivechart
 */
/** Split one CSV line (double quotes may wrap a field). @param {string} line */
function splitCsv(line) {
  const out = [];
  let cur = '',
    q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (ch === ',' && !q) (out.push(cur), (cur = ''));
    else cur += ch;
  }
  out.push(cur);
  return out;
}
/**
 * Rows of a LiveChart CSV as accessors. An empty or `0` body (no data) gives [].
 * @param {string} text
 * @returns {{ get: (name: string, nth?: number) => string, num: (name: string, nth?: number) => number|null }[]}
 */
export function parseCsv(text) {
  const lines = text
    .split('\n')
    .map((l) => l.replace(/\r$/, ''))
    .filter((l) => l.trim());
  if (lines.length < 2) return [];
  const head = splitCsv(lines[0]);
  const idx = (/** @type {string} */ name, nth = 0) => {
    let k = -1;
    for (let i = 0; i <= nth; i++) k = head.indexOf(name, k + 1);
    if (k < 0) throw new Error(`LiveChart column ${name}#${nth} missing`);
    return k;
  };
  return lines.slice(1).map((l) => {
    const f = splitCsv(l);
    const get = (/** @type {string} */ n, nth = 0) => (f[idx(n, nth)] ?? '').trim();
    const num = (/** @type {string} */ n, nth = 0) =>
      get(n, nth) === '' ? null : Number(get(n, nth));
    return { get, num };
  });
}
/** Parent level of a row matches `pKev` (ground state 0 or an isomer). */
const parentIs = (/** @type {any} */ r, /** @type {number} */ pKev) =>
  Math.abs((r.num('p_energy') ?? 0) - pKev) < 0.5;
/**
 * The decay radiations of one parent level, by mode.
 * @param {{ bm: string, bp: string, a: string, g: string }} csv - raw CSV per type
 * @param {number} pKev - parent level energy (keV)
 */
export function decayRads(csv, pKev) {
  const rows = (/** @type {string} */ t) => parseCsv(csv[t]).filter((r) => parentIs(r, pKev));
  const lvl = (/** @type {any} */ r) => r.num('daughter_level_energy') ?? 0;
  const betaMinus = rows('bm').map((r) => ({
    e: lvl(r),
    i: r.num('intensity_beta'),
    unc: r.num('unc_ib'),
    mean: r.num('mean_energy'),
    type: r.get('transition_type'),
  }));
  const bp = rows('bp');
  const betaPlus = bp
    .filter((r) => (r.num('intensity_beta') ?? 0) > 0)
    .map((r) => ({
      e: lvl(r),
      i: r.num('intensity_beta'),
      unc: r.num('unc_ib'),
      mean: r.num('mean_energy'),
      type: r.get('transition_type'),
    }));
  const ec = bp
    .filter((r) => (r.num('intensity_ec') ?? 0) > 0)
    .map((r) => ({ e: lvl(r), i: r.num('intensity_ec'), unc: r.num('unc_ie') }));
  const alpha = rows('a').map((r) => ({
    e: lvl(r),
    i: r.num('intensity'),
    unc: r.num('unc_i'),
    energy: r.num('energy'),
    energyUnc: r.num('unc_en'),
  }));
  const gammas = rows('g')
    .filter((r) => r.num('start_level_energy') !== null)
    .map((r) => ({
      energy: r.num('energy'),
      unc: r.num('unc_en'),
      i: r.num('intensity') ?? 0,
      from: r.num('start_level_energy'),
      to: r.num('end_level_energy') ?? 0,
    }));
  return { betaMinus, betaPlus, ec, alpha, gammas };
}
/**
 * Dominant γ cascade from a level: at each level the strongest γ that starts
 * there (ENSDF intensity), until the ground state. Weaker branches and
 * conversion electrons are left out (illustrative; the level energy closes
 * the energy bookkeeping).
 * @param {{ energy: number, i: number, from: number, to: number }[]} gammas
 * @param {number} eKev
 * @returns {number[]}
 */
export function cascade(gammas, eKev) {
  const out = [];
  let e = eKev;
  for (let guard = 0; e > 0.5 && guard < 16; guard++) {
    const g = gammas
      .filter((x) => Math.abs(x.from - e) < 0.5)
      .sort((x, y) => y.i - x.i || x.energy - y.energy)[0];
    if (!g) break;
    out.push(g.energy);
    e = g.to;
  }
  return out;
}
