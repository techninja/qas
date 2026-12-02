/**
 * Pure Selection transition for a tap (canvas-first-ui Requirement 5).
 *
 * A Selection mirrors `SimState.selectedMoleculeIds` / `selectedAtomId`:
 *   - empty:     `moleculeIds` empty, `atomId` null
 *   - molecule:  `moleculeIds` holds the molecule (two or more atoms), `atomId` marks the tapped atom
 *   - atom:      `moleculeIds` empty, `atomId` is the single selected atom
 *
 * Transitions on a tap without dragging:
 *   - empty space → empty (5.3), so repeated empty taps stay empty;
 *   - an atom inside the selected molecule → narrows to that atom (5.2);
 *   - the already-selected single atom → unchanged (it is in the Selection, so
 *     the molecule is not re-selected; narrowing it again is a no-op);
 *   - any other atom → that atom's molecule with the atom marked (5.1). A lone
 *     atom is its own one-atom molecule, so it becomes a single-atom Selection.
 *
 * Molecule membership comes from the caller's lookup; in the page that is
 * `clusterIds` from `#pages/sandbox/sandboxFieldCluster.js` (the snapshot bond graph).
 * @module pages/sandbox/sandboxFieldSelect
 */

/** @typedef {{ moleculeIds: Set<number>, atomId: number | null }} Selection */
/** @typedef {'none' | 'molecule' | 'atom'} SelectionKind */

/** A fresh empty Selection. @returns {Selection} */
export const emptySelection = () => ({ moleculeIds: new Set(), atomId: null });

/** A single-atom Selection. @param {number} id @returns {Selection} */
const atomSelection = (id) => ({ moleculeIds: new Set(), atomId: id });

/**
 * Which of the three Selection forms `sel` is.
 * @param {Selection | null | undefined} sel
 * @returns {SelectionKind}
 */
export function selectionKind(sel) {
  if (sel?.moleculeIds?.size) return 'molecule';
  return sel?.atomId === null || sel?.atomId === undefined ? 'none' : 'atom';
}

/**
 * The Selection after a tap. Does not mutate `current` or the lookup's result.
 * @param {Selection | null | undefined} current - the Selection before the tap
 * @param {{ id: number } | null | undefined} pick - the tapped atom (`pickAtom` result), or null for empty space
 * @param {(id: number) => Iterable<number> | null | undefined} moleculeOf - atom ids bonded into `id`'s molecule
 * @returns {Selection}
 */
export function nextSelection(current, pick, moleculeOf) {
  const id = pick?.id;
  if (id === null || id === undefined) return emptySelection();
  const kind = selectionKind(current);
  if (kind === 'molecule' && current?.moleculeIds.has(id)) return atomSelection(id);
  if (kind === 'atom' && current?.atomId === id) return atomSelection(id);
  const ids = new Set(moleculeOf(id) ?? []);
  ids.add(id);
  return ids.size > 1 ? { moleculeIds: ids, atomId: id } : atomSelection(id);
}
