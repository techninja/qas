/**
 * Canvas drawing of the Trap visualization (canvas-first-ui Req 24.1–24.12;
 * design §13, §20): the Tether line with its target mark, the animated
 * force-field hint, and the force and work readout card, from the pure
 * styles of `rendererTrapStyle.js`. The Slingshot aim (`rendererAim.js`)
 * draws the same hint. Canvas only: nothing in the DOM is made or changed
 * per frame. Under prefers-reduced-motion the hint and the dashes hold still.
 * @module sim/rendererTrapDraw
 */
import { READOUT_FONT_PX } from '#sim/rendererTrapStyle.js';

/** @typedef {{ x: number, y: number }} Px  canvas px */
/** @typedef {import('#sim/rendererTrapStyle.js').TetherStyle} TetherStyle */
/** @typedef {import('#sim/rendererTrapStyle.js').FieldHintStyle} FieldHintStyle */

const TAU = Math.PI * 2;
/** Readout line height, px. */
const LINE_PX = READOUT_FONT_PX + 4;

/** @type {{ matches: boolean } | null | undefined} */
let motionQuery;
/** Whether the user asks for reduced motion (read live; false without matchMedia). */
export function reducedMotion() {
  motionQuery ??= globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;
  return Boolean(motionQuery?.matches);
}

/**
 * Phase in [0, 1) of a `period` ms cycle at wall time `now` ms; 0 when `still`.
 * @param {number} period @param {number} now @param {boolean} [still]
 */
export function hintPhase(period, now, still = reducedMotion()) {
  if (still || !(period > 0) || !Number.isFinite(now)) return 0;
  return (((now % period) + period) % period) / period;
}

/** @param {CanvasRenderingContext2D} ctx @param {Px} a @param {Px} b */
function line(ctx, a, b) {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

/** @param {CanvasRenderingContext2D} ctx @param {Px} p @param {number} r */
function circle(ctx, p, r) {
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, TAU);
}

/**
 * The Tether from anchor `a` to target `b` and a ring-and-dot mark on the target.
 * @param {CanvasRenderingContext2D} ctx @param {Px} a @param {Px} b
 * @param {TetherStyle} s @param {number} phase  [0, 1), moves the dashes toward b
 */
export function drawTether(ctx, a, b, s, phase) {
  ctx.save();
  Object.assign(ctx, { lineCap: 'round', strokeStyle: s.colour, shadowColor: s.colour });
  Object.assign(ctx, { shadowBlur: s.glow, lineWidth: s.width });
  ctx.setLineDash(s.dash);
  ctx.lineDashOffset = -s.flow * phase;
  line(ctx, a, b);
  ctx.setLineDash([]);
  if (s.core) {
    Object.assign(ctx, { shadowBlur: 0, strokeStyle: s.core, lineWidth: s.coreWidth });
    line(ctx, a, b);
  }
  Object.assign(ctx, { shadowBlur: s.glow * 0.5, strokeStyle: s.colour, fillStyle: s.colour });
  ctx.lineWidth = 1.5;
  circle(ctx, b, 6);
  ctx.stroke();
  circle(ctx, b, 2);
  ctx.fill();
  ctx.restore();
}

/**
 * The force-field hint around `p`: rings closing in on it, a dashed ring
 * turning about it, or radial field lines turning about it.
 * @param {CanvasRenderingContext2D} ctx @param {Px} p @param {FieldHintStyle} h
 * @param {number} phase  [0, 1)
 */
export function drawFieldHint(ctx, p, h, phase) {
  ctx.save();
  Object.assign(ctx, { strokeStyle: h.colour, shadowColor: h.colour, shadowBlur: 4 });
  Object.assign(ctx, { lineWidth: h.width, lineCap: 'round' });
  if (h.kind === 'lines') {
    // Two steps per period: the alternating long/short pattern loops seamlessly.
    const turn = (2 * phase * TAU) / h.count;
    ctx.globalAlpha = h.alpha;
    ctx.beginPath();
    for (let i = 0; i < h.count; i++) {
      const ang = turn + (i * TAU) / h.count;
      const [c, s, r1] = [Math.cos(ang), Math.sin(ang), h.radius * (i % 2 ? 0.78 : 1)];
      ctx.moveTo(p.x + 0.45 * h.radius * c, p.y + 0.45 * h.radius * s);
      ctx.lineTo(p.x + r1 * c, p.y + r1 * s);
    }
    ctx.stroke();
  } else if (h.kind === 'ring') {
    ctx.globalAlpha = h.alpha;
    ctx.setLineDash([6, 4]);
    ctx.lineDashOffset = -20 * phase; // two dash periods per cycle
    circle(ctx, p, h.radius);
    ctx.stroke();
  } else {
    for (let i = 0; i < h.count; i++) {
      const u = (phase + i / h.count) % 1; // 0 at the outer radius, closing in to 1
      ctx.globalAlpha = h.alpha * (0.35 + 0.65 * u);
      circle(ctx, p, h.radius * (1 - 0.65 * u));
      ctx.stroke();
    }
  }
  ctx.restore();
}

const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) =>
  Math.max(lo, Math.min(v, hi));

/**
 * The readout card above and right of the target `at`, kept inside the
 * `w` × `h` canvas: the force in the Tool colour over the work added (Req
 * 24.5, 24.6, 24.12). It sits clear of a fingertip on the target.
 * @param {CanvasRenderingContext2D} ctx @param {Px} at
 * @param {{ force: string, work: string }} text @param {string} colour
 * @param {number} w @param {number} h  canvas size, px
 */
export function drawReadout(ctx, at, text, colour, w, h) {
  ctx.save();
  ctx.font = `600 ${READOUT_FONT_PX}px "JetBrains Mono",monospace`;
  const tw = Math.max(ctx.measureText(text.force).width, ctx.measureText(text.work).width);
  const [bw, bh] = [tw + 14, 2 * LINE_PX + 6];
  const x = clamp(at.x + 16, 4, w - bw - 4);
  const y = clamp(at.y - bh - 24, 4, h - bh - 4);
  Object.assign(ctx, { globalAlpha: 0.92, fillStyle: 'rgba(15,23,42,0.88)' });
  Object.assign(ctx, { strokeStyle: colour, lineWidth: 1 });
  ctx.beginPath();
  ctx.roundRect(x, y, bw, bh, 5);
  ctx.fill();
  ctx.stroke();
  Object.assign(ctx, { globalAlpha: 1, textAlign: 'left', textBaseline: 'top', fillStyle: colour });
  ctx.fillText(text.force, x + 7, y + 4);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(text.work, x + 7, y + 4 + LINE_PX);
  ctx.restore();
}
