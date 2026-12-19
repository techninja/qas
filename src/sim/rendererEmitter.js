/**
 * The Emitter_Markers on the canvas (subatomic-expansion task 15.11; Req
 * 54.1, 54.4; design Component 29, OD32), from `emitterMarker.js`, over the
 * clouds and under the placed Radiation Tools (`rendererRadiation.js`):
 *
 * - A Light_Source: a lamp housing just outside the box's left face, its
 *   window flush with the face at the centre (the world point Photon_Rays
 *   start from, task 15.13), glowing in the photon's Particle_Palette
 *   colour, "hν" inside, three short rays into the box in the band's line
 *   style (dashed outside the visible). Drawn whether the Subatomic_Layer
 *   is on or off (Req 54.4): every photolysis scene loads with it off.
 * - A scene beam: a moderator block about the kernel's origin with the
 *   source's disc, glyph and burst ring (`drawSource`), short spokes all
 *   round for an isotropic beam (a directed one has the disc's arrow). It
 *   follows the Radiation overlay's 40 % with the layer off. A beam the
 *   Scene_Beam_Switch stopped (`sceneBeamOn`, task 15.5) draws its housing
 *   at 45 % with no spokes and no ring; its label keeps its glass, so it
 *   stays readable, with a faded title and a detail ending "· stopped".
 * - The label (`rendererEmitterLabel.js`): the title in the source's colour
 *   over the detail, on dark glass under the housing, kept on the canvas.
 * Nothing here sends a Command.
 * @module sim/rendererEmitter
 */
import SimState from '#store/SimState.js';
import { subatomicOn } from '#sim/wasmBridgeComp.js';
import { emitterMarkers, lightSource } from '#sim/emitterMarker.js';
import { GLASS, TINT, drawSource, screenOf } from '#sim/rendererRadiation.js';
import { LABEL_FONTS, drawLabel, rounded } from '#sim/rendererEmitterLabel.js';
import { sceneBeamOn } from '#pages/sandbox/sandboxFieldBeamControl.js';

/** The lamp housing (px): body size, the window's width, the rays' length and spacing. */
export const LAMP = Object.freeze({ w: 26, h: 52, window: 4, ray: 16, gap: 14 });
/** The beam's moderator block side (px), and its alpha once the beam is stopped. */
export const MODERATOR = Object.freeze({ side: 32, stopped: 0.45 });
const RIM = 'rgb(148 163 184 / 90%)';
/** A stopped beam's title: the Radiation tint (#facc15) at 50 %. */
const FADED = 'rgb(250 204 21 / 50%)';

/** @typedef {import('#sim/rendererEmitterLabel.js').Rect} Rect */
/** @type {{ type: string, label: string, anchor: number[], body: Rect, labelRect: Rect, alpha: number, on: boolean }[]} */
let last = [];
/** The markers of the last draw (their anchor, housing and label rects), for tests. */
export const lastEmitters = () => last;

/** The loaded scene's ignition and box [W, H, D] pm. */
const loaded = () => [
  SimState.currentIgnition ?? SimState.activeExperimentSpec?.ignition ?? null,
  [SimState.domainW || 2000, SimState.domainH || 1200, SimState.domainDepth || 0],
];
/**
 * The loaded scene's Light_Source (world pm, photon energy, label), or null:
 * `lightSource` of `emitterMarker.js` on SimState, for task 15.13's Photon_Rays.
 */
export function loadedLightSource() {
  const [ign, box] = loaded();
  return lightSource(ign, box);
}

/** The lamp of a Light_Source. @param {CanvasRenderingContext2D} ctx @param {import('#sim/emitterMarker.js').LightSource} m */
function drawLamp(ctx, g, m) {
  const [ax, ay] = g.view.project(m.x, m.y, m.z);
  const L = LAMP;
  const body = { x: ax - L.window - L.w, y: ay - L.h / 2, w: L.w, h: L.h };
  rounded(ctx, body, 6);
  ctx.fillStyle = GLASS;
  ctx.strokeStyle = RIM;
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = ctx.strokeStyle = m.colour;
  ctx.textAlign = 'center';
  ctx.font = LABEL_FONTS.title;
  ctx.fillText('hν', body.x + L.w / 2, ay);
  ctx.save();
  ctx.shadowColor = m.colour;
  ctx.shadowBlur = 12;
  ctx.fillRect(ax - L.window, ay - L.h / 2 + 5, L.window, L.h - 10);
  ctx.restore();
  ctx.save();
  ctx.lineWidth = 2;
  ctx.setLineDash(m.style === 'dash' ? [4, 3] : []);
  ctx.beginPath();
  for (const k of [-1, 0, 1]) {
    ctx.moveTo(ax + 3, ay + k * L.gap);
    ctx.lineTo(ax + 3 + L.ray, ay + k * L.gap * 1.35);
  }
  ctx.stroke();
  ctx.restore();
  const labelRect = drawLabel(ctx, body, m, m.colour, g.w, g.h);
  return { type: 'light', label: m.label, anchor: [ax, ay], body, labelRect, alpha: ctx.globalAlpha, on: true }; // prettier-ignore
}

/** The moderator of a scene beam. @param {CanvasRenderingContext2D} ctx @param {import('#sim/emitterMarker.js').BeamEmitter} m */
function drawBeam(ctx, g, m, now) {
  const on = sceneBeamOn();
  const [x, y] = screenOf(g.view, m);
  const S = MODERATOR.side;
  ctx.save();
  ctx.globalAlpha *= (subatomicOn() ? 1 : 0.4) * (on ? 1 : MODERATOR.stopped);
  const body = { x: x - S / 2, y: y - S / 2, w: S, h: S };
  rounded(ctx, body, 7);
  ctx.fillStyle = GLASS;
  ctx.strokeStyle = TINT;
  ctx.fill();
  ctx.stroke();
  if (on && !m.dir) {
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const [c, s] = [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)];
      ctx.moveTo(x + c * (0.72 * S), y + s * (0.72 * S));
      ctx.lineTo(x + c * (0.72 * S + 6), y + s * (0.72 * S + 6));
    }
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.font = '700 10px system-ui, sans-serif';
  drawSource(ctx, g.view, { ...m, at: on ? now - (m.since * 1000) / 60 : 0 }, now);
  const alpha = ctx.globalAlpha;
  ctx.restore();
  // The label keeps its glass when stopped, so it stays readable over the clouds; its title fades.
  ctx.save();
  ctx.globalAlpha *= subatomicOn() ? 1 : 0.4;
  const text = { title: m.title, detail: on ? m.detail : `${m.detail} · stopped` };
  const labelRect = drawLabel(ctx, body, text, on ? TINT : FADED, g.w, g.h);
  ctx.restore();
  return { type: 'beam', label: `${text.title} · ${text.detail}`, anchor: [x, y], body, labelRect, alpha, on }; // prettier-ignore
}

/**
 * Draw the loaded scene's Emitter_Markers (none for a scene without a source).
 * @param {CanvasRenderingContext2D} ctx @param {{ view: any, w: number, h: number }} g
 */
export function drawEmitters(ctx, g) {
  const [ign, box] = loaded();
  const k = SimState.kernelBathTemp;
  const bathK = Number.isFinite(k) ? k : SimState.bathTemp;
  const list = emitterMarkers(ign, box, { bathK, frame: SimState.simFrame ?? 0 });
  last = [];
  if (!list.length) return;
  ctx.save();
  ctx.lineWidth = 1.5;
  ctx.textBaseline = 'middle';
  const now = performance.now();
  for (const m of list) last.push(m.type === 'light' ? drawLamp(ctx, g, m) : drawBeam(ctx, g, m, now)); // prettier-ignore
  ctx.restore();
}
