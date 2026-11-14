/**
 * Connected-component molecule detection.
 * @module sim/moleculeDetector
 */

import SimState from '#store/SimState.js';
import { getAtomById, getAtomBonds } from '#sim/atomManager.js';
import { classifyCluster } from '#data/moleculeClassifier.js';

/** @returns {Array<{ atoms:any[], atomIds:number[], cx:number, bottomY:number, info:any }>} */
export function detectMolecules() {
  const visited = new Set();
  const clusters = [];
  for (const atom of SimState.atoms) {
    if (visited.has(atom.id)) continue;
    const queue = [atom.id];
    visited.add(atom.id);
    const comp = [];
    while (queue.length) {
      const id = queue.shift(),
        a = getAtomById(id);
      if (!a) continue;
      comp.push(a);
      getAtomBonds(id).forEach((b) => {
        const nid = b.a === id ? b.b : b.a;
        if (!visited.has(nid)) {
          visited.add(nid);
          queue.push(nid);
        }
      });
    }
    if (comp.length) {
      let cx = 0,
        maxY = -Infinity;
      comp.forEach((a) => {
        cx += a.x;
        if (a.y > maxY) maxY = a.y;
      });
      clusters.push({
        atoms: comp,
        atomIds: comp.map((a) => a.id),
        cx: cx / comp.length,
        bottomY: maxY,
        info: classifyCluster(comp),
      });
    }
  }
  SimState.detectedClusters = clusters;
  return clusters;
}
