/**
 * What the Inspector shows for a Selection (canvas-first-ui Req 5.4): the
 * selected molecule and the marked atom together.
 *
 *   - empty Selection        → the empty hint, no molecule or atom
 *   - molecule, atom marked  → that molecule and the marked atom
 *   - single atom            → that atom and the molecule it belongs to
 *                              (the atom alone when it is unbonded)
 *
 * Pure: atoms and molecule membership come from the caller's lookups, so
 * Node can test it. The DOM side is `inspectorPanel.js`.
 * @module sim/inspectorSelection
 */
import { selectionKind } from '#pages/sandbox/sandboxFieldSelect.js';
import { symbolOf } from '#sim/nuclideFormat.js';

/** @typedef {import('#pages/sandbox/sandboxFieldSelect.js').Selection} Selection */
/**
 * @typedef {{ id: number, symbol: string, mass: number, charge: number, electrons?: number,
 *   comp?: { z: number, n: number, ne: number, net: number, flags: number } | null }} InspectedAtom
 */
/**
 * @typedef {{ kind: 'none', atom: null, moleculeIds: readonly number[] }
 *   | { kind: 'molecule' | 'atom', atom: InspectedAtom, moleculeIds: number[] }} InspectorView
 */
/** @typedef {{ macroName: string, formula: string, description?: string, wikiUrl?: string }} SpeciesInfo */

/** Hint shown while nothing is selected. */
export const EMPTY_HINT = 'Tap an atom to inspect it';

/** @type {InspectorView} */
const NONE = Object.freeze({ kind: 'none', atom: null, moleculeIds: Object.freeze([]) });

/**
 * The atom and molecule the Inspector shows. Does not mutate `sel`.
 * @param {Selection | null | undefined} sel
 * @param {(id: number) => InspectedAtom | null | undefined} atomById
 * @param {(id: number) => Iterable<number> | null | undefined} moleculeOf - ids bonded into `id`'s molecule
 * @returns {InspectorView}
 */
export function inspectorView(sel, atomById, moleculeOf) {
  const kind = selectionKind(sel);
  if (kind === 'none' || !sel) return NONE;
  const marked = sel.atomId ?? sel.moleculeIds.values().next().value;
  const atom = marked === undefined ? null : atomById(marked);
  if (!atom) return NONE;
  const ids = kind === 'molecule' ? [...sel.moleculeIds] : [...(moleculeOf(atom.id) ?? [])];
  if (!ids.includes(atom.id)) ids.unshift(atom.id);
  return { kind, atom, moleculeIds: ids };
}

/**
 * Change key of a view: equal keys render the same Inspector, so the page
 * re-renders only when the key changes.
 * @param {InspectorView} view
 */
export function viewKey(view) {
  if (view.kind === 'none') return 'none';
  const a = view.atom;
  const c = a.comp; // the Snapshot v2 composition (subatomic task 1.13)
  const comp = c ? `${c.z},${c.n},${c.ne},${c.net},${c.flags}` : '';
  const atom = `${a.id}|${a.symbol}|${a.mass}|${a.charge}|${a.electrons ?? ''}|${comp}`;
  return `${view.kind}|${atom}|${view.moleculeIds.join(',')}`;
}

/** @param {number} n */
const atomCount = (n) => `${n} atom${n === 1 ? '' : 's'}`;

/**
 * Display fields of the molecule section.
 * @param {InspectorView} view
 * @param {SpeciesInfo | null | undefined} info - the classified molecule
 */
export function moleculeModel(view, info) {
  const n = view.moleculeIds.length;
  return {
    scope: view.kind === 'molecule' ? 'Selected molecule' : n > 1 ? 'In molecule' : 'Free atom',
    name: info?.macroName ?? '—',
    formula: info?.formula ? `(${info.formula})` : '',
    count: atomCount(n),
    desc: info?.description ?? '',
    wiki: info?.wikiUrl ?? '',
  };
}

/**
 * Heading of the atom section: the marked atom of a molecule, or the single selected atom.
 * @param {InspectorView} view
 */
export const atomScope = (view) => (view.kind === 'molecule' ? 'Marked atom' : 'Selected atom');

/**
 * The Inspector's one-line `bar` summary, naming the molecule and the atom together.
 * @param {InspectorView} view
 * @param {SpeciesInfo | null | undefined} [info]
 */
export function summaryText(view, info) {
  if (view.kind === 'none') return EMPTY_HINT;
  const n = view.moleculeIds.length;
  const species = info ? `${info.macroName} (${info.formula})` : atomCount(n);
  // The element is f(Z) of the Snapshot composition when there is one (task 1.13).
  const sym = view.atom.comp ? symbolOf(view.atom.comp.z) : view.atom.symbol;
  return view.kind === 'molecule'
    ? `${species} · ${atomCount(n)} · ${sym} marked`
    : `${sym} selected · ${species}`;
}
