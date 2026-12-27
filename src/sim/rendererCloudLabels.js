/**
 * Positions, labels and orientation over the clouds (canvas-first-ui task
 * 23.4, Req 31.15–31.17, 31.19; design §24): while the Splat_Renderer draws
 * the clouds, #simCanvas draws this pass after the atom pass and under the
 * Selection, molecule names, Tethers and aim:
 *
 * 1. the selected atom's axis hints (rendererLobeHints.js, Orbitals_Mode);
 * 2. a Nucleus_Marker at each drawn nucleus (rendererMarkers.js);
 * 3. the element labels (symbol, charge, Illustrative_Marker; outlined in `TEXT_OUTLINE`), with
 *    "Orbital Labels" on (`SimState.showLobeLabels`) at close zoom the
 *    selected atom's per-lobe labels, and the bonds' Δχ labels, laid out
 *    together around the markers, the molecule-name pills and the
 *    Orientation_Gizmo (rendererLabelLayout.js), with a leader line where a
 *    label had to move off its slot.
 *
 * An element label sits beside its nucleus, in the widest gap between its
 * bonds and lobes (rendererLabelSides.js), so the marker stays visible; its
 * font grows with the zoom, clamped to 11–16 px. Priority: the selected
 * atom, its lobes, then front to back, heavier first, then the Δχ labels; a
 * label with no free slot within the leader limit is left out.
 * `lastCloudOverlay()` tallies the frame for tests and tools. With the
 * clouds off none of this draws.
 * @module sim/rendererCloudLabels
 */
import SimState from '#store/SimState.js';
import { drawElement, labelCharge, labelSymbol } from '#sim/atomDraw.js';
import { LOD } from '#sim/renderCull.js';
import { MARKER_OUTER, drawMarkers, markerPoints } from '#sim/rendererMarkers.js';
import { LAYOUT, placeLabels } from '#sim/rendererLabelLayout.js';
import { sideAngle, sideMasks } from '#sim/rendererLabelSides.js';
import * as lobe from '#sim/rendererLobeHints.js';
import { gizmoBox } from '#sim/rendererGizmo.js';
import { drawnLobes, shownLobes } from '#sim/splat/splatLobeList.js';
import { cloudModeOf } from '#sim/splat/splatCloudMode.js';
import { drawLabelTexts, illustrativeMark } from '#sim/rendererCloudLabelDraw.js';
import { lastDipoleLabels } from '#sim/rendererBonds.js';
import { cloudAtom } from '#sim/splat/splatChoice.js';

/** Font size (px) of an element symbol at atom size factor `k` (renderer.js `atomScale`). @param {number} k */
export const symbolPx = (k) => Math.min(16, Math.max(11, Math.round(12 * k ** 0.3)));
/** Font size (px) of a per-lobe label. @param {number} k */
export const lobePx = (k) => Math.min(13, Math.max(10, Math.round(10 * k ** 0.25)));
/** Advance of a JetBrains Mono glyph, em. */
export const MONO_EM = 0.6;
/** Half size (px) of a marker's box among the obstacles. */
const MARK_HALF = MARKER_OUTER + 0.5;
/** px from a nucleus to its label: clear of its own marker's box (and the padding) on a diagonal. */
export const LABEL_GAP = (MARK_HALF + LAYOUT.pad) * Math.SQRT2 + 0.3;

/** Font size (px) of a bond's Δχ label, as the bond pass draws it without clouds. */
const DIPOLE_PX = 10;

/**
 * @typedef {{ markers: number, labels: number, lobeLabels: number, dipoleLabels: number,
 *   leaders: number, dropped: number, hints: number,
 *   boxes: import('#sim/rendererCloudLabelDraw.js').DrawnLabel[] }} CloudOverlay
 */
/** @type {CloudOverlay} */
let last = { markers: 0, labels: 0, lobeLabels: 0, dipoleLabels: 0, leaders: 0, dropped: 0, hints: 0, boxes: [] }; // prettier-ignore
/** What the last cloud overlay drew: counts, and each drawn label's text, box and leader. */
export const lastCloudOverlay = () => last;

/** A molecule pill's box (rendererLabels.js `moleculePills`: the name and the K line under it). @param {{ x: number, y: number, w: number }} p */
const pillBox = (p) => ({ x: p.x, y: p.y + 4.5, w: p.w, h: 27 });

/**
 * The element label item of view atom `v`, or null when it has none (far LOD, out of focus,
 * off the canvas).
 * @param {any} v @param {number} px @param {number} angle @param {number} w @param {number} h
 */
function atomItem(v, px, angle, w, h) {
  if (v._lod === LOD.FAR || v._blur > 0 || v._sx < 0 || v._sx > w || v._sy < 0 || v._sy > h)
    return null;
  const [text, q] = [labelSymbol(v), labelCharge(v)]; // by composition Z once transmuted (task 1.14)
  const [charge, mark] = [q ? (q > 0 ? `+${q}` : `${q}`) : '', illustrativeMark(v)]; // Req 29.4
  const cpx = px - 2;
  const wt = text.length * MONO_EM * px;
  const wc = charge ? 1 + charge.length * MONO_EM * cpx : 0;
  const width = wt + wc + (mark ? 1 + mark.length * MONO_EM * cpx : 0) + 2;
  const z = v.z ?? 0;
  const alpha = Math.max(0.6, Math.min(1, 1 + z * 0.0018)); // drawAtom's depth fade, floored for contrast
  const item = { ax: v._sx, ay: v._sy, w: width, h: px + 2, angle, gap: LABEL_GAP, kind: 'atom' };
  return { ...item, text, charge, mark, wc, px, cpx, wt, alpha, z, Z: drawElement(v)?.Z ?? 0, id: v.id }; // prettier-ignore
}

/**
 * A bond's Δχ label item (rendererBonds.js `lastDipoleLabels`): above its midpoint, on the
 * side of the bond's normal that points up the screen.
 * @param {{ text: string, x: number, y: number, dx: number, dy: number }} d
 */
function dipoleItem(d) {
  const l = Math.hypot(d.dx, d.dy) || 1;
  const [nx, ny] = d.dx / l > 0 ? [d.dy / l, -d.dx / l] : [-d.dy / l, d.dx / l];
  const box = { ax: d.x, ay: d.y, w: d.text.length * MONO_EM * DIPOLE_PX + 4, h: DIPOLE_PX + 2 };
  return { ...box, angle: Math.atan2(ny, nx), gap: 2, kind: 'dipole', text: d.text, px: DIPOLE_PX, alpha: 1 }; // prettier-ignore
}

/**
 * Draw the pass for the frame geometry `g` (renderer.js) and the molecule pills drawn later
 * (`moleculePills`, so no label lands under one).
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ view: any, w: number, h: number, ppm: number, k?: number }} g
 * @param {{ x: number, y: number, w: number }[]} [pills]
 */
export function drawCloudOverlay(ctx, g, pills = []) {
  const { view, w, h, ppm, k = 1 } = g;
  const sel = view.byId.get(SimState.selectedAtomId);
  const orbitals = cloudModeOf(/** @type {any} */ (SimState.view)?.cloudMode) !== 'density';
  const kSel = sel ? ppm * (sel._s ?? 1) : 0;
  const lobes = sel && orbitals ? lobe.reanchor(drawnLobes(sel.id), sel, kSel) : [];
  const hints = lobe.lobeHints(lobes);
  lobe.drawLobeHints(ctx, hints);
  const cloudy = SimState.atoms.filter((v) => cloudAtom(v.id)); // the Canvas_LOD: its cloud set
  const marks = markerPoints(cloudy, w, h);
  drawMarkers(ctx, marks);

  const masks = sideMasks(SimState.bonds ?? [], view.byId, ppm, orbitals ? shownLobes() : null);
  const px = symbolPx(k);
  /** @type {any[]} */
  const atoms = [];
  for (const v of cloudy) {
    const it = atomItem(v, px, sideAngle(masks.get(v.id) ?? 0), w, h);
    if (it) atoms.push(it);
  }
  const first = (/** @type {any} */ a) => (a.id === sel?.id ? 0 : 1);
  atoms.sort((a, b) => first(a) - first(b) || b.z - a.z || b.Z - a.Z);
  const showLobes = SimState.showLobeLabels && lobes.length > 0 && kSel >= lobe.LOBE_LABEL_MIN_PPM;
  const lobeItems = showLobes ? lobe.lobeLabelItems(lobes, lobePx(k)) : [];
  const at = atoms.length && first(atoms[0]) === 0 ? 1 : 0;
  const dipoles = lastDipoleLabels().map(dipoleItem);
  const items = [...atoms.slice(0, at), ...lobeItems, ...atoms.slice(at), ...dipoles];
  const obstacles = marks.map((m) => ({ x: m.x, y: m.y, w: 2 * MARK_HALF, h: 2 * MARK_HALF }));
  for (const p of pills) obstacles.push(pillBox(p));
  if (view.persp) obstacles.push(gizmoBox(w, h));
  const placed = placeLabels(items, obstacles, { w, h });
  const drawn = drawLabelTexts(ctx, items, placed, LAYOUT.leaderMin);
  const { labels, lobeLabels, dipoles: dipoleLabels, leaders, boxes } = drawn;
  const [markers, dropped] = [marks.length, items.length - boxes.length];
  last = {
    markers,
    labels,
    lobeLabels,
    dipoleLabels,
    leaders,
    dropped,
    hints: hints.length,
    boxes,
  };
  return last;
}
