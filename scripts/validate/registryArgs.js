/**
 * Validation_Suite CLI options and test selection (split from registry.js).
 * @module scripts/validate/registryArgs
 */

/** @typedef {import('./registry.js').TestDef} TestDef */
/** @typedef {import('./registry.js').RunContext} RunContext */
/** @typedef {import('./registry.js').Result} Result */
/** @typedef {import('./registry.js').Kind} Kind */
/** @typedef {import('./registry.js').Seeds} Seeds */
/** @typedef {import('./registry.js').Options} Options */
/** @typedef {import('./registry.js').MatrixRunner} MatrixRunner */

/**
 * Parse a `--seeds` value: comma-separated integers, an inclusive range
 * `a..b`, or an inclusive offset range `+a..+b` relative to each scene's
 * fixed seed (the Matrix_Axis syntax, Req 22.3). Returns null if invalid.
 * @param {string} raw
 * @returns {Seeds | null}
 */
export function parseSeeds(raw) {
  const s = String(raw ?? '').trim();
  const range = s.match(/^(\+)?(\d+)\.\.(\+)?(\d+)$/);
  if (range) {
    const [, p1, a, p2, b] = range;
    if (Boolean(p1) !== Boolean(p2) || +a > +b) return null;
    const values = Array.from({ length: +b - +a + 1 }, (_, i) => +a + i);
    return { raw: s, relative: Boolean(p1), values };
  }
  const parts = s.split(',').map((x) => x.trim());
  if (!s || parts.some((x) => !/^\+?\d+$/.test(x))) return null;
  const rel = parts.map((x) => x.startsWith('+'));
  if (rel.some((r) => r !== rel[0])) return null;
  return { raw: s, relative: rel[0], values: parts.map(Number) };
}

/**
 * Parse Validation_Suite arguments. Bare words are test ids. Options accept
 * `--opt value` or `--opt=value`. Problems go to `errors`.
 * @param {string[]} argv
 * @returns {Options}
 */
export function parseArgs(argv) {
  /** @type {Options} */
  const o = {
    ids: [],
    json: false,
    jsonOut: null,
    gatesOnly: false,
    config: null,
    seeds: null,
    proposed: false,
    errors: [],
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) {
      if (!o.ids.includes(a)) o.ids.push(a);
      continue;
    }
    const eq = a.indexOf('=');
    const flag = eq < 0 ? a : a.slice(0, eq);
    const value = () => {
      if (eq >= 0) return a.slice(eq + 1);
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) return null;
      i++;
      return v;
    };
    if (flag === '--json' && eq < 0) o.json = true;
    else if (flag === '--gates-only' && eq < 0) o.gatesOnly = true;
    // Measurement only (task 5.40): apply the proposed `definition` rows of
    // "Proposed Threshold Updates" as if approved. A default run never does.
    else if (flag === '--proposed' && eq < 0) o.proposed = true;
    else if (flag === '--json-out' || flag === '--config' || flag === '--seeds') {
      const v = value();
      if (!v) o.errors.push(`${flag} needs a value`);
      else if (flag === '--json-out') o.jsonOut = v;
      else if (flag === '--config') o.config = v;
      else if (!(o.seeds = parseSeeds(v)))
        o.errors.push(`invalid --seeds ${v} (use 1,2,3 | a..b | +a..+b)`);
    } else o.errors.push(`unknown option ${a}`);
  }
  return o;
}

/**
 * Tests to run, in registration order. Named ids that are not registered go
 * to `unknown`. `gatesOnly` keeps only Gate_Tests. An `optIn` test runs only
 * when named or when `seeds` is set; `seeds` with no ids selects only the
 * `optIn` tests.
 * @param {TestDef[]} all @param {{ ids?: string[], gatesOnly?: boolean, seeds?: Seeds | null }} opts
 * @returns {{ tests: TestDef[], unknown: string[] }}
 */
export function selectTests(all, { ids = [], gatesOnly = false, seeds = null } = {}) {
  const known = new Set(all.map((t) => t.id));
  const unknown = ids.filter((id) => !known.has(id));
  const wanted = new Set(ids);
  const picked = (/** @type {TestDef} */ t) => {
    if (wanted.has(t.id)) return true;
    if (t.optIn) return Boolean(seeds);
    return !ids.length && !seeds;
  };
  const tests = all.filter((t) => picked(t) && (!gatesOnly || t.kind === 'gate'));
  return { tests, unknown };
}
