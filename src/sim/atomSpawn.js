/**
 * Spawn one atom at a world point (canvas-first-ui task 34.1; moved unchanged
 * out of the retired periodic-table overlay's module). The page placer
 * (`sandboxFieldPlace.js` `createPlacer`) calls it for the Place_Tool's
 * tap, Shift+click, and the Element_Palette's Centre_Place.
 * @module sim/atomSpawn
 */
import { ELEMENTS } from '#data/elements.js';
import { createAtomPm } from '#sim/atomManager.js';
import SimState from '#store/SimState.js';

/**
 * Spawn `symbol` (its default isotope) at the world point `at` (pm) with the
 * spawn velocity, a small random in-plane jitter of up to ±0.2 pm/fs per axis,
 * and select it — the Place_Tool, Shift+click (task 30.1), and the Centre_Place.
 * @param {string} symbol @param {{ x: number, y: number, z?: number }} at @param {number} [charge]
 * @returns {import('#sim/atomManager.js').Atom | null} null for an unknown element
 */
export function spawnAtWorld(symbol, at, charge = 0) {
  const elem = ELEMENTS[symbol];
  if (!elem) return null;
  const v = () => (Math.random() - 0.5) * 0.4;
  const atom = createAtomPm(symbol, at, v(), v(), elem.defaultMass, charge);
  SimState.selectedAtomId = atom.id;
  return atom;
}
