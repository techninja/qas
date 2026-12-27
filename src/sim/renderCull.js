/**
 * Locality culling and level of detail for the snapshot renderer (pure).
 *
 * Each atom is placed at its minimum-image position relative to the focus
 * point (so a focus near a box face shows the neighbours across the
 * periodic boundary), then classified by its distance d from the focus
 * against the locality radius R:
 *   d ≤ bands[0]·R → FULL (labels, dashes, glow)
 *   d ≤ bands[1]·R → MID  (no labels, no Transition_Pair dashes)
 *   d ≤ R          → FAR  (drawn as points)
 *   d > R          → SKIP (not drawn)
 * R = Infinity keeps every atom at FULL.
 * @module sim/renderCull
 */

export const LOD = Object.freeze({ FULL: 0, MID: 1, FAR: 2, SKIP: 3 });
export const DEFAULT_BANDS = Object.freeze([0.55, 0.8]);

/** Minimum-image displacement for period L (L ≤ 0 or non-finite: no wrap). */
export function mic(d, L) {
  return L > 0 && Number.isFinite(L) ? d - L * Math.round(d / L) : d;
}

/**
 * @param {ArrayLike<number>} pos  Positions, 3 per atom (pm).
 * @param {number} n  Atom count.
 * @param {object} o
 * @param {number[]} o.center  Focus [x, y, z] (pm).
 * @param {number[]} o.box  Periodic box [W, H, D] (pm); 0 on an axis = no wrap.
 * @param {number} [o.radius]  Locality radius R (pm), default Infinity.
 * @param {readonly number[]} [o.bands]  FULL and MID band edges as fractions of R.
 * @returns {{ lod: Uint8Array, wrapped: Float64Array, dist: Float64Array, counts: number[] }}
 *   `wrapped` is focus + minimum-image(p − focus); `counts` per LOD class.
 */
export function cullAtoms(pos, n, o) {
  const [cx, cy, cz] = o.center;
  const [W, H, D] = o.box;
  const R = o.radius ?? Infinity;
  const [b0, b1] = o.bands ?? DEFAULT_BANDS;
  const lod = new Uint8Array(n);
  const wrapped = new Float64Array(n * 3);
  const dist = new Float64Array(n);
  const counts = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const dx = mic(pos[i * 3] - cx, W);
    const dy = mic(pos[i * 3 + 1] - cy, H);
    const dz = mic(pos[i * 3 + 2] - cz, D);
    wrapped[i * 3] = cx + dx;
    wrapped[i * 3 + 1] = cy + dy;
    wrapped[i * 3 + 2] = cz + dz;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    dist[i] = d;
    const k = !Number.isFinite(R)
      ? LOD.FULL
      : d <= b0 * R
        ? LOD.FULL
        : d <= b1 * R
          ? LOD.MID
          : d <= R
            ? LOD.FAR
            : LOD.SKIP;
    lod[i] = k;
    counts[k]++;
  }
  return { lod, wrapped, dist, counts };
}
