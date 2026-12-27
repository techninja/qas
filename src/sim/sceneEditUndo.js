/**
 * Edit_Undo (canvas-first-ui task 30.2; Req 37.9; design §30): a one-level
 * undo of the last scene edit, an add (the Place_Tool, Shift+click) or an
 * erase (the Erase_Tool), through the existing addAtom and removeAtom
 * channels only. Pure over its injected dependencies (node tests).
 *
 * - The undo of an add removes the added id (`remove`, `removeAtom`), while
 *   it is still in the scene.
 * - The undo of an erase re-adds each erased atom (`add`, `createAtomPm`)
 *   from the copy taken before the erase: element, isotope mass, charge,
 *   position (x, y, z) and velocity (vx, vy, vz). The re-added atoms take
 *   fresh ids: the page assigns every id (`SimState.nextId`) and the
 *   addAtom Command carries it, so the worker's command log replays a re-add
 *   exactly whichever id it has, and no id the worker just retired is ever
 *   reused. Bonds are not sent: the kernel's forces come from BO(r) over the
 *   positions and the Bond_Reporter reports a pair from BO(r) alone (Req
 *   9.6), so atoms put back at their bond lengths rebond on their own.
 * - One level: a new edit replaces the record, except that the rest of a
 *   molecule erased by the Erase_Tool's second tap joins the erase of its
 *   first atom (one Undo puts the whole molecule back); an undo consumes the
 *   record (no redo), and a scene change (`scene()` differs: a load, reset, or clear
 *   starts a new Snapshot epoch) makes it stale, so nothing is undone into
 *   another scene. `canUndo` is false while there is nothing to undo.
 * @module sim/sceneEditUndo
 */

/**
 * What Edit_Undo keeps of an erased atom to put it back.
 * @typedef {{ symbol: string, x: number, y: number, z: number, vx: number, vy: number,
 *   vz: number, mass: number, charge: number }} Restorable
 */
/**
 * The last edit, in the scene `scene` it was made in.
 * @typedef {{ kind: 'add', ids: number[], scene: unknown }
 *   | { kind: 'erase', atoms: Restorable[], scene: unknown }} EditRecord
 */
/** @typedef {{ kind: 'add' | 'erase', ids: number[] }} UndoResult  the ids removed or re-added */

/**
 * The Restorable fields of a SimState atom (a missing z or velocity is 0).
 * @param {Record<string, any>} a @returns {Restorable}
 */
export const restorable = (a) => ({
  symbol: a.symbol,
  x: a.x,
  y: a.y,
  z: a.z ?? 0,
  vx: a.vx ?? 0,
  vy: a.vy ?? 0,
  vz: a.vz ?? 0,
  mass: a.mass,
  charge: a.charge ?? 0,
});

/**
 * @param {{ add: (a: Restorable) => { id: number } | null | undefined,
 *   remove: (id: number) => unknown, exists: (id: number) => boolean,
 *   scene?: () => unknown, onChange?: () => void }} deps
 *   `add` puts an atom back and returns it (null: refused); `scene` names the current
 *   scene (default: one scene); `onChange` runs after every change of the record
 */
export function createEditUndo({ add, remove, exists, scene = () => 0, onChange = () => {} }) {
  /** @type {EditRecord | null} */
  let last = null;
  /** @param {EditRecord | null} r */
  const keep = (r) => {
    last = r;
    onChange();
  };
  /** The record while it belongs to the current scene. */
  const live = () => (last && Object.is(last.scene, scene()) ? last : null);

  /** True while there is an edit to undo. */
  function canUndo() {
    const r = live();
    return !!r && (r.kind === 'erase' || r.ids.some(exists));
  }

  return {
    canUndo,
    /** The kind of the edit Undo would undo, or null. @returns {'add' | 'erase' | null} */
    pending: () => (canUndo() ? /** @type {EditRecord} */ (last).kind : null),
    /** An atom was added. @param {number} id */
    noteAdd: (id) => keep({ kind: 'add', ids: [id], scene: scene() }),
    /**
     * Atoms were erased: copies taken before the removal. With `extend` (the rest of a
     * molecule, erased by a second tap) they join a live erase record, so one Undo puts the
     * whole molecule back; with no erase record to join they make their own.
     * @param {readonly Record<string, any>[]} atoms @param {boolean} [extend]
     */
    noteErase(atoms, extend = false) {
      if (!atoms.length) return;
      const r = live();
      const before = extend && r?.kind === 'erase' ? r.atoms : [];
      keep({ kind: 'erase', atoms: [...before, ...atoms.map(restorable)], scene: scene() });
    },
    /** Undo the last edit. @returns {UndoResult | null} null when there was nothing to undo */
    undo() {
      const r = canUndo() ? last : null;
      if (last) keep(null);
      if (!r) return null;
      if (r.kind === 'add') {
        const ids = r.ids.filter(exists);
        for (const id of ids) remove(id);
        return { kind: 'add', ids };
      }
      const back = r.atoms.map((a) => add(a)).filter((a) => a);
      return { kind: 'erase', ids: back.map((a) => /** @type {{ id: number }} */ (a).id) };
    },
    /** Forget the record. */
    clear: () => void (last && keep(null)),
  };
}
