/**
 * Radiation_Particle sprites (subatomic-expansion task 3.13; Req 18.3–18.5;
 * design Component 10): one small sprite per live particle of the newest
 * Snapshot (`particleMirror.js`), at its position projected through the drawn
 * view, so the Camera, the Fit_Rect, and the 3D perspective apply as to the
 * atoms. Nothing here calls the kernel (Req 18.4), and nothing is drawn while
 * the Subatomic_Layer is off (Req 18.5).
 *
 * Sprites are tiny and cheap: one path per kind, filled or stroked once. An
 * MeV particle walks its whole track within its birth frame (task 3.27), so
 * it is rarely alive at a frame's end; the sprites mostly show slow
 * particles, and the fading Ionisation_Tracks (task 3.28) carry the picture.
 * Each kind differs in shape as well as colour (WCAG 1.4.1):
 * - electron e⁻: a 2 px sky-blue dot;
 * - positron e⁺: a 2 px pink dot in a ring;
 * - α: a 3.5 px amber disc with a dark rim, the largest;
 * - proton p: a 3 px red diamond;
 * - neutron n: a faint (40 %) grey hollow ring, neutral and unseen in a chamber.
 * Photons are resolved within their birth frame and draw as Photon_Rays
 * coloured by energy (task 3.29), so they have no sprite here.
 * @module sim/rendererParticles
 */
import { mic } from '#sim/renderCull.js';
import { PARTICLE_F, PARTICLE_KINDS, PARTICLE_STRIDE } from '#sim/simProtocolLayout.js';
import { mirroredParticles } from '#sim/particleMirror.js';
import { subatomicOn } from '#sim/wasmBridgeComp.js';

/** @typedef {{ color: string, r: number, shape: 'dot' | 'ringed' | 'cored' | 'diamond' | 'hollow', alpha: number }} Sprite */

/** The sprite of each drawn kind (`PARTICLE_KINDS` names); `r` in canvas px. */
export const SPRITES = Object.freeze({
  neutron: Object.freeze({ color: '#94a3b8', r: 2.5, shape: 'hollow', alpha: 0.4 }),
  electron: Object.freeze({ color: '#38bdf8', r: 2, shape: 'dot', alpha: 1 }),
  positron: Object.freeze({ color: '#f472b6', r: 2, shape: 'ringed', alpha: 1 }),
  proton: Object.freeze({ color: '#f87171', r: 3, shape: 'diamond', alpha: 1 }),
  alpha: Object.freeze({ color: '#fbbf24', r: 3.5, shape: 'cored', alpha: 1 }),
});
/** The rim of the α disc. */
const RIM = 'rgb(2 6 23)';
/** px off the canvas a sprite is still drawn. */
const MARGIN = 8;

/**
 * The canvas points of the mirrored particles by kind, wrapped about the view
 * centre as the atoms are and projected through `view.project`.
 * @param {{ box: number[], center?: number[], focus: number[],
 *   project: (x: number, y: number, z: number) => number[] }} view
 * @param {number} w @param {number} h canvas px
 * @returns {Map<string, number[]>} kind → [sx, sy, s, …]
 */
export function spritePoints(view, w, h) {
  const { buf, n } = mirroredParticles();
  const [W, H, D] = view.box;
  const c = view.center ?? view.focus;
  /** @type {Map<string, number[]>} */
  const out = new Map();
  for (let k = 0; k < n; k++) {
    const o = k * PARTICLE_STRIDE;
    const kind = PARTICLE_KINDS[buf[o + PARTICLE_F.KIND]];
    if (!kind || !Object.hasOwn(SPRITES, kind)) continue;
    const x = c[0] + mic(buf[o + PARTICLE_F.X] - c[0], W);
    const y = c[1] + mic(buf[o + PARTICLE_F.X + 1] - c[1], H);
    const z = D > 0 ? (c[2] ?? 0) + mic(buf[o + PARTICLE_F.X + 2] - (c[2] ?? 0), D) : 0;
    const [sx, sy, s] = view.project(x, y, z);
    if (sx < -MARGIN || sx > w + MARGIN || sy < -MARGIN || sy > h + MARGIN) continue;
    const pts = out.get(kind) ?? [];
    pts.push(sx, sy, s);
    out.set(kind, pts);
  }
  return out;
}

/** Add one sprite's outline at (x, y) with radius r to the current path. */
function outline(/** @type {CanvasRenderingContext2D} */ ctx, shape, x, y, r) {
  if (shape === 'diamond') {
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
  } else {
    ctx.moveTo(x + r, y);
    ctx.arc(x, y, r, 0, 2 * Math.PI);
  }
}

/**
 * Draw every mirrored particle's sprite.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ view: any, w: number, h: number }} g  the renderer's frame geometry
 */
export function drawParticles(ctx, g) {
  if (!subatomicOn() || mirroredParticles().n === 0) return;
  const points = spritePoints(g.view, g.w, g.h);
  ctx.save();
  for (const [kind, sp] of Object.entries(SPRITES)) {
    const pts = points.get(kind);
    if (!pts) continue;
    const size = (/** @type {number} */ i) => sp.r * Math.min(1.6, Math.max(0.6, pts[i + 2]));
    ctx.globalAlpha = sp.alpha;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i += 3) outline(ctx, sp.shape, pts[i], pts[i + 1], size(i));
    if (sp.shape === 'hollow') {
      ctx.strokeStyle = sp.color;
      ctx.lineWidth = 1;
      ctx.stroke();
      continue;
    }
    ctx.fillStyle = sp.color;
    ctx.fill();
    if (sp.shape !== 'ringed' && sp.shape !== 'cored') continue;
    ctx.beginPath();
    const grow = sp.shape === 'ringed' ? 2 : 0;
    for (let i = 0; i < pts.length; i += 3) outline(ctx, 'dot', pts[i], pts[i + 1], size(i) + grow);
    ctx.strokeStyle = sp.shape === 'ringed' ? sp.color : RIM;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();
}
