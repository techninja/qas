/**
 * Atom orientation frames of the Splat_Renderer (pure).
 *
 * A frame [e1, e2, e3] is a right-handed orthonormal basis, its vectors the
 * columns of the rotation R (`frameMatrix`) that turns an atom-frame point p
 * into the world offset R·p = e1·p.x + e2·p.y + e3·p.z, and an atom-frame
 * Gaussian into the world (`toWorld`: mean P + R·μ, covariance R·Σ·Rᵀ). A
 * bonded atom's frame puts z on its first bond and x toward its second; an
 * unbonded atom keeps the identity, the fixed lab frame.
 * @module sim/splat/splatFrame
 */

/** @typedef {[number, number, number]} Vec3 */
/** @typedef {[Vec3, Vec3, Vec3]} Frame */

/** @type {Frame} */
export const IDENTITY = Object.freeze([
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
]);

/** @param {Vec3} a @param {Vec3} b @returns {Vec3} */
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
/** @param {Vec3} v @param {number} s @returns {Vec3} */
const scale = (v, s) => [v[0] * s, v[1] * s, v[2] * s];
/** @param {Vec3} v @returns {Vec3 | null} */
const unit = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-9 ? scale(v, 1 / l) : null;
};

/** A unit vector ⟂ `e3`, in the screen plane when e3 is not along the view axis. @param {Vec3} e3 */
const perpendicular = (e3) => unit([-e3[1], e3[0], 0]) ?? [1, 0, 0];

/**
 * Orthonormal frame with z on `first` (the first bond) and x toward the
 * part of `second` (the second bond, if any) ⟂ to it; identity if `first`
 * is null or zero.
 * @param {Vec3 | null} first @param {Vec3 | null} [second]
 * @returns {Frame}
 */
export function atomFrame(first, second = null) {
  const e3 = first && unit(first);
  if (!e3) return IDENTITY;
  const along = second ? second[0] * e3[0] + second[1] * e3[1] + second[2] * e3[2] : 0;
  const e1 =
    (second && unit(/** @type {Vec3} */ (second.map((c, i) => c - along * e3[i])))) ??
    perpendicular(e3);
  return [e1, cross(e3, e1), e3];
}

/** Row-major rotation of a frame [e1, e2, e3] (its columns): world = R·atom. @param {number[][]} f */
export const frameMatrix = (f) => [
  f[0][0], f[1][0], f[2][0],
  f[0][1], f[1][1], f[2][1],
  f[0][2], f[1][2], f[2][2],
]; // prettier-ignore

const SYM = new Float64Array(9);
const RS = new Float64Array(9);
/** (row, column) of the upper triangle xx, xy, xz, yy, yz, zz. */
const UPPER = [0, 0, 0, 1, 0, 2, 1, 1, 1, 2, 2, 2];

/**
 * World mean `m` = P + R·μ and covariance `c` = R·Σ·Rᵀ (upper triangle) of
 * Gaussian `o` of a flat atom-frame mixture `g` (orbitalMixture.js layout);
 * allocation-free, for the per-frame packing.
 * @param {number[]} R @param {ArrayLike<number>} g @param {number} o @param {number[]} P
 * @param {number[]} m @param {number[]} c
 */
export function toWorld(R, g, o, P, m, c) {
  for (let i = 0; i < 3; i++)
    m[i] = P[i] + R[3 * i] * g[o + 1] + R[3 * i + 1] * g[o + 2] + R[3 * i + 2] * g[o + 3];
  for (let n = 0; n < 6; n++) {
    SYM[3 * UPPER[2 * n] + UPPER[2 * n + 1]] = g[o + 4 + n];
    SYM[3 * UPPER[2 * n + 1] + UPPER[2 * n]] = g[o + 4 + n];
  }
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      RS[3 * i + j] = R[3 * i] * SYM[j] + R[3 * i + 1] * SYM[3 + j] + R[3 * i + 2] * SYM[6 + j];
  for (let n = 0; n < 6; n++) {
    const i = UPPER[2 * n],
      j = UPPER[2 * n + 1];
    c[n] = RS[3 * i] * R[3 * j] + RS[3 * i + 1] * R[3 * j + 1] + RS[3 * i + 2] * R[3 * j + 2];
  }
}
