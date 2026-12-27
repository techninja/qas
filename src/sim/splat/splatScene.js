/**
 * Snapshot geometry for the Splat_Renderer's instances (pure): per atom the
 * minimum-image position about the view's locality centre (`view.center`,
 * renderLocality.js; the Camera transform's focus when absent), as
 * `cullAtoms` does; the element and the partial charge; the bond neighbour
 * lists; and the Camera placement of a point (renderTransform.js
 * `worldToScreen`), culled by the locality radius about that centre and by
 * the canvas; and whether an atom draws (`drawn`): every atom, or on the
 * Canvas_LOD path (task 31.3) the cloud set's atoms only (`view.only`).
 * The others stay in the scene, so the bond graph, and with it every drawn
 * atom's frame, hybrids and bond orders, is that of the whole Snapshot.
 * @module sim/splat/splatScene
 */
import { mic } from '#sim/renderCull.js';
import { worldToScreen } from '#sim/renderTransform.js';
import { ATOM_F, ATOM_STRIDE, BOND_STRIDE, COMP_F, COMP_STRIDE } from '#sim/simProtocolLayout.js';
import { splatElement, splatElementOfZ } from '#sim/splat/splatElements.js';

/** @typedef {[number, number, number]} Vec3 */

/**
 * @param {Pick<import('#sim/simProtocolDecode.js').Snapshot, 'nAtoms' | 'atoms' | 'nBonds' | 'bonds'>} snap
 * @param {{ xf: import('#sim/renderTransform.js').ViewTransform, center?: number[], radius?: number,
 *   only?: ReadonlySet<number> | null }} view  `only`: the atom ids that draw (all without it)
 */
export function sceneOf(snap, view) {
  const { xf } = view;
  const only = view.only ?? null;
  const box = xf.box;
  const F = view.center ?? xf.focus;
  const { nAtoms: n, atoms: A, bonds: B } = snap;
  /** The v2 composition block, or null (a v1 Snapshot, a test fixture). */
  const C = /** @type {any} */ (snap).comp ?? null;
  const radius = view.radius ?? Infinity;
  const P = new Float64Array(3 * n);
  /** @type {Map<number, number>} */
  const index = new Map();
  for (let k = 0; k < n; k++) {
    const o = k * ATOM_STRIDE;
    index.set(A[o + ATOM_F.ID], k);
    for (let c = 0; c < 3; c++) P[3 * k + c] = F[c] + mic(A[o + ATOM_F.X + c] - F[c], box[c]);
  }
  /** @type {number[][]} bond neighbours of each atom */
  const nb = Array.from({ length: n }, () => []);
  for (let b = 0; b < snap.nBonds; b++) {
    const ka = index.get(B[b * BOND_STRIDE]),
      kb = index.get(B[b * BOND_STRIDE + 1]);
    if (ka === undefined || kb === undefined || ka === kb || nb[ka].includes(kb)) continue;
    nb[ka].push(kb);
    nb[kb].push(ka);
  }
  return {
    n,
    nb,
    /** Snapshot id of atom k. @param {number} k */
    id: (k) => A[k * ATOM_STRIDE + ATOM_F.ID],
    /** Whether atom k draws: in `view.only`, or every atom without it. @param {number} k */
    drawn: (k) => !only || only.has(A[k * ATOM_STRIDE + ATOM_F.ID]),
    /**
     * Element of atom k: by its composition Z when the Snapshot carries one
     * (subatomic task 1.14), else by the kernel element index. The two agree
     * for every page element (`composition::derive` sets the index from Z);
     * He–Ne and an Unsupported_Element (on its Ne host index) draw by Z (task 11.10).
     * @param {number} k
     */
    el: (k) =>
      C
        ? splatElementOfZ(C[k * COMP_STRIDE + COMP_F.Z])
        : splatElement(A[k * ATOM_STRIDE + ATOM_F.EL]),
    /** Partial charge of atom k. @param {number} k */
    q: (k) => A[k * ATOM_STRIDE + ATOM_F.Q],
    /** Position of atom k, pm. @param {number} k @returns {Vec3} */
    pos: (k) => [P[3 * k], P[3 * k + 1], P[3 * k + 2]],
    /** Minimum-image offset from atom a to atom b, pm. @param {number} a @param {number} b @returns {Vec3} */
    delta: (a, b) =>
      /** @type {Vec3} */ ([0, 1, 2].map((c) => mic(P[3 * b + c] - P[3 * a + c], box[c]))),
    /**
     * Screen centre (px) and px per pm of point `p`, or null when it is past the
     * locality radius or more than `extent` pm outside the canvas.
     * @param {number[]} p @param {number} extent
     */
    place(p, extent) {
      if (Math.hypot(p[0] - F[0], p[1] - F[1], p[2] - F[2]) > radius) return null;
      const [sx, sy, s] = worldToScreen(xf, p[0], p[1], p[2]);
      const k = xf.ppm * xf.zoom * s,
        m = extent * k;
      return sx < -m || sx > xf.w + m || sy < -m || sy > xf.h + m ? null : { sx, sy, k };
    },
  };
}
