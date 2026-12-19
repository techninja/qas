/**
 * Visible-only Nucleus_View coordinator (tasks 15.18, 15.20; Req 60–61).
 * @module sim/nucleusView
 */
import SimState from "#store/SimState.js";
import { getAtomById } from "#sim/atomManager.js";
import { nucleusLayout } from "#sim/nucleusLayout.js";
import {
  changeKey,
  classifyNucleusChange,
  nucleusAnimation,
  nucleusAnimationFrame,
} from "#sim/nucleusViewAnim.js";
import { drawNucleusCanvas, NUCLEUS_FRAME_BUDGET_MS } from "#sim/nucleusViewDraw.js";
import { syncNucleusEvents, visibleNucleusCanvases } from "#sim/nucleusViewEvents.js";
import { drawNucleonZoom, nucleonAtPoint } from "#sim/nucleusZoom.js";

const state = {
  id: null,
  comp: null,
  layoutKey: "",
  layout: null,
  animation: null,
  zoom: null,
  pending: [],
};
const canvasState = new WeakMap();
const boundCanvases = new WeakSet();
const stats = { draws: 0, lastMs: 0, maxMs: 0, markers: 0, overBudget: 0, visible: 0 };
const same = (a, b) => a && b && a.z === b.z && a.n === b.n && a.ne === b.ne;
const sameNucleus = (a, b) => a && b && a.z === b.z && a.n === b.n;
const copyComp = (c) => ({ z: c.z, n: c.n, ne: c.ne });

/** A late delivery upgrades a generic diff; another transition waits its turn. */
function receiveEvent(change) {
  const key = changeKey(change);
  if (state.animation && changeKey(state.animation.change) === key) state.animation.change = change;
  else state.pending.push(change);
  if (state.pending.length > 8) state.pending.splice(0, state.pending.length - 8);
}

function matchingEvent(before, after) {
  const i = state.pending.findIndex(
    (c) => c.id === state.id && sameNucleus(c.before, before) && sameNucleus(c.after, after),
  );
  return i < 0 ? null : state.pending.splice(i, 1)[0];
}

function nextEvent() {
  const i = state.pending.findIndex(
    (c) => c.id === state.id && (c.type === "gamma" || sameNucleus(c.after, state.comp)),
  );
  return i < 0 ? null : state.pending.splice(i, 1)[0];
}

function sleep() {
  syncNucleusEvents(false, null, 0, receiveEvent);
  Object.assign(state, {
    id: null,
    comp: null,
    layoutKey: "",
    layout: null,
    animation: null,
    zoom: null,
  });
  state.pending.length = 0;
}

function bindCanvas(canvas) {
  if (boundCanvases.has(canvas)) return;
  boundCanvases.add(canvas);
  canvas.addEventListener("click", (event) => {
    if (state.zoom) {
      state.zoom = null;
      return;
    }
    if (!state.layout) return;
    const point = nucleonAtPoint(canvas, state.layout, event.clientX, event.clientY);
    if (point) state.zoom = { index: point.index, kind: point.kind };
  });
  canvas.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && state.zoom) {
      event.preventDefault();
      state.zoom = null;
    }
  });
}

/** Draw visible Inspector, enlarged, and Developer_Drawer canvases from page rAF. */
export function renderNucleusViews(now = performance.now(), reduced = null) {
  const canvases = visibleNucleusCanvases();
  stats.visible = canvases.length;
  if (!canvases.length) {
    sleep();
    return false;
  }
  canvases.forEach(bindCanvas);
  const atom = getAtomById(SimState.selectedAtomId);
  const next = atom?.comp ? copyComp(atom.comp) : { z: 0, n: 0, ne: 0 };
  const id = atom?.id ?? null;
  syncNucleusEvents(true, id, next.ne, receiveEvent);
  const still = reduced ?? globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  if (state.id !== id || !state.comp) {
    Object.assign(state, { id, comp: next, animation: null, zoom: null });
    state.pending.length = 0;
  } else if (!same(state.comp, next)) {
    const change = matchingEvent(state.comp, next) ?? classifyNucleusChange(state.comp, next);
    state.animation = nucleusAnimation(change, now, still);
    state.comp = next;
  } else if (!state.animation) {
    const event = nextEvent();
    if (event) state.animation = nucleusAnimation(event, now, still);
  }
  const key = `${next.z}:${next.n}`;
  if (key !== state.layoutKey) {
    state.layoutKey = key;
    state.layout = nucleusLayout(next.z, next.n);
    const point = state.zoom && state.layout.nucleons.find((p) => p.index === state.zoom.index);
    state.zoom = point ? { index: point.index, kind: point.kind } : null;
  }
  const frame = nucleusAnimationFrame(state.animation, now);
  for (const canvas of canvases) draw(canvas, key, next.ne, frame, now, still);
  if (state.animation && !frame.active) state.animation = null;
  return true;
}

function draw(canvas, key, ne, frame, now, still) {
  const r = canvas.getBoundingClientRect();
  const zoomKey = state.zoom ? `${state.zoom.kind}:${state.zoom.index}` : "nucleus";
  const motionKey = state.zoom && !still ? Math.floor(now / 80) : 0;
  const drawKey = `${key}:${ne}:${Math.round(r.width)}:${Math.round(r.height)}:${state.animation?.start ?? 0}:${frame.active ? Math.round(frame.progress * 1000) : 1000}:${zoomKey}:${motionKey}`;
  if (canvasState.get(canvas) === drawKey) return;
  const result = state.zoom
    ? drawNucleonZoom(canvas, state.zoom.kind, now, still)
    : drawNucleusCanvas(canvas, state.layout, frame);
  canvasState.set(canvas, drawKey);
  stats.draws++;
  stats.lastMs = result.ms;
  stats.maxMs = Math.max(stats.maxMs, result.ms);
  stats.markers = result.markers;
  if (result.ms > NUCLEUS_FRAME_BUDGET_MS) stats.overBudget++;
}

/** Browser checks and diagnostics; no simulation state. */
export const nucleusViewStats = () => ({
  ...stats,
  animating: Boolean(state.animation),
  zoomed: state.zoom?.kind ?? null,
});
export { NUCLEUS_FRAME_BUDGET_MS };
