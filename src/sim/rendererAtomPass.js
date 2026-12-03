/**
 * Atom pass of the canvas renderer: PBC ghost tiles, depth-sorted atoms and
 * depth fog (split from renderer.js). While the Splat_Renderer draws the
 * clouds (`splatClouds`, task 21.5, Req 30.25) the cloud is the atom body:
 * the atoms draw their text only (rendererAtoms.js), and the far-LOD dots,
 * the fog discs and the PBC ghost copies (the clouds have none) are left
 * out. `lastAtomPass()` is what the last frame
 * drew, for tests and tools.
 * @module sim/rendererAtomPass
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { drawAtom } from '#sim/rendererAtoms.js';
import { LOD } from '#sim/renderView.js';
import { drawPoint } from '#sim/rendererFrame.js';
import { splatClouds } from '#sim/splat/splatChoice.js';

/**
 * Atoms by what the last pass drew for them (ghost copies apart): `body` the
 * core disc and outline, `symbol` the text only, `defocused` an out-of-focus
 * disc, `point` a far-LOD dot, `none` nothing; plus the ghost copies and
 * fog discs drawn, and whether the clouds were drawn.
 * @typedef {{ clouds: boolean, body: number, symbol: number, defocused: number, point: number,
 *   none: number, ghosts: number, fog: number }} AtomPassDrawn
 */
/** @returns {AtomPassDrawn} */
const empty = () => ({
  clouds: false,
  body: 0,
  symbol: 0,
  defocused: 0,
  point: 0,
  none: 0,
  ghosts: 0,
  fog: 0,
});
let last = empty();
/** What the last frame's atom pass drew. */
export const lastAtomPass = () => last;

/**
 * Draw the view atoms back to front, sized by the zoom factor `g.k`.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ full: boolean, w: number, h: number, dw: number, dh: number, k?: number,
 *           sxd: (pm: number) => number, syd: (pm: number) => number }} g
 */
export function drawAtomPass(ctx, g) {
  const { full, w, h, dw, dh, sxd, syd, k = 1 } = g;
  const clouds = splatClouds();
  const tally = { ...empty(), clouds };
  const margin = 60 * k;
  // Depth-sort atoms by z (descending = back to front, z>0 is toward viewer)
  const sortedAtoms = [...SimState.atoms].sort((a, b) => (a.z ?? 0) - (b.z ?? 0));

  // Ghost atoms: render each atom in all 8 neighboring PBC tiles that
  // overlap the visible canvas. This correctly handles edges and corners
  // without any threshold logic — if the ghost tile is on screen, draw it.
  // Not over the clouds: the Splat_Renderer draws no ghost clouds, so a ghost
  // would be a lone symbol.
  for (const atom of full && !clouds ? sortedAtoms : []) {
    for (let tx = -1; tx <= 1; tx++) {
      for (let ty = -1; ty <= 1; ty++) {
        if (tx === 0 && ty === 0) continue; // primary copy drawn below
        const gx = sxd(atom.x + tx * dw);
        const gy = syd(atom.y + ty * dh);
        // Skip if entirely off-screen
        if (gx < -margin || gx > w + margin || gy < -margin || gy > h + margin) continue;
        ctx.globalAlpha = 0.28;
        drawAtom(ctx, atom, gx, gy, atom.z ?? 0, k);
        ctx.globalAlpha = 1.0;
        tally.ghosts++;
      }
    }
  }

  for (const atom of sortedAtoms) {
    if (atom._lod !== LOD.FAR)
      tally[drawAtom(ctx, atom, sxd(atom.x), syd(atom.y), atom.z ?? 0, k)]++;
    else if (clouds) tally.none++;
    else {
      drawPoint(ctx, atom, sxd(atom.x), syd(atom.y));
      tally.point++;
    }
  }

  // Depth fog: faint dark disc over atoms well behind the viewing plane (z < -60pm)
  // Reinforces the depth sort visually without obscuring atom labels
  for (const atom of clouds ? [] : sortedAtoms) {
    const z = atom.z ?? 0;
    if (z >= -60 || atom._lod === LOD.FAR || atom._blur > 0) continue; // out of focus: already soft
    const fogAlpha = Math.min(0.38, (-z - 60) * 0.0008);
    const cr = (ELEMENTS[atom.symbol]?.covRadius ?? 40) * 0.56 * Math.max(0.45, 1 + z * 0.0028) * k;
    ctx.globalAlpha = fogAlpha;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(sxd(atom.x), syd(atom.y), cr * 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1.0;
    tally.fog++;
  }
  last = tally;
}
