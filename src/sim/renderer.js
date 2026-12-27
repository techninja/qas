/**
 * Main simulation canvas renderer — grid, bonds, atoms, labels.
 *
 * Passes live in their own modules: the box boundary and grid
 * (`rendererFrame.js`), bonds (`rendererBonds.js`, their wrap-edge ghost
 * copies `rendererBondWrap.js`), atoms and their Periodic_Ghosts
 * (`rendererAtomPass.js`, faded and culled by `renderGhost.js`), the optional
 * Size_Reference rings (`rendererSizeRing.js`), over the clouds the
 * Nucleus_Markers, axis hints and laid-out labels (`rendererCloudLabels.js`),
 * the Selection hull and rings (`rendererSelection.js`), molecule labels
 * (`rendererLabels.js`), the 3D Orientation_Gizmo (`rendererGizmo.js`), the
 * Scale_Bar (`renderScaleBar.js`), Trap Tethers (`rendererTrap.js`) and the
 * aim overlay (`rendererAim.js`); the Ionisation_Tracks (`rendererTracks.js`;
 * alone with the box in the Cloud_Chamber_View, under the overlays), the
 * Radiation_Particle sprites (`rendererParticles.js`), the scene's
 * Emitter_Markers (`rendererEmitter.js`) and the Radiation Tools.
 * @module sim/renderer
 */

import SimState from '#store/SimState.js';
import { drawPhaseEffects, drawWavefronts } from '#sim/rendererEffects.js';
import { drawSelection } from '#sim/rendererSelection.js';
import { drawTransitions } from '#sim/rendererTransition.js';
import { wasmTransitionFrame, wasmSlotToId } from '#sim/wasmBridge.js';
import { buildView, LOD } from '#sim/renderView.js';
import { drawAdaptiveGrid, drawBoxBoundary } from '#sim/rendererFrame.js';
import { drawScaleBar } from '#sim/renderScaleBar.js';
import { drawBonds } from '#sim/rendererBonds.js';
import { bondGeometry, strokeLine } from '#sim/rendererBondWrap.js';
import { drawAtomPass } from '#sim/rendererAtomPass.js';
import { drawSizeRings } from '#sim/rendererSizeRing.js';
import { drawMoleculeLabels, moleculePills } from '#sim/rendererLabels.js';
import { drawCloudOverlay } from '#sim/rendererCloudLabels.js';
import { clearGizmo, drawGizmo } from '#sim/rendererGizmo.js';
import { drawAimArrow } from '#sim/rendererAim.js';
import { drawTraps } from '#sim/rendererTrap.js';
import { drawParticles } from '#sim/rendererParticles.js';
import { chamberView, drawChamber, drawTracks } from '#sim/rendererTracks.js';
import { drawRadiationTools } from '#sim/rendererRadiation.js';
import { drawEmitters } from '#sim/rendererEmitter.js';
import { splatClouds } from '#sim/splat/splatChoice.js';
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

/** The overlays over every view: gizmo, Scale_Bar, Emitter_Markers, Radiation Tools, Tethers, aim. */
function drawOverlays(ctx, g) {
  const { view, w, h } = g;
  // The Orientation_Gizmo, in the 3D view only (Req 31.18).
  if (view.persp) drawGizmo(ctx, g);
  else clearGizmo();
  drawScaleBar(ctx, view, w, h); // bottom-left corner ruler, right of the 3D gizmo (Req 35.4)
  drawEmitters(ctx, g); // the scene's beam and Light_Source, whatever the layer (task 15.11)
  drawRadiationTools(ctx, g); // the sources, a beam aim, the Geiger_Counter (task 3.13)
  drawTraps(ctx, g); // Tethers, field hints, readouts: over the atoms and labels, under the aim
  drawAimArrow(ctx);
}

function drawScene(canvas, view, worldById) {
  const ctx = canvas.getContext('2d');
  const g = frameGeometry(canvas, view, worldById);
  const { w, h, sxd, syd } = g;
  const clouds = splatClouds();
  ctx.clearRect(0, 0, w, h);
  refreshMoleculeSelection();
  if (chamberView()) return void (drawChamber(ctx, g), drawOverlays(ctx, g)); // Req 34.9
  drawAdaptiveGrid(ctx, view, w, h); // world-anchored, at the Focal_Slab depth in 3D (Req 35)
  drawBoxBoundary(ctx, view, 'back'); // the 3D far edges, the locality circle (Req 36.1)

  const geo = bondGeometry(g);
  drawBonds(ctx, g, geo);
  drawAtomPass(ctx, g);
  drawBoxBoundary(ctx, view, 'front'); // the box outline (the near face in 3D), over the atoms
  drawTracks(ctx, g); // fading Ionisation_Tracks behind the sprites (subatomic task 3.28)
  drawParticles(ctx, g); // Radiation_Particle sprites, layer on only (subatomic task 3.13)
  if (SimState.showSizeRings) drawSizeRings(ctx, g); // the Size_Reference, off by default (Req 31.10)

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

  // Over the clouds: the axis hints, Nucleus_Markers and the laid-out labels, clear of the
  // molecule names drawn later (task 23.4, Req 31.15–31.17, 31.19).
  const pills = clouds && SimState.showMolLabels ? moleculePills(ctx, h, sxd, syd) : null;
  if (clouds) drawCloudOverlay(ctx, g, pills ?? []);
  drawSelection(ctx, g); // the hull, the marked atom, or the single atom (Req 5.7, 5.8)
  drawPhaseEffects(ctx, sxd, syd);
  if (SimState.showMolLabels) drawMoleculeLabels(ctx, h, sxd, syd, pills);
  drawWavefronts(ctx);
  drawOverlays(ctx, g);
}
