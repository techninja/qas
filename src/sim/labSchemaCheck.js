/**
 * Subset JSON Schema interpreter for the Package_Validator.
 * Walks a value against the committed schema using only the keywords the
 * schema uses. Reports JSON Pointer paths; stops after 5 errors.
 * Design Component 23 / guided-labs task 3.1.
 * @module sim/labSchemaCheck
 */

const MAX_ERRORS = 5;
const MAX_DEPTH = 12;

/** @param {unknown} v @returns {string} */
const type = (v) =>
  v === null ? "null" : Array.isArray(v) ? "array" : typeof v;

/**
 * @param {unknown} value
 * @param {object} schema
 * @param {string} ptr  JSON Pointer path
 * @param {object} root  root schema (for $ref/$defs)
 * @param {string[]} errors  accumulator
 * @param {number} depth
 */
function walk(value, schema, ptr, root, errors, depth) {
  if (errors.length >= MAX_ERRORS || depth > MAX_DEPTH) return;

  // $ref
  if (schema.$ref) {
    const key = schema.$ref.replace("#/$defs/", "");
    const def = root.$defs?.[key];
    if (!def) {
      errors.push(`${ptr}: unknown $ref ${schema.$ref}`);
      return;
    }
    walk(value, def, ptr, root, errors, depth + 1);
    return;
  }

  // const
  if ("const" in schema) {
    if (value !== schema.const)
      errors.push(`${ptr}: expected ${JSON.stringify(schema.const)}`);
    return;
  }

  // enum
  if (schema.enum) {
    if (!schema.enum.includes(value))
      errors.push(
        `${ptr}: must be one of ${schema.enum.map((v) => JSON.stringify(v)).join(", ")}`,
      );
    return;
  }

  // oneOf
  if (schema.oneOf) {
    const passing = schema.oneOf.filter((s) => {
      const e = [];
      walk(value, s, ptr, root, e, depth + 1);
      return e.length === 0;
    });
    if (passing.length !== 1)
      errors.push(
        `${ptr}: must match exactly one of ${schema.oneOf.length} schemas (matched ${passing.length})`,
      );
    return;
  }

  // type check
  if (schema.type) {
    const t = type(value);
    const expected = schema.type;
    const ok =
      expected === "integer"
        ? Number.isInteger(value)
        : expected === t || (expected === "number" && t === "number");
    if (!ok) {
      errors.push(`${ptr}: expected ${expected}, got ${t}`);
      return;
    }
  }

  if (type(value) === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength)
      errors.push(`${ptr}: minLength ${schema.minLength}`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength)
      errors.push(`${ptr}: maxLength ${schema.maxLength}`);
    if (schema.pattern !== undefined && !new RegExp(schema.pattern).test(value))
      errors.push(`${ptr}: pattern ${schema.pattern}`);
  }

  if (type(value) === "number" || Number.isInteger(value)) {
    if (schema.minimum !== undefined && value < schema.minimum)
      errors.push(`${ptr}: minimum ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum)
      errors.push(`${ptr}: maximum ${schema.maximum}`);
  }

  if (type(value) === "array") {
    if (schema.minItems !== undefined && value.length < schema.minItems)
      errors.push(`${ptr}: minItems ${schema.minItems}`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems)
      errors.push(`${ptr}: maxItems ${schema.maxItems}`);
    if (schema.items)
      for (let i = 0; i < value.length && errors.length < MAX_ERRORS; i++)
        walk(value[i], schema.items, `${ptr}/${i}`, root, errors, depth + 1);
  }

  if (type(value) === "object") {
    if (schema.required)
      for (const k of schema.required)
        if (!(k in value)) errors.push(`${ptr}: missing required "${k}"`);
    if (schema.additionalProperties === false && schema.properties)
      for (const k of Object.keys(value))
        if (!(k in schema.properties))
          errors.push(`${ptr}: unknown key "${k}"`);
    if (schema.properties)
      for (const [k, s] of Object.entries(schema.properties))
        if (k in value && errors.length < MAX_ERRORS)
          walk(value[k], s, `${ptr}/${k}`, root, errors, depth + 1);
  }
}

/**
 * Validate a parsed value against the schema.
 * @param {unknown} value
 * @param {object} schema
 * @returns {{ ok: true } | { ok: false, errors: string[] }}
 */
export function schemaCheck(value, schema) {
  const errors = [];
  try {
    walk(value, schema, "", schema, errors, 0);
  } catch (e) {
    errors.push(`internal: ${e instanceof Error ? e.message : String(e)}`);
  }
  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}
