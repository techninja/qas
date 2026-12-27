/** Parabolic lattice scan fit split from phaseBT43.js. */
/**
 * Least-squares parabola E = c0 + c1·x + c2·x² through (x, E) with x = a − a₀
 * (a₀ the mean a); vertex (a*, E*) when c2 > 0, else null.
 * @param {{ a: number, e: number }[]} pts
 */
export function parabolaVertex(pts) {
  const a0 = pts.reduce((t, p) => t + p.a, 0) / pts.length;
  // Normal equations of the 3-parameter fit.
  const S = [0, 0, 0, 0, 0];
  const T = [0, 0, 0];
  for (const p of pts) {
    const x = p.a - a0;
    for (let k = 0; k < 5; k++) S[k] += x ** k;
    for (let k = 0; k < 3; k++) T[k] += p.e * x ** k;
  }
  const M = [
    [S[0], S[1], S[2]],
    [S[1], S[2], S[3]],
    [S[2], S[3], S[4]],
  ];
  const det3 = (/** @type {number[][]} */ m) =>
    m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
    m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
    m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const d = det3(M);
  if (!(Math.abs(d) > 0)) return null;
  const col = (/** @type {number} */ j) =>
    det3(M.map((row, i) => row.map((v, k) => (k === j ? T[i] : v)))) / d;
  const [c0, c1, c2] = [col(0), col(1), col(2)];
  if (!(c2 > 0)) return null;
  const x = -c1 / (2 * c2);
  return { a: a0 + x, e: c0 + c1 * x + c2 * x * x, curvature: c2 };
}
