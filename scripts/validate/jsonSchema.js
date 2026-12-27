/**
 * Small JSON Schema validator for the keywords `reference/realism.schema.json`
 * uses (split from reference.js).
 * @module scripts/validate/jsonSchema
 */

const typeOf = (v) =>
  v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v;
const typeOk = (v, t) => typeOf(v) === t || (t === 'number' && typeOf(v) === 'integer');
const deref = (root, ref) =>
  ref
    .replace(/^#\//, '')
    .split('/')
    .reduce((o, k) => o[k], root);

/**
 * Validate `value` against `schema`. Supports $ref (local), type, enum,
 * required, properties, additionalProperties, items, minItems, uniqueItems,
 * minimum, exclusiveMinimum, minLength, pattern, anyOf and allOf (an allOf
 * member that is an anyOf reports its `description` on failure).
 * @param {unknown} value
 * @param {Record<string, any>} schema
 * @param {Record<string, any>} [root]
 * @param {string} [at]
 * @returns {string[]} Error messages; empty when valid.
 */
export function validateSchema(value, schema, root = schema, at = '$') {
  if (schema.$ref) return validateSchema(value, deref(root, schema.$ref), root, at);
  const errs = [];
  const types = schema.type === undefined ? null : [schema.type].flat();
  if (types && !types.some((t) => typeOk(value, t)))
    return [`${at}: expected ${types.join('|')}, got ${typeOf(value)}`];
  if (schema.enum && !schema.enum.includes(value))
    errs.push(`${at}: ${JSON.stringify(value)} not in enum`);
  if (typeof value === 'number' && schema.minimum !== undefined && value < schema.minimum)
    errs.push(`${at}: below ${schema.minimum}`);
  if (
    typeof value === 'number' &&
    schema.exclusiveMinimum !== undefined &&
    value <= schema.exclusiveMinimum
  )
    errs.push(`${at}: not above ${schema.exclusiveMinimum}`);
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength)
      errs.push(`${at}: shorter than ${schema.minLength}`);
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value))
      errs.push(`${at}: does not match ${schema.pattern}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems)
      errs.push(`${at}: fewer than ${schema.minItems} items`);
    if (schema.uniqueItems && new Set(value.map((v) => JSON.stringify(v))).size !== value.length)
      errs.push(`${at}: duplicate items`);
    if (schema.items)
      value.forEach((v, i) => errs.push(...validateSchema(v, schema.items, root, `${at}[${i}]`)));
  }
  if (typeOf(value) === 'object') {
    for (const k of schema.required ?? [])
      if (!Object.hasOwn(value, k)) errs.push(`${at}: missing "${k}"`);
    const props = schema.properties ?? {};
    for (const [k, v] of Object.entries(value)) {
      if (props[k]) errs.push(...validateSchema(v, props[k], root, `${at}.${k}`));
      else if (schema.additionalProperties === false) errs.push(`${at}: unexpected "${k}"`);
      else if (typeof schema.additionalProperties === 'object')
        errs.push(...validateSchema(v, schema.additionalProperties, root, `${at}.${k}`));
    }
  }
  for (const s of schema.allOf ?? [])
    if (s.anyOf && !s.anyOf.some((b) => validateSchema(value, b, root, at).length === 0))
      errs.push(`${at}: ${s.description ?? 'matches no anyOf branch'}`);
    else if (!s.anyOf) errs.push(...validateSchema(value, s, root, at));
  if (schema.anyOf && !schema.anyOf.some((s) => validateSchema(value, s, root, at).length === 0))
    errs.push(`${at}: matches no anyOf branch`);
  return errs;
}
