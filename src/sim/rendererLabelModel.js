/**
 * Label model of the molecule labels (split from rendererLabels.js): the
 * smoothed kinetic temperature and the label anchor of each cluster, keyed
 * on its sorted atom ids.
 *
 * Both moving averages advance once per new Snapshot frame, not once per
 * render frame (canvas-first-ui Req 26.2, 26.3; Property 15). The first
 * call for a cluster in a frame advances its averages and keeps the result;
 * every later call in that frame returns the kept values, so a paused
 * Snapshot drawn any number of times gives the same label. The anchor is
 * kept as an offset from the cluster's current position, so a Camera move
 * while paused moves the label with the molecule and leaves its value as it
 * is (Req 26.4).
 * @module sim/rendererLabelModel
 */

/** Temperature average weight per Snapshot frame: τ ≈ 125 frames (~2 s at 1×). */
export const TEMP_ALPHA = 0.008;
/** Label position average weight per Snapshot frame (~8 frame lag). */
export const POS_ALPHA = 0.12;
/** Gas constant, kJ/(mol·K). */
const R_GAS = 0.0083144626;
/** Above this many kept clusters, keys of clusters that are gone are dropped. */
const MAX_KEPT = 64;

/** @type {Map<string, number>} temperature average by cluster key */
const tempAvg = new Map();
/** @type {Map<string, {cx: number, by: number}>} label position average by cluster key */
const posAvg = new Map();
/** @type {Map<string, {t: number, dx: number, dy: number}>} values of `shownFrame`, by key */
let shown = new Map();
/** Snapshot frame the kept values belong to. @type {string | null} */
let shownFrame = null;

/**
 * Sorted atom-id key of a cluster.
 * @param {{ atoms: { id: number }[] }} cl
 */
export const clusterKey = (cl) =>
  cl.atoms
    .map((a) => a.id)
    .sort((a, b) => a - b)
    .join(',');

/**
 * Instantaneous kinetic temperature (K) of a cluster from its x/y velocities.
 * @param {{ mass: number, vx: number, vy: number }[]} atoms
 */
export function instantTemp(atoms) {
  const n = atoms.length;
  const ke2 = atoms.reduce((s, a) => s + a.mass * (a.vx * a.vx + a.vy * a.vy), 0);
  const nDof = Math.max(1, 2 * n - (n > 1 ? 3 : 0));
  return ke2 / (nDof * R_GAS);
}

/**
 * Smoothed temperature and label anchor of cluster `cl` at Snapshot frame
 * `frame`. A new cluster's temperature starts from `bath`, so it does not flash.
 * @param {{ atoms: any[], cx: number, bottomY: number }} cl
 * @param {string} frame  Snapshot frame key (epoch and frame number)
 * @param {number} bath   bath temperature (K)
 * @returns {{ key: string, t: number, cx: number, by: number }}
 */
export function clusterLabel(cl, frame, bath) {
  if (frame !== shownFrame) {
    shownFrame = frame;
    shown = new Map();
  }
  const key = clusterKey(cl);
  let s = shown.get(key);
  if (!s) {
    const prevT = tempAvg.get(key) ?? bath;
    const t = prevT + TEMP_ALPHA * (instantTemp(cl.atoms) - prevT);
    const p = posAvg.get(key) ?? { cx: cl.cx, by: cl.bottomY };
    const cx = p.cx + POS_ALPHA * (cl.cx - p.cx);
    const by = p.by + POS_ALPHA * (cl.bottomY - p.by);
    tempAvg.set(key, t);
    posAvg.set(key, { cx, by });
    s = { t, dx: cx - cl.cx, dy: by - cl.bottomY };
    shown.set(key, s);
  }
  return { key, t: s.t, cx: cl.cx + s.dx, by: cl.bottomY + s.dy };
}

/**
 * Drop the averages of clusters not in `clusters` once more than MAX_KEPT are kept.
 * @param {{ atoms: { id: number }[] }[]} clusters
 */
export function evictLabels(clusters) {
  if (tempAvg.size <= MAX_KEPT) return;
  const live = new Set(clusters.map(clusterKey));
  for (const k of tempAvg.keys()) if (!live.has(k)) tempAvg.delete(k);
  for (const k of posAvg.keys()) if (!live.has(k)) posAvg.delete(k);
}

/** Forget every average and kept value (tests). */
export function resetLabelModel() {
  tempAvg.clear();
  posAvg.clear();
  shown = new Map();
  shownFrame = null;
}
