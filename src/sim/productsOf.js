/**
 * Molecule products of a bond graph, with the rule of `molecules.rs`
 * (`qas_sim --molecules`): each connected component of the reported-bond
 * graph is one molecule (a lone atom is one molecule); its formula lists C,
 * then H, then the other symbols alphabetically, with a count suffix above 1.
 *
 * Pure and import-free so it runs in the Sim_Worker and in node.
 * @module sim/productsOf
 */

/**
 * @param {ArrayLike<number>} atoms  Atom keys (ids or slots).
 * @param {(key: number) => string} sym  Element symbol of a key.
 * @param {Iterable<[number, number]>} edges  Bonded key pairs.
 * @returns {Record<string, number>} formula → count, keys sorted
 */
export function productsOf(atoms, sym, edges) {
  /** @type {Map<number, number[]>} */
  const adj = new Map();
  for (let k = 0; k < atoms.length; k++) adj.set(atoms[k], []);
  for (const [i, j] of edges) {
    if (adj.has(i) && adj.has(j)) {
      adj.get(i).push(j);
      adj.get(j).push(i);
    }
  }
  const seen = new Set();
  /** @type {Record<string, number>} */
  const out = {};
  const rank = (s) => (s === 'C' ? 0 : s === 'H' ? 1 : 2);
  for (let a = 0; a < atoms.length; a++) {
    const start = atoms[a];
    if (seen.has(start)) continue;
    seen.add(start);
    const queue = [start];
    /** @type {Record<string, number>} */
    const counts = {};
    for (let q = 0; q < queue.length; q++) {
      const k = queue[q];
      const s = sym(k);
      counts[s] = (counts[s] ?? 0) + 1;
      for (const nb of adj.get(k)) {
        if (!seen.has(nb)) {
          seen.add(nb);
          queue.push(nb);
        }
      }
    }
    const f = Object.keys(counts)
      .sort((x, y) => rank(x) - rank(y) || (x < y ? -1 : x > y ? 1 : 0))
      .map((s) => (counts[s] === 1 ? s : s + counts[s]))
      .join('');
    out[f] = (out[f] ?? 0) + 1;
  }
  return Object.fromEntries(Object.entries(out).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)));
}
