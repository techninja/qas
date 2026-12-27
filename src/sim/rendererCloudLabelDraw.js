/**
 * Drawing of the cloud overlay's labels (split from rendererCloudLabels.js;
 * canvas-first-ui task 23.4, Req 31.16, 31.17; design §24). First the leader
 * lines, a 1 px light line over a dark casing, from just outside the
 * Nucleus_Marker (or from a dot on a lobe's or bond's anchor) to the nearest
 * point of the label's box; then each label outlined in `TEXT_OUTLINE`: an
 * element symbol in white with its charge raised beside it (rose for +, sky
 * for −), a per-lobe label in light slate, or a bond's Δχ in grey, centred
 * in its box. An element label whose cloud is illustrative beyond Slater's
 * rules ends in an amber ≈ (the Illustrative_Marker, Req 29.4).
 * @module sim/rendererCloudLabelDraw
 */
import { TEXT_OUTLINE, TEXT_OUTLINE_PX } from '#sim/rendererAtomLabels.js';
import { MARKER_OUTER } from '#sim/rendererMarkers.js';
import { cloudIllustrative } from '#sim/splat/splatIllustrative.js';

/** Colours of the label text and the leader lines. */
export const LABEL_COLOURS = Object.freeze({
  symbol: '#ffffff',
  plus: '#fb7185',
  minus: '#38bdf8',
  lobe: '#e2e8f0',
  dipole: '#cbd5e1',
  leader: 'rgba(226,232,240,0.85)',
  illustrative: '#fbbf24',
});
/** The Illustrative_Marker of a cloud label (task 11.10, Req 29.4): raised, in amber. */
export const ILLUSTRATIVE_MARK = '≈';
/**
 * The marker of view atom `v`'s label: ILLUSTRATIVE_MARK when its Snapshot composition's cloud
 * is illustrative beyond Slater's rules (splatIllustrative.js), else ''.
 * @param {{ comp?: { z: number, net: number } | null, qPartial?: number }} v
 */
export const illustrativeMark = (v) =>
  v.comp && cloudIllustrative(v.comp.z, v.comp.net, v.qPartial ?? v.comp.net)
    ? ILLUSTRATIVE_MARK
    : '';
const MONO = '"JetBrains Mono",monospace';
/** The leaders' casing, then their line: width (px) and colour. */
const STROKES = /** @type {[number, string][]} */ ([
  [TEXT_OUTLINE_PX, TEXT_OUTLINE],
  [1, LABEL_COLOURS.leader],
]);

/**
 * @typedef {object} DrawnLabel  one drawn label, for tests and tools
 * @property {string} text @property {string} kind  'atom', 'dipole' or the lobe kind
 * @property {number} id  the atom's id (−1 for a bond's Δχ)
 * @property {number} x @property {number} y @property {number} w @property {number} h  its box
 * @property {number} ax @property {number} ay  its anchor
 * @property {number} lead  px from the anchor to the box
 * @property {string} [mark]  the Illustrative_Marker drawn after an atom label's charge, if any
 */

/** One path of segments. @param {CanvasRenderingContext2D} ctx @param {number[][]} segs */
function strokeSegs(ctx, segs) {
  ctx.beginPath();
  for (const [x0, y0, x1, y1] of segs) {
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
  }
  ctx.stroke();
}

/**
 * Draw the placed labels (rendererLabelLayout.js `placeLabels`) of `items` (`kind` 'atom',
 * 'lobe' or 'dipole'); a label more than `leaderMin` px from its anchor gets a leader.
 * @param {CanvasRenderingContext2D} ctx @param {any[]} items
 * @param {import('#sim/rendererLabelLayout.js').Placed[]} placed @param {number} leaderMin
 */
export function drawLabelTexts(ctx, items, placed, leaderMin) {
  const out = { labels: 0, lobeLabels: 0, dipoles: 0, leaders: 0 };
  /** @type {DrawnLabel[]} */
  const boxes = [];
  /** @type {number[][]} */
  const leads = [];
  placed.forEach((p, i) => {
    const it = items[i];
    if (!p.ok || !(p.lead > leaderMin)) return;
    const dx = p.lx - it.ax,
      dy = p.ly - it.ay,
      d = Math.hypot(dx, dy);
    const r0 = it.kind === 'atom' ? MARKER_OUTER + 0.5 : 0;
    leads.push([it.ax + (dx / d) * r0, it.ay + (dy / d) * r0, p.lx, p.ly, it.kind === 'atom' ? 0 : 1]); // prettier-ignore
  });
  ctx.save();
  if (leads.length) {
    ctx.lineCap = 'round';
    for (const [lw, colour] of STROKES) {
      ctx.lineWidth = lw;
      ctx.strokeStyle = colour;
      strokeSegs(ctx, leads);
    }
    ctx.fillStyle = LABEL_COLOURS.leader;
    ctx.beginPath();
    for (const [x0, y0, , , dot] of leads)
      if (dot) {
        ctx.moveTo(x0 + 1.6, y0);
        ctx.arc(x0, y0, 1.6, 0, Math.PI * 2);
      }
    ctx.fill();
    out.leaders = leads.length;
  }
  ctx.lineJoin = 'round';
  ctx.lineWidth = TEXT_OUTLINE_PX;
  ctx.strokeStyle = TEXT_OUTLINE;
  ctx.textBaseline = 'middle';
  let font = '';
  const setFont = (/** @type {string} */ f) => void (f !== font && (ctx.font = font = f));
  /** @param {string} s @param {number} x @param {number} y */
  const text = (s, x, y) => {
    ctx.strokeText(s, x, y);
    ctx.fillText(s, x, y);
  };
  placed.forEach((p, i) => {
    const it = items[i];
    if (!p.ok) return;
    ctx.globalAlpha = it.alpha;
    if (it.kind !== 'atom') {
      setFont(`${it.kind === 'lobe' ? 600 : 500} ${it.px}px ${MONO}`);
      ctx.textAlign = 'center';
      ctx.fillStyle = it.kind === 'lobe' ? LABEL_COLOURS.lobe : LABEL_COLOURS.dipole;
      text(it.text, p.x, p.y + 0.5);
      out[it.kind === 'lobe' ? 'lobeLabels' : 'dipoles']++;
    } else {
      const x0 = p.x - p.w / 2 + 1;
      ctx.textAlign = 'left';
      setFont(`700 ${it.px}px ${MONO}`);
      ctx.fillStyle = LABEL_COLOURS.symbol;
      text(it.text, x0, p.y + 0.5);
      if (it.charge) {
        setFont(`700 ${it.cpx}px ${MONO}`);
        ctx.fillStyle = it.charge[0] === '+' ? LABEL_COLOURS.plus : LABEL_COLOURS.minus;
        text(it.charge, x0 + it.wt + 1, p.y - 0.15 * it.px);
      }
      if (it.mark) {
        setFont(`700 ${it.cpx}px ${MONO}`);
        ctx.fillStyle = LABEL_COLOURS.illustrative;
        text(it.mark, x0 + it.wt + it.wc + 1, p.y - 0.15 * it.px);
      }
      out.labels++;
    }
    const kind = it.kind === 'lobe' ? it.lobe.kind : it.kind;
    const id = it.kind === 'lobe' ? it.lobe.atomId : (it.id ?? -1);
    const box = { text: it.text, kind, id, x: p.x, y: p.y, w: p.w, h: p.h, ax: it.ax, ay: it.ay, lead: p.lead }; // prettier-ignore
    boxes.push(it.mark ? { ...box, mark: it.mark } : box);
  });
  ctx.restore();
  return { ...out, boxes };
}
