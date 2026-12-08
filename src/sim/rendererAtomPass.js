/**
 * Atom pass of the canvas renderer: the Periodic_Ghosts, faded and culled
 * to the Ghost_Margin (renderGhost.js, task 28.3), depth-sorted atoms and
 * depth fog (split from renderer.js). While the Splat_Renderer draws an
 * atom's cloud (`cloudAtom`, task 21.5, Req 30.25) the cloud is its body:
 * it draws its text only (rendererAtoms.js), and its far-LOD dot, fog disc
 * and PBC ghost copies (the clouds have none) are left out. On the
 * Canvas_LOD path (task 31.3, Req 41.7) the other atoms draw the plain glow
 * with their ghosts, faded and culled as without clouds. `lastAtomPass()` is
 * what the last frame drew, for tests and tools.
 * @module sim/rendererAtomPass
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { drawAtom } from '#sim/rendererAtoms.js';
import { LOD } from '#sim/renderView.js';
import { drawPoint } from '#sim/rendererFrame.js';
import { cloudAtom, splatCloudSet, splatClouds } from '#sim/splat/splatChoice.js';
import { GHOST_ALPHA_MIN, ghostAlphaAt, ghostMargin, ghostTiles } from '#sim/renderGhost.js';

/**
 * Atoms by what the last pass drew for them (ghost copies apart): `body` the
 * core disc and outline, `symbol` the text only, `defocused` an out-of-focus
 * disc, `point` a far-LOD dot, `none` nothing; plus the ghost copies, the
 * ghost tiles visited (those whose Ghost_Margin band reaches the canvas) and
 * the fog discs drawn, and whether the clouds were drawn.
 * @typedef {{ clouds: boolean, body: number, symbol: number, defocused: number, point: number,
 *   none: number, ghosts: number, ghostTiles: number, fog: number }} AtomPassDrawn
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
  ghostTiles: 0,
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
  const pad = 60 * k; // a ghost centred this far off the canvas can still reach onto it
  // Depth-sort atoms by z (descending = back to front, z>0 is toward viewer)
  const sortedAtoms = [...SimState.atoms].sort((a, b) => (a.z ?? 0) - (b.z ?? 0));

  // Periodic_Ghosts (task 28.3, Req 36.2, 36.3): copies in the neighbour PBC tiles,
  // only within the Ghost_Margin outside the drawn box and faded to nothing at it;
  // a tile whose margin band misses the canvas is skipped whole (renderGhost.js).
  // Not of a cloud: the Splat_Renderer draws no ghost clouds, so a ghost would be
  // a lone symbol; on the Canvas_LOD path the glow atoms keep theirs (Req 41.7).
  const box = { x: sxd(0), y: syd(0), w: sxd(dw) - sxd(0), h: syd(dh) - syd(0) };
  const margin = ghostMargin(box);
  const glow = !clouds || splatCloudSet() !== null; // some atoms draw the plain glow
  const tiles = full && glow ? ghostTiles(box, margin, { x: 0, y: 0, w, h }, pad) : [];
  tally.ghostTiles = tiles.length;
  for (const atom of tiles.length ? sortedAtoms : []) {
    if (cloudAtom(atom.id)) continue;
    for (const { tx, ty } of tiles) {
      const gx = sxd(atom.x + tx * dw);
      const gy = syd(atom.y + ty * dh);
      if (gx < -pad || gx > w + pad || gy < -pad || gy > h + pad) continue;
      const alpha = ghostAlphaAt(gx, gy, box, margin);
      if (alpha < GHOST_ALPHA_MIN) continue; // past the margin: nothing to draw
      drawAtom(ctx, atom, gx, gy, atom.z ?? 0, k, alpha);
      ctx.globalAlpha = 1.0;
      tally.ghosts++;
    }
  }

  for (const atom of sortedAtoms) {
    if (atom._lod !== LOD.FAR)
      tally[drawAtom(ctx, atom, sxd(atom.x), syd(atom.y), atom.z ?? 0, k)]++;
    else if (cloudAtom(atom.id)) tally.none++;
    else {
      drawPoint(ctx, atom, sxd(atom.x), syd(atom.y));
      tally.point++;
    }
  }

  // Depth fog: faint dark disc over atoms well behind the viewing plane (z < -60pm)
  // Reinforces the depth sort visually without obscuring atom labels
  for (const atom of glow ? sortedAtoms : []) {
    const z = atom.z ?? 0;
    if (z >= -60 || atom._lod === LOD.FAR || atom._blur > 0) continue; // out of focus: already soft
    if (cloudAtom(atom.id)) continue;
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
