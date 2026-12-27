/**
 * Bonded-cluster selection helpers (split from sandboxEventsField.js).
 * @module pages/sandbox/sandboxFieldCluster
 */

import SimState from '#store/SimState.js';

/** Walk bonds to collect all atom ids in the same connected cluster as `startId`. */
export function clusterIds(startId) {
  const visited = new Set([startId]);
  const queue = [startId];
  while (queue.length) {
    const id = queue.shift();
    for (const b of SimState.bonds) {
      const other = b.a === id ? b.b : b.b === id ? b.a : null;
      if (other !== null && !visited.has(other)) {
        visited.add(other);
        queue.push(other);
      }
    }
  }
  return visited;
}

/** Refresh selectedMoleculeIds from current bond graph — called each frame by renderer. */
export function refreshMoleculeSelection() {
  if (!SimState.selectedMoleculeIds.size) return;
  const anchor = SimState.selectedAtomId;
  if (anchor === null || anchor === undefined) return;
  const fresh = clusterIds(anchor);
  if (fresh.size === 1) SimState.selectedMoleculeIds.clear();
  else SimState.selectedMoleculeIds = fresh;
}
