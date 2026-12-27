/**
 * EHT cluster selection: connected components over reported bonds and
 * Transition_Pairs (split from ehtSolver.js). No imports (worker scope).
 * @module sim/ehtClusters
 */

/**
 * EHT clusters: connected components of reported bonds ∪ Transition_Pairs (Req 16.3),
 * so reacting molecules share one Hamiltonian. Pure; isolated atoms are omitted.
 * @param {Iterable<{a: number, b: number}>} reported
 * @param {Iterable<{a: number, b: number}>} [transitions]
 * @returns {Set<number>[]} components, largest first
 */
export function ehtClusters(reported, transitions = []) {
  const adj = new Map();
  const link = (a, b) => {
    if (!adj.has(a)) adj.set(a, []);
    adj.get(a).push(b);
  };
  for (const list of [reported, transitions])
    for (const { a, b } of list) {
      link(a, b);
      link(b, a);
    }
  const seen = new Set();
  const out = [];
  for (const start of adj.keys()) {
    if (seen.has(start)) continue;
    const comp = new Set([start]);
    seen.add(start);
    for (const queue = [start]; queue.length;)
      for (const o of adj.get(queue.pop()))
        if (!seen.has(o)) {
          seen.add(o);
          comp.add(o);
          queue.push(o);
        }
    out.push(comp);
  }
  return out.sort((x, y) => y.size - x.size);
}
/**
 * Transition_Pair edges from a `wasmTransitionFrame()` result (stride 3: slot i, slot j, BO).
 * @param {{view: Float64Array, count: number} | null} frame
 * @param {(slot: number) => number | undefined} slotToId
 * @returns {{a: number, b: number}[]}
 */
export function transitionEdges(frame, slotToId) {
  const edges = [];
  if (!frame) return edges;
  for (let k = 0; k < frame.count; k++) {
    const a = slotToId(frame.view[3 * k]),
      b = slotToId(frame.view[3 * k + 1]);
    if (a !== undefined && b !== undefined) edges.push({ a, b });
  }
  return edges;
}
