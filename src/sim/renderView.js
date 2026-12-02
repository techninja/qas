/**
 * View over the mirrored snapshot: projection (2D orthographic or 3D
 * perspective), locality culling with minimum-image wrapping and LOD
 * (`renderCull.js`), and the inverse mapping used by picking and drag.
 *
 * `buildView()` returns view atoms whose x/y are "screen pm": the renderer's
 * orthographic formula `x·scale + offX` maps them to the projected screen
 * point, so the existing draw code (bonds, overlays, labels) works unchanged
 * in both projections and under any Camera. View atoms inherit every other
 * field from the SimState atom through the prototype chain.
 *
 * Projection, unprojection and the Camera (zoom, pan) are the shared
 * transform of `renderTransform.js`, so drawing, picking (`renderPick.js`)
 * and trap targets agree; `scale` = ppm·zoom is the drawn px per pm. At
 * zoom 1 and pan 0 the view is bit-for-bit the pre-Camera one.
 *
 * SimState.view: { mode: 'ortho'|'persp', locality: number (fraction of the
 * box half-diagonal; ≥ 1 = whole box, no culling), zoom?, panX?, panY? (pm) }.
 * @module sim/renderView
 */
import SimState from '#store/SimState.js';
import { cullAtoms, mic, LOD } from '#sim/renderCull.js';
import { setLastView } from '#sim/renderPick.js';
import { screenToWorld, viewTransform, worldToScreen } from '#sim/renderTransform.js';

export { LOD };
export { lastView, pickAtom, screenCoM, dragTarget } from '#sim/renderPick.js';

/** @returns {{ mode: 'ortho'|'persp', locality: number, zoom?: number, panX?: number, panY?: number }} */
export function viewSettings() {
  if (!SimState.view) SimState.view = { mode: 'ortho', locality: 1 };
  return SimState.view;
}

/**
 * @param {{width: number, height: number}} canvas
 */
export function buildView(canvas) {
  const vs = viewSettings();
  const cw = canvas.width,
    ch = canvas.height;
  const W = SimState.domainW || 2000,
    H = SimState.domainH || 1200,
    D = SimState.domainDepth || 0;
  const ppm = SimState.pxPerPm;
  const halfDiag = 0.5 * Math.hypot(W, H, D);
  const local = vs.locality < 1;
  const sel = local ? SimState.atoms.find((a) => a.id === SimState.selectedAtomId) : null;
  const focus = sel ? [sel.x, sel.y, sel.z ?? 0] : [W / 2, H / 2, 0];
  const radius = local ? Math.max(50, vs.locality * halfDiag) : Infinity;
  const persp = vs.mode === 'persp';
  const xf = viewTransform(canvas, { ppm, box: [W, H, D], focus, persp }, vs);
  /** Drawn px per pm at the focal plane. */
  const scale = ppm * xf.zoom;
  // The box-centred origin of the "screen pm" frame, moved by the pan.
  const offX = (cw - (W + 2 * xf.panX) * scale) * 0.5,
    offY = (ch - (H + 2 * xf.panY) * scale) * 0.5;
  const zCueScale = D > 600 ? 300 / (D / 2) : 1;

  /** World (wrapped) → screen px and the perspective scale. */
  const project = (x, y, z) => worldToScreen(xf, x, y, z);
  /** Screen px → world x, y at depth z, wrapped into the box. */
  const unproject = (sx, sy, z = focus[2]) => screenToWorld(xf, sx, sy, z);
  /** Screen px → "screen pm" (the renderer's ortho coordinates). */
  const toPm = (sx, sy) => [(sx - offX) / scale, (sy - offY) / scale];

  const atoms = SimState.atoms;
  const n = atoms.length;
  const pos = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = atoms[i].x;
    pos[i * 3 + 1] = atoms[i].y;
    pos[i * 3 + 2] = atoms[i].z ?? 0;
  }
  const cull = cullAtoms(pos, n, { center: focus, box: [W, H, D], radius });
  /** @type {any[]} */
  const viewAtoms = [];
  /** @type {Map<number, any>} */
  const byId = new Map();
  const margin = 60 * Math.max(1, xf.zoom);
  for (let i = 0; i < n; i++) {
    if (cull.lod[i] === LOD.SKIP) continue;
    const wx = cull.wrapped[i * 3],
      wy = cull.wrapped[i * 3 + 1],
      wz = cull.wrapped[i * 3 + 2];
    const [sx, sy, s] = project(wx, wy, wz);
    // View culling: off-canvas atoms are not drawn (ghost copies are handled by the renderer).
    const off = sx < -margin || sx > cw + margin || sy < -margin || sy > ch + margin;
    if (off && (local || persp)) continue;
    const [px, py] = toPm(sx, sy);
    const v = Object.create(atoms[i]);
    v.x = px;
    v.y = py;
    v.z = (wz - focus[2]) * zCueScale;
    v._wx = wx;
    v._wy = wy;
    v._wz = wz;
    v._s = s;
    v._lod = cull.lod[i];
    v._sx = sx;
    v._sy = sy;
    viewAtoms.push(v);
    byId.set(atoms[i].id, v);
  }
  /**
   * Screen-pm end point of a bond from view atom `a` to atom `b`, through
   * the minimum image (b may be culled or across the boundary).
   */
  const partnerPm = (a, b) => {
    const bx = a._wx + mic((b.x ?? 0) - a._wx, W);
    const by = a._wy + mic((b.y ?? 0) - a._wy, H);
    const bz = a._wz + mic((b.z ?? 0) - a._wz, D);
    const [sx, sy] = project(bx, by, bz);
    return toPm(sx, sy);
  };
  const view = {
    mode: vs.mode,
    persp,
    local,
    full: !local && !persp,
    focus,
    radius,
    box: [W, H, D],
    ppm,
    zoom: xf.zoom,
    scale,
    xf,
    offX,
    offY,
    atoms: viewAtoms,
    byId,
    counts: cull.counts,
    project,
    unproject,
    partnerPm,
  };
  setLastView(view);
  return view;
}
