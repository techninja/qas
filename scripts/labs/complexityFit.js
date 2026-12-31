/**
 * Non-negative least squares fit of the Complexity_Estimate coefficients
 * from the measured Ratings_File records.
 *
 * Model (per Renderer_Path p):
 *   R̂_p = r0 + r1·n + r2·n·[clouds on p]
 *   Ŝ   = s0 + s1·n + s2·n·[subatomic] + s3·n·[ewald]
 *
 * Projected gradient NNLS: iterate until convergence or maxIter.
 * No browser, no I/O.
 * @module scripts/labs/complexityFit
 */

/** @param {number[][]} A @param {number[]} b @param {number} maxIter */
function nnls(A, b, maxIter = 2000) {
  const m = A.length;
  const n = A[0].length;
  const x = new Array(n).fill(0);
  const lr = 0.001;
  for (let iter = 0; iter < maxIter; iter++) {
    // gradient = A^T (Ax - b)
    const res = A.map((row, i) => row.reduce((s, v, j) => s + v * x[j], 0) - b[i]);
    const grad = new Array(n).fill(0);
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) grad[j] += A[i][j] * res[i];
    let changed = false;
    for (let j = 0; j < n; j++) {
      const xn = Math.max(0, x[j] - lr * grad[j]);
      if (Math.abs(xn - x[j]) > 1e-9) changed = true;
      x[j] = xn;
    }
    if (!changed) break;
  }
  return x;
}

/**
 * Fit render and sim coefficients from measured records.
 * @param {Array<{ atoms: number, layers: object, paths: object, simFps: number }>} records
 * @returns {{ render: { canvas: number[], 'splat-canvas': number[], webgpu: number[] },
 *             sim: number[], residuals: object }}
 */
export function fitCoefficients(records) {
  const paths = ['canvas', 'splat-canvas', 'webgpu'];
  const render = {};
  for (const path of paths) {
    const rows = records.filter(
      (r) => r.paths[path]?.renderP95Ms !== null && r.paths[path]?.renderP95Ms !== undefined,
    );
    if (rows.length < 2) {
      render[path] = null;
      continue;
    }
    const clouds = path !== 'canvas'; // splat-canvas and webgpu draw clouds
    const A = rows.map((r) => [1, r.atoms, clouds ? r.atoms : 0]);
    const b = rows.map((r) => r.paths[path].renderP95Ms);
    render[path] = nnls(A, b);
  }

  // Sim: Ŝ (ms/frame at max speed) = 1000 / simFps
  const simRows = records.filter((r) => r.simFps > 0);
  const simA = simRows.map((r) => [
    1,
    r.atoms,
    r.atoms * (r.layers?.subatomic ? 1 : 0),
    r.atoms * (r.layers?.ewald ? 1 : 0),
  ]);
  const simB = simRows.map((r) => 1000 / r.simFps);
  const sim = simRows.length >= 2 ? nnls(simA, simB) : [0, 0.001, 0, 0];

  // Residuals
  const residuals = {};
  for (const path of paths) {
    if (!render[path]) continue;
    const rows = records.filter(
      (r) => r.paths[path]?.renderP95Ms !== null && r.paths[path]?.renderP95Ms !== undefined,
    );
    const clouds = path !== 'canvas';
    const errs = rows.map((r) => {
      const pred =
        render[path][0] + render[path][1] * r.atoms + render[path][2] * (clouds ? r.atoms : 0);
      return r.paths[path].renderP95Ms - pred;
    });
    const rms = Math.sqrt(errs.reduce((s, e) => s + e * e, 0) / errs.length);
    residuals[path] = { rms: Math.round(rms * 100) / 100, n: rows.length };
  }
  const simErrs = simRows.map((r, i) => {
    const pred = sim[0] + sim[1] * r.atoms + sim[2] * r.atoms * (r.layers?.subatomic ? 1 : 0);
    return simB[i] - pred;
  });
  const simRms = simRows.length
    ? Math.sqrt(simErrs.reduce((s, e) => s + e * e, 0) / simErrs.length)
    : 0;
  residuals.sim = { rms: Math.round(simRms * 100) / 100, n: simRows.length };

  return { render, sim, residuals };
}
