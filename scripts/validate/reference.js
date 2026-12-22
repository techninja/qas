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
import { ARRHENIUS_T_REF } from './referenceCheck.js';
export { validateSchema };

export const REFERENCE_PATH = fileURLToPath(
  new URL('../../reference/realism.v1.json', import.meta.url),
);
export const SCHEMA_PATH = fileURLToPath(
  new URL('../../reference/realism.schema.json', import.meta.url),
);
export {
  ARRHENIUS_T_REF,
  ARRHENIUS_QUANTITIES,
  DERIVED_KINDS,
  PAIR_QUANTITIES,
  REQUIRED_IDS,
  checkReference,
  sourceErrors,
} from './referenceCheck.js';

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
    throw new RangeError(
      `${id}: T = ${T} K outside Arrhenius range [${arr.T_min}, ${arr.T_max}] K`,
    );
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
  if (at.T_K === undefined)
    throw new RangeError(`${entry.id}: Arrhenius entry needs a temperature`);
  return evaluateArrhenius(entry.arrhenius, at.T_K, entry.id);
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
