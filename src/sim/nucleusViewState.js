/** Mutable view-only state shared by the Nucleus_View coordinator. */
export const state = {
  id: null,
  comp: null,
  layoutKey: '',
  layout: null,
  animation: null,
  zoom: null,
  pending: [],
};
export const canvasState = new WeakMap();
export const boundCanvases = new WeakSet();
export const stats = {
  draws: 0,
  lastMs: 0,
  maxMs: 0,
  markers: 0,
  overBudget: 0,
  visible: 0,
};
export const same = (a, b) => a && b && a.z === b.z && a.n === b.n && a.ne === b.ne;
export const sameNucleus = (a, b) => a && b && a.z === b.z && a.n === b.n;
export const copyComp = (c) => ({ z: c.z, n: c.n, ne: c.ne });
