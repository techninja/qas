/**
 * Atom pass of the canvas renderer: PBC ghost tiles, depth-sorted atoms and
 * depth fog (split from renderer.js).
 * @module sim/rendererAtomPass
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { drawAtom } from '#sim/rendererAtoms.js';
import { LOD } from '#sim/renderView.js';
import { drawPoint } from '#sim/rendererFrame.js';

/**
 * Draw the view atoms back to front.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ full: boolean, w: number, h: number, dw: number, dh: number,
 *           sxd: (pm: number) => number, syd: (pm: number) => number }} g
 */
export function drawAtomPass(ctx, g) {
  const { full, w, h, dw, dh, sxd, syd } = g;
  // Depth-sort atoms by z (descending = back to front, z>0 is toward viewer)
  const sortedAtoms = [...SimState.atoms].sort((a, b) => (a.z ?? 0) - (b.z ?? 0));

  // Ghost atoms: render each atom in all 8 neighboring PBC tiles that
  // overlap the visible canvas. This correctly handles edges and corners
  // without any threshold logic — if the ghost tile is on screen, draw it.
  for (const atom of full ? sortedAtoms : []) {
    for (let tx = -1; tx <= 1; tx++) {
      for (let ty = -1; ty <= 1; ty++) {
        if (tx === 0 && ty === 0) continue; // primary copy drawn below
        const gx = sxd(atom.x + tx * dw);
        const gy = syd(atom.y + ty * dh);
        // Skip if entirely off-screen
        if (gx < -60 || gx > w + 60 || gy < -60 || gy > h + 60) continue;
        ctx.globalAlpha = 0.28;
        drawAtom(ctx, atom, gx, gy, atom.z ?? 0);
        ctx.globalAlpha = 1.0;
      }
    }
  }

  for (const atom of sortedAtoms) {
    if (atom._lod === LOD.FAR) drawPoint(ctx, atom, sxd(atom.x), syd(atom.y));
    else drawAtom(ctx, atom, sxd(atom.x), syd(atom.y), atom.z ?? 0);
  }

  // Depth fog: faint dark disc over atoms well behind the viewing plane (z < -60pm)
  // Reinforces the depth sort visually without obscuring atom labels
  for (const atom of sortedAtoms) {
    const z = atom.z ?? 0;
    if (z >= -60 || atom._lod === LOD.FAR) continue;
    const fogAlpha = Math.min(0.38, (-z - 60) * 0.0008);
    const cr = (ELEMENTS[atom.symbol]?.covRadius ?? 40) * 0.56 * Math.max(0.45, 1 + z * 0.0028);
    ctx.globalAlpha = fogAlpha;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(sxd(atom.x), syd(atom.y), cr * 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1.0;
  }
}
