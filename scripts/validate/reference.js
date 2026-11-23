/**
 * Reference_Dataset loader and checker (Req 19.1, 19.2).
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

/**
 * Full check: schema, unique ids, `affects` vocabulary, analytic entries,
 * every item covered, the Req 19.2 ids, and three quantities per bond pair.
 * @param {any} doc - Parsed realism.v1.json.
 * @param {Record<string, any>} schema - Parsed realism.schema.json.
 * @param {Record<string, unknown>} bondTable - `BOND_TABLE` from src/data/elements.js.
 * @returns {string[]}
 */
export function checkReference(doc, schema, bondTable) {
  const errs = validateSchema(doc, schema);
  if (errs.length) return errs;
  const ids = new Set();
  const items = new Set(Object.keys(doc.items));
  for (const e of doc.entries) {
    if (ids.has(e.id)) errs.push(`duplicate id ${e.id}`);
    ids.add(e.id);
    for (const a of e.affects) if (!items.has(a)) errs.push(`${e.id}: unknown affects item "${a}"`);
    if (e.value === null && (e.kind !== 'exact' || !e.formula))
      errs.push(`${e.id}: null value needs kind "exact" and a formula`);
    if (e.kind === 'exact' && e.uncertainty !== 0)
      errs.push(`${e.id}: exact entries have uncertainty 0`);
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
