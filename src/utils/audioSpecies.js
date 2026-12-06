/**
 * The species census (design §12, §26, Req 23.2, 33.3, 33.30): the species in
 * a Snapshot (an element at one isotope mass) by population, the input of
 * the Element_Chord pad (`audioChord.js`). The per-species voices that once
 * sounded each species are folded into the pad (Req 33.30): the pad sounds
 * each of the most abundant elements at its most populous isotope's
 * Element_Note, so a heavier isotope still sounds lower (Req 23.2, 33.16).
 * @module utils/audioSpecies
 */
import { ATOM_STRIDE, ATOM_F } from '#sim/simProtocolLayout.js';

/**
 * Species in a Snapshot, most populous first (ties by element, then mass).
 * @param {import('#sim/simProtocolDecode.js').Snapshot} snap
 * @returns {{ key: string, el: number, mass: number, count: number }[]}
 */
export function speciesCensus(snap) {
  const map = new Map();
  for (let k = 0; k < snap.nAtoms; k++) {
    const o = k * ATOM_STRIDE;
    const [el, mass] = [snap.atoms[o + ATOM_F.EL], snap.atoms[o + ATOM_F.MASS]];
    const key = `${el}:${mass.toFixed(3)}`;
    const s = map.get(key) ?? map.set(key, { key, el, mass, count: 0 }).get(key);
    s.count++;
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.el - b.el || a.mass - b.mass);
}
