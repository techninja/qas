/**
 * The Radiation Tools' canvas overlay (subatomic-expansion task 3.13; Req
 * 17.4, 17.5; design Component 10): the placed sources, the beam aim in
 * progress, and the Geiger_Counter's detector with its reading, all in the
 * Radiation tint and projected through the drawn view like the atoms.
 *
 * - A source: a 7 px dark disc ringed in the tint with its kind's glyph; a
 *   beam source adds an 18 px arrow along its direction; for 300 ms after an
 *   emission a ring grows from it, so a source shows it emits even when its
 *   MeV particles finish within their birth frame (task 3.27). A scene's own
 *   nucleon source (`Ignition::Beam`, task 3.33, `sceneBeam.js`) draws the
 *   same way, its ring at each of the kernel's bursts.
 * - The beam aim: a dashed arrow from the press point to the finger.
 * - The detector: its disc (the cylinder seen end on), dashed, with a faint
 *   fill, and its reading beside it: the count rate per second at 1× and
 *   the count since it was placed, over "ideal counter · illustrative" with
 *   the scene's Decay_Clock when it is not 1 (task 3.16).
 * While the scene has the Subatomic_Layer off they draw at 40 %. Nothing
 * here sends a Command.
 * @module sim/rendererRadiation
 */
import SimState from '#store/SimState.js';
import { mic } from '#sim/renderCull.js';
import { sourceKind } from '#sim/radiationSources.js';
import { subatomicOn } from '#sim/wasmBridgeComp.js';
import { contextOf } from '#utils/toolbarContexts.js';
import { sourceAim, sources } from '#pages/sandbox/sandboxFieldRadiationSource.js';
import { geiger, geigerReading } from '#pages/sandbox/sandboxFieldRadiationGeiger.js';
import { sceneBeamSource } from '#sim/sceneBeam.js';
import { clockNote, decayScale } from '#sim/decayClock.js';

/** The Radiation tint. */
const TINT = contextOf('source')?.tint ?? '#facc15';
/** The dark glass under the markers and labels. */
const GLASS = 'rgb(2 6 23 / 85%)';
/** ms an emission ring grows. */
const PULSE_MS = 300;

/** Canvas px and perspective scale of the box point `p`, wrapped about the view centre. */
function screenOf(/** @type {any} */ view, /** @type {{ x: number, y: number, z: number }} */ p) {
  const [W, H, D] = view.box;
  const c = view.center ?? view.focus;
  const z = D > 0 ? c[2] + mic(p.z - c[2], D) : 0;
  return view.project(c[0] + mic(p.x - c[0], W), c[1] + mic(p.y - c[1], H), z);
}

/** An arrow from (x, y) along the unit (ux, uy), `len` px long. */
function arrow(/** @type {CanvasRenderingContext2D} */ ctx, x, y, ux, uy, len) {
  const [tx, ty] = [x + ux * len, y + uy * len];
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(tx, ty);
  ctx.moveTo(tx - 6 * ux + 4 * uy, ty - 6 * uy - 4 * ux);
  ctx.lineTo(tx, ty);
  ctx.lineTo(tx - 6 * ux - 4 * uy, ty - 6 * uy + 4 * ux);
  ctx.stroke();
}

/** One placed source. @param {CanvasRenderingContext2D} ctx */
function drawSource(ctx, view, s, now) {
  const [x, y] = screenOf(view, s);
  const t = (now - s.at) / PULSE_MS;
  if (s.at > 0 && t >= 0 && t < 1) {
    ctx.save();
    ctx.globalAlpha *= 1 - t;
    ctx.beginPath();
    ctx.arc(x, y, 8 + 16 * t, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.restore();
  }
  if (s.dir) arrow(ctx, x + s.dir[0] * 8, y + s.dir[1] * 8, s.dir[0], s.dir[1], 18);
  ctx.beginPath();
  ctx.arc(x, y, 7, 0, 2 * Math.PI);
  ctx.fillStyle = GLASS;
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = TINT;
  ctx.fillText(sourceKind(s.kind)?.glyph ?? '?', x, y + 0.5);
}

/** The detector and its reading. @param {CanvasRenderingContext2D} ctx */
function drawGeiger(ctx, view, det) {
  const [x, y, s] = screenOf(view, det);
  const r = det.r * view.scale * s;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.save();
  ctx.globalAlpha *= 0.08;
  ctx.fillStyle = TINT;
  ctx.fill();
  ctx.restore();
  ctx.stroke();
  ctx.setLineDash([]);
  const { rate, total } = geigerReading(SimState.simFrame ?? 0);
  const text = `${rate < 10 ? rate.toFixed(1) : Math.round(rate)} /s · ${total}`;
  ctx.font = '600 12px system-ui, sans-serif';
  const w = ctx.measureText(text).width + 10;
  const [lx, ly] = [x + r * 0.71 + 4, y - r * 0.71 - 18];
  ctx.fillStyle = GLASS;
  ctx.fillRect(lx, ly, w, 18);
  ctx.fillStyle = TINT;
  ctx.textAlign = 'left';
  ctx.fillText(text, lx + 5, ly + 9.5);
  // Under it the Illustrative_Marker: an ideal counter, and the Decay_Clock (task 3.16).
  const note = `ideal counter${clockNote(decayScale())} · illustrative`;
  ctx.font = '10px system-ui, sans-serif';
  ctx.fillStyle = GLASS;
  ctx.fillRect(lx, ly + 18, ctx.measureText(note).width + 10, 14);
  ctx.fillStyle = 'rgb(203 213 225 / 85%)';
  ctx.fillText(note, lx + 5, ly + 25.5);
}

/**
 * Draw the sources, the beam aim, and the detector.
 * @param {CanvasRenderingContext2D} ctx @param {{ view: any }} g  the renderer's frame geometry
 */
export function drawRadiationTools(ctx, g) {
  const [list, det, aim] = [sources(), geiger(), sourceAim()];
  // The scene's own source (task 3.33): drawn as a placed one, its ring at each burst.
  const beam = sceneBeamSource(SimState.activeExperimentSpec?.ignition, SimState.simFrame ?? 0);
  if (!list.length && !det && !aim && !beam) return;
  ctx.save();
  ctx.globalAlpha = subatomicOn() ? 1 : 0.4;
  ctx.strokeStyle = TINT;
  ctx.lineWidth = 1.5;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 10px system-ui, sans-serif';
  const now = performance.now();
  for (const s of list) drawSource(ctx, g.view, s, now);
  if (beam) drawSource(ctx, g.view, { ...beam, at: now - (beam.since * 1000) / 60 }, now);
  if (aim) {
    const [dx, dy] = [aim.p.x - aim.p0.x, aim.p.y - aim.p0.y];
    const len = Math.hypot(dx, dy);
    ctx.setLineDash([4, 3]);
    if (len > 1) arrow(ctx, aim.p0.x, aim.p0.y, dx / len, dy / len, len);
    ctx.setLineDash([]);
  }
  if (det) drawGeiger(ctx, g.view, det);
  ctx.restore();
}
