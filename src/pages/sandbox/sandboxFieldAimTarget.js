/**
 * Pure Slingshot helpers (split from sandboxFieldAim.js): the aim target's
 * atom ids, the aim circle radius, and the impulse of an aim, clamped to the
 * Speed_Cap (canvas-first-ui Req 8.5, 11.2, 11.3).
 * @module pages/sandbox/sandboxFieldAimTarget
 */

import { selectionKind } from '#pages/sandbox/sandboxFieldSelect.js';
import { launchSpeed, clampVelocity } from '#pages/sandbox/sandboxFieldUnits.js';

/** Pull-back fraction at or below which a release fires nothing. */
export const MIN_FRAC = 0.01;

/** Whether `id` is an atom id (an integer ≥ 0). @param {unknown} id @returns {id is number} */
export const isId = (id) => Number.isInteger(id) && /** @type {number} */ (id) >= 0;

/**
 * Atom ids of an aim target: an atom id, a Selection (its molecule, else its
 * marked atom) or an iterable of atom ids (duplicates dropped).
 * @param {unknown} target @returns {number[]}
 */
export function targetIds(target) {
  if (typeof target === 'number') return isId(target) ? [target] : [];
  if (!target || typeof target !== 'object') return [];
  const t = /** @type {any} */ (target);
  if ('moleculeIds' in t || 'atomId' in t) {
    const kind = selectionKind(t);
    if (kind === 'molecule') return [...t.moleculeIds].filter(isId);
    return kind === 'atom' && isId(t.atomId) ? [t.atomId] : [];
  }
  return Symbol.iterator in t ? [...new Set(t)].filter(isId) : [];
}

/**
 * Fixed aim circle radius in px: 32 % of the canvas's short side, at most
 * 140 px (120 px without a canvas).
 * @param {{ width: number, height: number } | null} [canvas]
 */
export function aimRadiusPx(canvas = globalThis.document?.getElementById('simCanvas')) {
  if (!canvas) return 120;
  return Math.min(140, Math.min(canvas.width, canvas.height) * 0.32);
}

/**
 * The impulse of an aim: every targeted atom gets the same Δv, opposite to
 * the pull from `comPx` to `curPx`, at `launchSpeed(frac, cap)`, clamped to
 * the Speed_Cap by `clampVelocity`. Null at or below MIN_FRAC or with no pull.
 * @param {{ ids: Iterable<number>, comPx: {x: number, y: number}, curPx: {x: number, y: number}, frac: number }} aim
 * @param {number} [cap]  Speed_Cap, pm/fs (`SimState.launchMaxSpeedPmFs`)
 * @returns {{ ids: number[], dvx: number, dvy: number } | null}
 */
export function impulseOf(aim, cap) {
  const [dx, dy] = [aim.curPx.x - aim.comPx.x, aim.curPx.y - aim.comPx.y];
  const len = Math.hypot(dx, dy);
  if (!(aim.frac > MIN_FRAC) || !(len > 0)) return null;
  const speed = launchSpeed(aim.frac, cap);
  return { ids: [...aim.ids], ...clampVelocity((-dx / len) * speed, (-dy / len) * speed, cap) };
}
