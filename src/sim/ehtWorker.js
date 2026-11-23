/**
 * EHT worker: runs `solveEHT` off the main thread for the cluster the page
 * sends (≤ 8 atoms), so the solver never blocks rendering or stepping.
 *
 * In:  `{ id, atoms: [{id, symbol, x, y, z}] }`
 * Out: `{ id, density, coeffs, bondOrders: [key, W][], atomIds }`
 * @module sim/ehtWorker
 */
import { solveEHT } from './ehtSolver.js';

self.addEventListener('message', (e) => {
  const { id, atoms } = e.data ?? {};
  try {
    const r = solveEHT(atoms);
    self.postMessage({
      id,
      density: r.density,
      coeffs: r.coeffs,
      bondOrders: [...r.bondOrders],
      atomIds: r.atomIds,
    });
  } catch (err) {
    self.postMessage({ id, error: String(err?.message ?? err) });
  }
});
