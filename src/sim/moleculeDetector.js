/**
 * Connected-component molecule detection.
 * @module sim/moleculeDetector
 */

import SimState from '#store/SimState.js';
import { getAtomById, getAtomBonds } from '#sim/atomManager.js';
import { classifyCluster } from '#data/moleculeClassifier.js';
import { asDrawn } from '#sim/atomDraw.js';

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
      const dw = SimState.domainW || 2000;
      const dh = SimState.domainH || 1200;
      // MIC-aware centroid: accumulate displacements from first atom
      const ref = comp[0];
      let sumX = 0,
        maxY = -Infinity;
      comp.forEach((a) => {
        const dx = a.x - ref.x;
        const dy = a.y - ref.y;
        const mx = dx - dw * Math.round(dx / dw);
        const my = dy - dh * Math.round(dy / dh);
        sumX += mx;
        const wy = (((ref.y + my) % dh) + dh) % dh;
        if (wy > maxY) maxY = wy;
      });
      const cx = (((ref.x + sumX / comp.length) % dw) + dw) % dw;
      clusters.push({
        atoms: comp,
        atomIds: comp.map((a) => a.id),
        cx,
        bottomY: maxY,
        info: classifyCluster(asDrawn(comp)), // named by composition Z once transmuted (task 1.14)
      });
    }
  }
  SimState.detectedClusters = clusters;
  return clusters;
}
