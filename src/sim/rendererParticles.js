/**
 * Radiation_Particle sprites (subatomic-expansion task 3.13; Req 18.3–18.5;
 * design Component 10): one small sprite per live particle of the newest
 * Snapshot (`particleMirror.js`), projected through the drawn view as the
 * atoms are. Nothing here calls the kernel (Req 18.4); nothing is drawn while
 * the Subatomic_Layer is off (Req 18.5). One path per kind. An MeV particle
 * walks its whole track within its birth frame (task 3.27), so the sprites
 * mostly show slow ones. Each kind differs in shape as well as colour (WCAG 1.4.1):
 * - electron e⁻: a 2 px sky-blue dot; positron e⁺: a 2 px pink dot in a ring;
 * - α: a 3.5 px amber disc with a dark rim, the largest; proton p: a 3 px red diamond;
 * - neutron n (task 15.12, Req 55.1): a 3 px slate-200 ring on a dark core and
 *   halo, so it reads over the clouds, at the head of a short trail of its
 *   recent path (`neutronTrail.js`), under the sprites and fainter and thinner
 *   with age: one Path2D per age band a frame, none per neutron. Nothing
 *   pulses, so Reduced_Motion changes nothing. The chamber draws neither.
 * Photons draw as Photon_Rays coloured by energy (task 3.29), with no sprite.
 * @module sim/rendererParticles
 */
import { mic } from '#sim/renderCull.js';
import { PARTICLE_F, PARTICLE_KINDS, PARTICLE_STRIDE } from '#sim/simProtocolLayout.js';
import { mirroredParticles } from '#sim/particleMirror.js';
import { subatomicOn } from '#sim/wasmBridgeComp.js';
import { trackFrame } from '#sim/rendererTracksView.js';
import { NEUTRON_INK, TRAIL_BANDS, createTrail, recordTrail, trailSegments } from '#sim/neutronTrail.js'; // prettier-ignore

/** @typedef {{ color: string, r: number, shape: 'dot' | 'ringed' | 'cored' | 'diamond' | 'hollow', alpha: number }} Sprite */

/** The sprite of each drawn kind (`PARTICLE_KINDS` names); `r` in canvas px. */
export const SPRITES = Object.freeze({
  neutron: Object.freeze({ color: NEUTRON_INK, r: 3, shape: 'hollow', alpha: 1 }),
  electron: Object.freeze({ color: '#38bdf8', r: 2, shape: 'dot', alpha: 1 }),
  positron: Object.freeze({ color: '#f472b6', r: 2, shape: 'ringed', alpha: 1 }),
  proton: Object.freeze({ color: '#f87171', r: 3, shape: 'diamond', alpha: 1 }),
  alpha: Object.freeze({ color: '#fbbf24', r: 3.5, shape: 'cored', alpha: 1 }),
});
/** The trail's bands, newest first: opacity and line width (px). */
export const TRAIL_LOOK = Object.freeze({ alpha: [0.9, 0.62, 0.38, 0.18], width: [2, 1.75, 1.5, 1.25] }); // prettier-ignore
/** The α disc's rim and the neutron's core; px off the canvas a sprite is still drawn; one segment. */
const [RIM, MARGIN, PX] = ['rgb(2 6 23)', 8, new Float32Array(4)];

/** The neutron trail (made at the first mirrored particle) and its last pass. */
let trail = /** @type {ReturnType<typeof createTrail> | null} */ (null);
const stats = { segments: 0, ms: 0 };
/** Neutrons followed and dropped at the cap; the last pass's trail segments and ms. */
export const neutronTrailStats = () => ({ ids: trail?.slots.size ?? 0, dropped: trail?.dropped ?? 0, ...stats }); // prettier-ignore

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

/** Record the mirrored frame and stroke the trails, segments wrapped and projected as tracks are. */
function drawTrail(ctx, g, /** @type {NonNullable<typeof trail>} */ t) {
  recordTrail(t, mirroredParticles(), g.view.box);
  if (!t.slots.size) return 0;
  const f = trackFrame(g.view, g.w, g.h);
  const paths = Array.from({ length: TRAIL_BANDS }, () => new Path2D());
  const n = trailSegments(t, (seg, band) => {
    if (!f.segment(seg, 0, PX, 0)) return;
    paths[band].moveTo(PX[0], PX[1]);
    paths[band].lineTo(PX[2], PX[3]);
  });
  [ctx.strokeStyle, ctx.lineCap] = [NEUTRON_INK, 'round'];
  for (let b = 0; b < TRAIL_BANDS; b++) {
    [ctx.globalAlpha, ctx.lineWidth] = [TRAIL_LOOK.alpha[b], TRAIL_LOOK.width[b]];
    ctx.stroke(paths[b]);
  }
  return n;
}

/**
 * Draw the neutron trails, then every mirrored particle's sprite.
 * @param {CanvasRenderingContext2D} ctx @param {{ view: any, w: number, h: number }} g  frame geometry
 */
export function drawParticles(ctx, g) {
  if (!subatomicOn() || (mirroredParticles().n === 0 && !trail?.slots.size)) return;
  const t0 = performance.now();
  trail ??= createTrail();
  ctx.save();
  stats.segments = drawTrail(ctx, g, trail);
  const points = spritePoints(g.view, g.w, g.h);
  for (const [kind, sp] of Object.entries(SPRITES)) {
    const pts = points.get(kind);
    if (!pts) continue;
    const size = (/** @type {number} */ i) => sp.r * Math.min(1.6, Math.max(0.6, pts[i + 2]));
    ctx.globalAlpha = sp.alpha;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i += 3) outline(ctx, sp.shape, pts[i], pts[i + 1], size(i));
    if (sp.shape === 'hollow') {
      [ctx.fillStyle, ctx.strokeStyle, ctx.lineWidth, ctx.globalAlpha] = [RIM, RIM, 3.5, 0.7];
      ctx.fill(); // the dark core and halo, under the ring
      ctx.stroke();
      [ctx.strokeStyle, ctx.lineWidth, ctx.globalAlpha] = [sp.color, 1.5, sp.alpha];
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
  stats.ms = performance.now() - t0;
}
