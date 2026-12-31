/**
 * Condition_Vocabulary: leaf and combinator definitions, parameter limits,
 * element/nuclide/tool/action key checks, depth and leaf-count checks.
 * Design Component 10 / guided-labs task 3.2.
 * @module sim/labCondition
 */
import { checkLeaf } from './labConditionLeaves.js';

export const OPS = Object.freeze(['>=', '<=', '==']);
export const TOOL_KEYS = Object.freeze([
  'explore',
  'tweezer',
  'afm',
  'hand',
  'slingshot',
  'place',
  'erase',
  'source',
  'geiger',
]);
export const ACTION_KEYS = Object.freeze([
  'spark',
  'hot',
  'cold',
  'reset',
  'chamber',
  'fit',
  'pause',
  'clouds',
]);
export const RESTRICTABLE = Object.freeze([
  'tweezer',
  'afm',
  'hand',
  'slingshot',
  'place',
  'erase',
  'undo',
  'source',
  'geiger',
  'hot',
  'cold',
  'spark',
  'clear',
]);

const NUCLIDE_RE = /^[A-Z][a-z]?-\d{1,3}$/;
const FORMULA_RE = /^[A-Z][A-Za-z0-9+\u2212-]{0,31}$/;
const ELEMENT_RE = /^[A-Z][a-z]?$/;

/** True when `s` looks like a valid element symbol (1–2 chars, capital first). */
export const isElement = (s) => typeof s === 'string' && ELEMENT_RE.test(s);
/** True when `s` looks like a nuclide string e.g. "H-3", "I-128". */
export const isNuclide = (s) => typeof s === 'string' && NUCLIDE_RE.test(s);
/** True when `s` looks like a formula key. */
export const isFormula = (s) => typeof s === 'string' && FORMULA_RE.test(s);

/**
 * Validate one Condition leaf or combinator.
 * @param {unknown} cond
 * @param {number} depth
 * @param {{ leaves: number }} counter
 * @returns {string[]} errors
 */
export function checkCondition(cond, depth = 0, counter = { leaves: 0 }) {
  if (!cond || typeof cond !== 'object') return ['condition must be an object'];
  const { kind } = cond;
  if (typeof kind !== 'string') return ['condition missing kind'];
  if (depth > 3) return [`depth exceeded at kind "${kind}"`];

  if (kind === 'all' || kind === 'any') {
    if (!Array.isArray(cond.of) || cond.of.length < 1 || cond.of.length > 8)
      return [`${kind}.of must be 1–8 conditions`];
    return cond.of.flatMap((c) => checkCondition(c, depth + 1, counter));
  }

  counter.leaves++;
  if (counter.leaves > 8) return ['too many leaves (max 8)'];
  return checkLeaf(cond);
}
