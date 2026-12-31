/**
 * Per-leaf parameter validation for the Condition_Vocabulary.
 * Split from labCondition.js to stay within the 150-line gate.
 * @module sim/labConditionLeaves
 */
import { isElement, isNuclide, isFormula, OPS, TOOL_KEYS, ACTION_KEYS } from './labCondition.js';

const isOp = (s) => OPS.includes(s);
const isCount = (n) => Number.isInteger(n) && n >= 0 && n <= 10000;
const isMeasure = (s) => s === undefined || s === 'increase' || s === 'total';
const isZ = (n) => Number.isInteger(n) && n >= 1 && n <= 118;

/** @param {unknown} sel @param {string} ptr @returns {string|null} */
export function checkSelector(sel, ptr) {
  if (!sel || typeof sel !== 'object') return `${ptr}: selector must be an object`;
  const keys = Object.keys(sel).filter((k) => k !== 'nearest');
  if (keys.length !== 1) return `${ptr}: selector needs exactly one of formula/element/nuclide`;
  if ('formula' in sel && !isFormula(sel.formula)) return `${ptr}/formula: invalid formula`;
  if ('element' in sel && !isElement(sel.element)) return `${ptr}/element: invalid element`;
  if ('nuclide' in sel && !isNuclide(sel.nuclide)) return `${ptr}/nuclide: invalid nuclide`;
  return null;
}

/**
 * Validate one leaf condition's parameters.
 * @param {object} cond @returns {string[]} errors
 */
export function checkLeaf(cond) {
  const { kind } = cond;
  const op = cond.op ?? '>=';
  const errs = [];
  if (!isOp(op)) errs.push(`invalid op "${op}"`);

  switch (kind) {
    case 'molecules':
      if (!isFormula(cond.formula)) errs.push('molecules: invalid formula');
      if (!isCount(cond.value)) errs.push('molecules: value must be 0–10000');
      if (!isMeasure(cond.measure)) errs.push('molecules: invalid measure');
      break;
    case 'atoms':
      if (!('element' in cond) && !('nuclide' in cond))
        errs.push('atoms: needs element or nuclide');
      if ('element' in cond && !isElement(cond.element)) errs.push('atoms: invalid element');
      if ('nuclide' in cond && !isNuclide(cond.nuclide)) errs.push('atoms: invalid nuclide');
      if (!isCount(cond.value)) errs.push('atoms: value must be 0–10000');
      if (!isMeasure(cond.measure)) errs.push('atoms: invalid measure');
      break;
    case 'changed':
      if ('from' in cond && !isElement(cond.from)) errs.push('changed: invalid from');
      if ('to' in cond && !isElement(cond.to)) errs.push('changed: invalid to');
      if (!isCount(cond.value)) errs.push('changed: value must be 0–10000');
      break;
    case 'bonds':
      if (cond.event !== 'formed' && cond.event !== 'broken')
        errs.push('bonds: event must be formed or broken');
      if (cond.pair !== undefined) {
        if (!Array.isArray(cond.pair) || cond.pair.length !== 2 || !cond.pair.every(isElement))
          errs.push('bonds: pair must be [element, element]');
      }
      if (!isCount(cond.value)) errs.push('bonds: value must be 0–10000');
      break;
    case 'near': {
      const e1 = checkSelector(cond.a, 'near.a');
      const e2 = checkSelector(cond.b, 'near.b');
      if (e1) errs.push(e1);
      if (e2) errs.push(e2);
      if (!Number.isFinite(cond.within_pm) || cond.within_pm < 10 || cond.within_pm > 5000)
        errs.push('near: within_pm must be 10–5000');
      break;
    }
    case 'tool':
      if (!TOOL_KEYS.includes(cond.tool)) errs.push(`tool: unknown tool "${cond.tool}"`);
      break;
    case 'action':
      if (!ACTION_KEYS.includes(cond.action)) errs.push(`action: unknown action "${cond.action}"`);
      if (!isCount(cond.value)) errs.push('action: value must be 0–10000');
      break;
    case 'geiger':
      if (cond.placed !== true && !isCount(cond.value))
        errs.push('geiger: needs placed:true or value');
      break;
    case 'selected':
      if (!('element' in cond) && !('nuclide' in cond) && !('formula' in cond))
        errs.push('selected: needs element, nuclide or formula');
      if ('element' in cond && !isElement(cond.element)) errs.push('selected: invalid element');
      if ('nuclide' in cond && !isNuclide(cond.nuclide)) errs.push('selected: invalid nuclide');
      if ('formula' in cond && !isFormula(cond.formula)) errs.push('selected: invalid formula');
      break;
    case 'elapsed':
      if (!Number.isInteger(cond.frames) || cond.frames < 1 || cond.frames > 36000)
        errs.push('elapsed: frames must be 1–36000');
      break;
    case 'temperature':
      if (!isOp(cond.op)) errs.push('temperature: op required');
      if (!Number.isFinite(cond.kelvin) || cond.kelvin < 1 || cond.kelvin > 20000)
        errs.push('temperature: kelvin must be 1–20000');
      break;
    case 'transmuted':
      if ('fromZ' in cond && !isZ(cond.fromZ)) errs.push('transmuted: fromZ must be 1–118');
      if ('toZ' in cond && !isZ(cond.toZ)) errs.push('transmuted: toZ must be 1–118');
      if (!isCount(cond.value)) errs.push('transmuted: value must be 0–10000');
      break;
    case 'placed':
      if ('element' in cond && !isElement(cond.element)) errs.push('placed: invalid element');
      if (!isCount(cond.value)) errs.push('placed: value must be 0–10000');
      break;
    case 'beam':
      if (typeof cond.on !== 'boolean') errs.push('beam: on must be boolean');
      if ('particle' in cond && cond.particle !== 'neutron' && cond.particle !== 'proton')
        errs.push('beam: particle must be neutron or proton');
      break;
    case 'analysis':
      if (typeof cond.mode !== 'string') errs.push('analysis: mode required');
      break;
    default:
      errs.push(`unknown condition kind "${kind}"`);
  }
  return errs;
}
