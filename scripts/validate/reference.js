/**
 * Reference_Dataset loader and checker (Req 19.1, 19.2, 7.1, 7.2, 7.5).
 *
 * `reference/realism.v1.json` is checked against `reference/realism.schema.json`
 * with a small validator for the JSON Schema keywords that schema uses, then
 * against the Req 19.2 minimum entry list. `entriesFor` returns the entries
 * whose `affects` names a Protected_Item (canonical id or alias).
 * @module scripts/validate/reference
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validateSchema } from './jsonSchema.js';
export { validateSchema };

export const REFERENCE_PATH = fileURLToPath(
  new URL('../../reference/realism.v1.json', import.meta.url),
);
export const SCHEMA_PATH = fileURLToPath(
  new URL('../../reference/realism.schema.json', import.meta.url),
);
/** Non-bond entries required by Req 19.2. */
export const REQUIRED_IDS = Object.freeze([
  'h2o.r_oh',
  'h2o.theta_hoh',
  'water.rdf_oo_peak',
  'water.self_diffusion',
  'ar2.r_e',
  'ar2.well_depth',
  'mb.speed_distribution',
]);
/** Quantities every `BOND_TABLE` pair needs (Req 19.2, 21.2). */
export const PAIR_QUANTITIES = Object.freeze([
  'bond_length',
  'dissociation_energy',
  'vibrational_frequency',
]);

/** Kinds that are always computed from other data and so need a `derivation` (design Data Models). */
export const DERIVED_KINDS = Object.freeze(['k_ratio', 'R_c', 'U_lattice', 'eps_SO']);
/** Quantities that may use the `arrhenius` form instead of a single `value`. */
export const ARRHENIUS_QUANTITIES = Object.freeze(['rate_constant']);
/** Default reference temperature of the modified Arrhenius form (NIST Kinetics convention). */
export const ARRHENIUS_T_REF = 298;

const hasSource = (/** @type {any} */ s) =>
  !!s && typeof s === 'object' && !!s.citation && !!(s.url || s.doi);
const hasUncertainty = (/** @type {any} */ u) => typeof u === 'number' && Number.isFinite(u) && u >= 0;

/**
 * Req 7.5: one message naming the entry id for every entry that lacks a cited
 * source (citation plus URL or DOI) or a non-negative uncertainty.
 * @param {any[]} entries
 * @returns {string[]}
 */
export function sourceErrors(entries) {
  const errs = [];
  for (const [i, e] of (entries ?? []).entries()) {
    const id = e?.id ?? `entries[${i}]`;
    if (!hasSource(e?.source)) errs.push(`${id}: missing source (citation with url or doi)`);
    if (!hasUncertainty(e?.uncertainty)) errs.push(`${id}: missing uncertainty`);
  }
  return errs;
}

/** Rewrite `$.entries[i]` in schema messages to `$.entries[i] (<id>)`. @param {string[]} errs @param {any} doc */
const withEntryIds = (errs, doc) =>
  errs.map((m) =>
    m.replace(/^\$\.entries\[(\d+)\]/, (s, i) =>
      doc?.entries?.[i]?.id ? `${s} (${doc.entries[i].id})` : s,
    ),
  );

/**
 * Per-entry rules the schema subset cannot state: value forms, the Arrhenius
 * range, derived kinds, and theory rate conditions.
 * @param {any} e - A schema-valid entry.
 * @returns {string[]}
 */
function entryErrors(e) {
  const errs = [];
  const a = e.arrhenius;
  if (a) {
    if (e.value !== undefined) errs.push(`${e.id}: give either value or arrhenius, not both`);
    if (!ARRHENIUS_QUANTITIES.includes(e.quantity))
      errs.push(`${e.id}: arrhenius form only for ${ARRHENIUS_QUANTITIES.join(', ')}`);
    if (!(a.T_min <= a.T_max)) errs.push(`${e.id}: arrhenius T_min > T_max`);
  } else if (e.value === null && (e.kind !== 'exact' || !e.formula))
    errs.push(`${e.id}: null value needs kind "exact" and a formula`);
  if (e.kind === 'exact' && e.uncertainty !== 0)
    errs.push(`${e.id}: exact entries have uncertainty 0`);
  if ((DERIVED_KINDS.includes(e.kind) || e.derived === true) && !e.derivation)
    errs.push(`${e.id}: derived entry (kind ${e.kind}) needs a derivation`);
  if (e.kind === 'theory_k_T' && !(e.conditions?.method && e.conditions?.surface))
    errs.push(`${e.id}: theory_k_T needs conditions.method and conditions.surface`);
  return errs;
}

/**
 * Modified Arrhenius rate k(T) = A·(T/T_ref)^n·exp(−Ea_over_R_K/T). Throws a
 * RangeError when T lies outside [T_min, T_max] or is not a positive number.
 * @param {{ A: number, n: number, Ea_over_R_K: number, T_min: number, T_max: number, T_ref_K?: number }} arr
 * @param {number} T - Temperature in K.
 * @param {string} [id] - Entry id for the error message.
 * @returns {number}
 */
export function evaluateArrhenius(arr, T, id = 'arrhenius') {
  if (!(typeof T === 'number' && T > 0))
    throw new RangeError(`${id}: Arrhenius temperature must be a positive number, got ${T}`);
  if (T < arr.T_min || T > arr.T_max)
    throw new RangeError(`${id}: T = ${T} K outside Arrhenius range [${arr.T_min}, ${arr.T_max}] K`);
  const tRef = arr.T_ref_K ?? ARRHENIUS_T_REF;
  return arr.A * (T / tRef) ** arr.n * Math.exp(-arr.Ea_over_R_K / T);
}

/**
 * Reference value of an entry: `value`, or its Arrhenius form evaluated at
 * `T_K`. Throws naming the entry id when an Arrhenius entry gets no
 * temperature or one outside its range.
 * @param {any} entry
 * @param {{ T_K?: number }} [at]
 * @returns {number | null}
 */
export function referenceValue(entry, at = {}) {
  if (!entry.arrhenius) return entry.value;
  if (at.T_K === undefined) throw new RangeError(`${entry.id}: Arrhenius entry needs a temperature`);
  return evaluateArrhenius(entry.arrhenius, at.T_K, entry.id);
}

/**
 * Full check: schema, unique ids, `affects` vocabulary, analytic entries,
 * every item covered, the Req 19.2 ids, and three quantities per bond pair.
 * @param {any} doc - Parsed realism.v1.json.
 * @param {Record<string, any>} schema - Parsed realism.schema.json.
 * @param {Record<string, unknown>} bondTable - `BOND_TABLE` from src/data/elements.js.
 * @returns {string[]}
 */
export function checkReference(doc, schema, bondTable) {
  const errs = [...sourceErrors(doc.entries), ...withEntryIds(validateSchema(doc, schema), doc)];
  if (errs.length) return errs;
  const ids = new Set();
  const items = new Set(Object.keys(doc.items));
  for (const e of doc.entries) {
    if (ids.has(e.id)) errs.push(`duplicate id ${e.id}`);
    ids.add(e.id);
    for (const a of e.affects) if (!items.has(a)) errs.push(`${e.id}: unknown affects item "${a}"`);
    errs.push(...entryErrors(e));
  }
  for (const item of items)
    if (!doc.entries.some((e) => e.affects.includes(item)))
      errs.push(`item ${item} has no reference entry`);
  for (const id of REQUIRED_IDS) if (!ids.has(id)) errs.push(`missing required entry ${id}`);
  for (const pair of Object.keys(bondTable))
    for (const q of PAIR_QUANTITIES)
      if (
        !doc.entries.some((e) => e.pair === pair && e.quantity === q && typeof e.value === 'number')
      )
        errs.push(`BOND_TABLE pair ${pair} has no ${q} entry`);
  return errs;
}

/**
 * Read and parse a JSON file.
 * @param {string} path
 * @returns {any}
 */
export const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

/**
 * Load the Reference_Dataset.
 * @param {string} [path]
 * @returns {any}
 */
export const loadReference = (path = REFERENCE_PATH) => readJson(path);

/**
 * Canonical item id for an id or alias, or null.
 * @param {any} doc
 * @param {string} item
 * @returns {string | null}
 */
export function resolveItem(doc, item) {
  if (Object.hasOwn(doc.items, item)) return item;
  const hit = Object.entries(doc.items).find(([, v]) => v.aliases.includes(item));
  return hit ? hit[0] : null;
}

/**
 * Entries whose `affects` includes `item`. Throws when the item is unknown or
 * has no entries, naming the item (Req 19.3: stop without a verdict).
 * @param {any} doc
 * @param {string} item - Canonical id or alias.
 * @returns {any[]}
 */
export function entriesFor(doc, item) {
  const id = resolveItem(doc, item);
  if (!id)
    throw new Error(
      `unknown Protected_Item "${item}" (known: ${Object.keys(doc.items).join(', ')})`,
    );
  const out = doc.entries.filter((e) => e.affects.includes(id));
  if (!out.length) throw new Error(`no reference entry affects "${id}"`);
  return out;
}
