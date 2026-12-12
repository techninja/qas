/**
 * The species census (design §12, §26, Req 23.2, 33.3, 33.30): the species in
 * a Snapshot (an element at one isotope mass) by population, the input of
 * the Element_Chord pad (`audioChord.js`). The per-species voices that once
 * sounded each species are folded into the pad (Req 33.30): the pad sounds
 * each of the most abundant elements at its most populous isotope's
 * Element_Note, so a heavier isotope still sounds lower (Req 23.2, 33.16).
 *
 * A species' element is its Snapshot element index (a number), unless the
 * atom's composition Z (Snapshot v2) is not that index's element: then it is
 * the symbol of Z (subatomic task 11.7, Req 28.4). That happens only after a
 * Composition_API op: an ¹²⁸Xe made from ¹²⁷I sits on the Ne host row and is
 * voiced as Xe, and a ³He made from ²H is voiced as He. In a layer-off scene
 * every species keeps its element index.
 * @module utils/audioSpecies
 */
import { ATOM_STRIDE, ATOM_F, COMP_F, COMP_STRIDE } from '#sim/simProtocolLayout.js';
import { SYMBOLS, atomicNumber, elementOrder, symbolOf } from '#utils/audioPeriodic.js';

/**
 * The element atom `k` is voiced as: its element index `el`, or the symbol of
 * its composition Z when that is another element.
 * @param {number} el @param {ArrayLike<number> | null | undefined} comp @param {number} k
 * @returns {number | string}
 */
function voicedAs(el, comp, k) {
  const z = comp ? comp[k * COMP_STRIDE + COMP_F.Z] : 0;
  return z > 0 && atomicNumber(symbolOf(el)) !== z ? (SYMBOLS[z - 1] ?? el) : el;
}

/**
 * Species in a Snapshot, most populous first (ties by element, then mass).
 * @param {import('#sim/simProtocolDecode.js').Snapshot} snap
 * @returns {{ key: string, el: number | string, mass: number, count: number }[]}
 */
export function speciesCensus(snap) {
  const map = new Map();
  for (let k = 0; k < snap.nAtoms; k++) {
    const o = k * ATOM_STRIDE;
    const el = voicedAs(snap.atoms[o + ATOM_F.EL], snap.comp, k);
    const mass = snap.atoms[o + ATOM_F.MASS];
    const key = `${el}:${mass.toFixed(3)}`;
    const s = map.get(key) ?? map.set(key, { key, el, mass, count: 0 }).get(key);
    s.count++;
  }
  return [...map.values()].sort(
    (a, b) => b.count - a.count || elementOrder(a.el) - elementOrder(b.el) || a.mass - b.mass,
  );
}
