/**
 * The selected atom's lobes on the cloud overlay (canvas-first-ui task 23.4,
 * Req 31.17, 31.19; design §24): the lobes the Splat_Renderer drew last
 * (splatLobeList.js `drawnLobes`), re-anchored on the atom's current
 * nucleus; their per-lobe label items; and the axis hint.
 *
 * - Axis. A lobe's axis is its anchor's offset from the nucleus: on screen
 *   (x − nx, y − ny) px, and dz pm in depth. A faint line runs through the
 *   nucleus along it, out to `reach` × the anchor offset (about the lobe's
 *   tip) and back `back` × (a hybrid's small back lobe), or `reach` both ways
 *   for a p orbital (a π or plain p lobe). The anchors come from the
 *   projection, so the hint follows a Camera rotation once there is one.
 * - Nodal plane (p orbitals). The plane ⟂ the axis through the nucleus meets
 *   the screen plane along the perpendicular of the axis's projection, drawn
 *   dashed out to `reach` × the true 3D offset, at an opacity × the axis's
 *   in-plane share: a p axis seen end on has its nodal plane face on, so it
 *   draws no line (and no axis).
 * - Labels. At or above LOBE_LABEL_MIN_PPM drawn px per pm, each lobe's
 *   label ("σ O–H", "lone pair", "π", "2p", "1s") sits on its anchor, or
 *   beside it with a leader where that is taken (rendererLabelLayout.js).
 * @module sim/rendererLobeHints
 */
import { TEXT_OUTLINE } from '#sim/rendererAtomLabels.js';

/** Drawn px per pm at the selected atom at or above which its lobes are labelled. */
export const LOBE_LABEL_MIN_PPM = 0.8;
/** The hint lines. */
export const HINT_STYLE = Object.freeze({
  line: 'rgba(241,245,249,0.5)',
  casing: TEXT_OUTLINE,
  casingAlpha: 0.5,
  width: 1,
  casingPx: 2.5,
  nodalDash: Object.freeze([4, 3]),
  reach: 2,
  back: 0.6,
  minPx: 3,
});

/** @typedef {import('#sim/splat/splatLobeList.js').DrawnLobe} DrawnLobe */
/** @typedef {{ x0: number, y0: number, x1: number, y1: number, a: number, nodal: boolean }} HintLine */

/**
 * `lobes` moved onto view atom `v`'s nucleus (`_sx`, `_sy`) at `k` px per pm.
 * @param {DrawnLobe[]} lobes @param {{ _sx: number, _sy: number }} v @param {number} k
 * @returns {DrawnLobe[]}
 */
export const reanchor = (lobes, v, k) =>
  lobes.map((e) => {
    const s = e.k > 0 ? k / e.k : 1;
    return { ...e, x: v._sx + (e.x - e.nx) * s, y: v._sy + (e.y - e.ny) * s, nx: v._sx, ny: v._sy, k }; // prettier-ignore
  });

/** The axis and nodal-plane lines of `lobes`. @param {DrawnLobe[]} lobes @param {typeof HINT_STYLE} [s] */
export function lobeHints(lobes, s = HINT_STYLE) {
  /** @type {HintLine[]} */
  const out = [];
  for (const e of lobes) {
    const dx = e.x - e.nx,
      dy = e.y - e.ny,
      d = Math.hypot(dx, dy);
    if (e.centred || d < s.minPx || !(e.k > 0)) continue;
    const back = e.nodal ? s.reach : s.back;
    const line = { x0: e.nx - back * dx, y0: e.ny - back * dy, x1: e.nx + s.reach * dx };
    out.push({ ...line, y1: e.ny + s.reach * dy, a: e.keep, nodal: false });
    if (!e.nodal) continue;
    const pm = Math.hypot(d / e.k, e.dz);
    const share = d / e.k / pm;
    const half = s.reach * pm * e.k;
    const [px, py] = [-dy / d, dx / d];
    if (share * e.keep >= 0.1)
      out.push({ x0: e.nx - half * px, y0: e.ny - half * py, x1: e.nx + half * px, y1: e.ny + half * py, a: share * e.keep, nodal: true }); // prettier-ignore
  }
  return out;
}

/** Stroke line `l`. @param {CanvasRenderingContext2D} ctx @param {HintLine} l */
function seg(ctx, l) {
  ctx.beginPath();
  ctx.moveTo(l.x0, l.y0);
  ctx.lineTo(l.x1, l.y1);
  ctx.stroke();
}

/**
 * Draw the hint lines, each over a dark casing; returns how many.
 * @param {CanvasRenderingContext2D} ctx @param {HintLine[]} lines @param {typeof HINT_STYLE} [s]
 */
export function drawLobeHints(ctx, lines, s = HINT_STYLE) {
  if (!lines.length) return 0;
  ctx.save();
  ctx.lineCap = 'round';
  for (const l of lines) {
    ctx.setLineDash(l.nodal ? [...s.nodalDash] : []);
    ctx.globalAlpha = s.casingAlpha * l.a;
    ctx.strokeStyle = s.casing;
    ctx.lineWidth = s.casingPx;
    seg(ctx, l);
    ctx.globalAlpha = l.a;
    ctx.strokeStyle = s.line;
    ctx.lineWidth = s.width;
    seg(ctx, l);
  }
  ctx.restore();
  return lines.length;
}

/** Lobes of one label whose anchors lie within this many px share one label ("lone pair ×2"). */
export const MERGE_PX = 6;

/**
 * Label items of `lobes` in a `px` monospace font: on the anchor first, else outward from the
 * nucleus (rendererLabelLayout.js `LabelItem`, plus the text and opacity). Lobes of one label
 * that project onto one spot (water's two lone pairs seen face on) share a label, "×n".
 * @param {DrawnLobe[]} lobes @param {number} px
 */
export function lobeLabelItems(lobes, px) {
  /** @type {{ e: DrawnLobe, n: number }[]} */
  const groups = [];
  for (const e of lobes) {
    const g = groups.find((x) => x.e.label === e.label && Math.hypot(x.e.x - e.x, x.e.y - e.y) < MERGE_PX); // prettier-ignore
    if (g) g.n++;
    else groups.push({ e, n: 1 });
  }
  return groups.map(({ e, n }) => {
    const text = n > 1 ? `${e.label} ×${n}` : e.label;
    const angle = Math.atan2(e.y - e.ny, e.x - e.nx);
    const box = { ax: e.x, ay: e.y, w: text.length * 0.6 * px + 4, h: px + 2, angle, gap: 4 };
    return { ...box, centre: true, kind: 'lobe', text, px, alpha: Math.max(0.6, e.keep), lobe: e };
  });
}
