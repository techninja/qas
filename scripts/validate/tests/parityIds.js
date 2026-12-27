/**
 * Catalog id comparison and the `qas_sim` exit guard of the parity tests
 * (split from parity.js).
 * @module scripts/validate/tests/parityIds
 */
import { failedResult, SimError } from '../harness.js';

/** @typedef {typeof import('../harness.js').run} Run */

/** Ids in `a` that are not in `b`, in `a` order. @param {string[]} a @param {string[]} b */
export const missingIds = (a, b) => {
  const have = new Set(b);
  return a.filter((id) => !have.has(id));
};

/** Scene_Catalog ids from `qas_sim --list-scenes`. @param {Run} run */
export async function sceneIds(run) {
  const { stdout } = await run(['--list-scenes']);
  return /** @type {string[]} */ (JSON.parse(stdout));
}

/**
 * Result for one direction of the id comparison.
 * @param {string[]} missing @param {string} where - Catalog the ids are missing from.
 */
export function idResult(missing, where) {
  const expected = `0 ids missing from ${where}`;
  if (!missing.length) return { pass: true, metric: 'missing=0', expected };
  return { pass: false, metric: `missing=${missing.length}`, expected, detail: missing.join(', ') };
}

/**
 * Run `body`, mapping a non-zero `qas_sim` exit to a failed result.
 * @param {() => Promise<any>} body @param {string} expected
 */
export async function guarded(body, expected) {
  try {
    return await body();
  } catch (e) {
    if (e instanceof SimError) return failedResult(e, expected);
    throw e;
  }
}
