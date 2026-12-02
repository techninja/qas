/**
 * Main simulation canvas renderer — grid, bonds, atoms, labels.
 *
 * Passes live in their own modules: frame and grid (`rendererFrame.js`),
 * bonds (`rendererBonds.js`), atoms (`rendererAtomPass.js`), the Selection
 * hull and rings (`rendererSelection.js`), molecule labels
 * (`rendererLabels.js`), Trap Tethers (`rendererTrap.js`) and the aim overlay
 * (`rendererAim.js`).
 * @module sim/renderer
 */

import SimState from '#store/SimState.js';
import { drawPhaseEffects, drawWavefronts } from '#sim/rendererEffects.js';
import { drawSelection } from '#sim/rendererSelection.js';
import { drawTransitions } from '#sim/rendererTransition.js';
import { wasmTransitionFrame, wasmSlotToId } from '#sim/wasmBridge.js';
import { buildView, LOD } from '#sim/renderView.js';
import { drawFrame, drawGrid } from '#sim/rendererFrame.js';
import { bondGeometry, drawBonds, strokeLine } from '#sim/rendererBonds.js';
import { drawAtomPass } from '#sim/rendererAtomPass.js';
import { drawMoleculeLabels } from '#sim/rendererLabels.js';
import { drawAimArrow } from '#sim/rendererAim.js';
import { drawTraps } from '#sim/rendererTrap.js';
import { refreshMoleculeSelection } from '#pages/sandbox/sandboxEventsField.js';

/**
 * Draw the newest mirrored snapshot. View atoms (renderView.js) replace
 * SimState.atoms for the duration of the draw, so overlays and labels see the
 * projected, culled set; the sim state itself is never touched.
 */
export function renderSimulation() {
  const canvas = document.getElementById('simCanvas');
  if (!canvas) return;
  const worldAtoms = SimState.atoms;
  const view = buildView(canvas);
  SimState.atoms = view.atoms;
  try {
    drawScene(canvas, view, new Map(worldAtoms.map((a) => [a.id, a])));
  } finally {
    SimState.atoms = worldAtoms;
  }
}

/**
 * Drawn-size factor of atoms and their halos at Camera zoom `zoom`: atoms
 * grow with the zoom and shrink with it down to half size, so they stay
 * visible when zoomed out. 1 at zoom 1.
 * @param {number} zoom
 */
export const atomScale = (zoom) => Math.max(0.5, zoom);

/**
 * Per-frame geometry shared by the passes, from the view's Camera transform:
 * `ppm` is the drawn px per pm (`SimState.pxPerPm` × zoom, `view.scale`) and
 * offX/offY the screen origin of the "screen pm" frame (`renderView.js`).
 * `k` scales atom sizes with the zoom (`atomScale`).
 */
function frameGeometry(canvas, view, worldById) {
  const w = canvas.width,
    h = canvas.height;
  const [dw, dh] = view.box;
  const { scale: ppm, offX, offY } = view;
  // Domain-aware coordinate helpers (include centering offset)
  const sxd = (pm) => pm * ppm + offX;
  const syd = (pm) => pm * ppm + offY;
  const k = atomScale(view.zoom);
  return { view, worldById, full: view.full, w, h, dw, dh, ppm, offX, offY, sxd, syd, k };
}

function drawScene(canvas, view, worldById) {
  const ctx = canvas.getContext('2d');
  const g = frameGeometry(canvas, view, worldById);
  const { w, h, dw, dh, ppm, offX, offY, sxd, syd, full, k } = g;
  ctx.clearRect(0, 0, w, h);
  refreshMoleculeSelection();
  if (!full) drawFrame(ctx, view);
  drawGrid(ctx, full, offX, offY, dw * ppm, dh * ppm);

  const geo = bondGeometry(g);
  drawBonds(ctx, g, geo);
  drawAtomPass(ctx, g);

  // Transition_Pairs: dashed, opacity by BO between OFF and ON (Req 16.1).
  // Full-detail atoms only (the mid LOD band drops dashes). Drawn over the
  // atoms: at BO 0.25–0.55 the pair is ~1–1.5 r0 apart, which at the default
  // zoom is shorter than the two atom discs, so a line drawn under them is
  // hidden (24.9: 0 of 6 dashes visible in knallgas_3d frame 31).
  drawTransitions(
    ctx,
    wasmTransitionFrame(),
    (slot) => {
      const v = view.byId.get(wasmSlotToId(slot));
      return v && v._lod === LOD.FULL ? v : undefined;
    },
    (a, b) => {
      const [dx, dy] = geo.partnerDelta(a, b, worldById.get(b.id));
      geo.bondSeg(ctx, sxd(a.x), syd(a.y), dx, dy, strokeLine(ctx));
    },
  );

  drawSelection(ctx, g); // the hull, the marked atom, or the single atom (Req 5.7, 5.8)
  drawPhaseEffects(ctx, sxd, syd);
  if (SimState.showMolLabels) drawMoleculeLabels(ctx, h, sxd, syd);
  drawWavefronts(ctx);
  drawTraps(ctx, g); // Tethers, field hints, readouts: over the atoms and labels, under the aim
  drawAimArrow(ctx);
}
