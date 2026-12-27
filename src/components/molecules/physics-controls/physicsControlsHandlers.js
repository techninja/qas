/**
 * `<physics-controls>` event handlers and the SimState / kernel poll
 * (split from physics-controls.js).
 * @module components/molecules/physics-controls/physicsControlsHandlers
 */
import SimState from '#store/SimState.js';
import { wasmControls } from '#sim/wasmBridgeControls.js';
import { refit } from '#pages/sandbox/sandboxFieldFit.js';
import {
  applyBath,
  applyGamma,
  applyVolume,
  applyAlign,
  applyStep,
  applyConfig,
  applySpeed,
  readCurrent,
  formatRates,
  SPEEDS,
} from './physicsControlsActions.js';

/** @typedef {import('./physics-controls.js').PhysicsControlsHost} PhysicsControlsHost */

/** @param {PhysicsControlsHost} host */
export const ctl = (host) => host.controls ?? wasmControls();

/** @param {PhysicsControlsHost} host @param {{ value: any, error: string }} r @param {'bath'|'gamma'|'volume'|'align'} key */
export function commit(host, r, key) {
  host[key] = r.value;
  host.error = r.error;
}

/** @param {PhysicsControlsHost & HTMLElement} host @param {Event & { target: HTMLInputElement }} e */
export function onBath(host, e) {
  const r = applyBath(ctl(host), SimState, Number(e.target.value));
  commit(host, r, 'bath');
  if (r.error) e.target.value = String(r.value);
}

/** @param {PhysicsControlsHost & HTMLElement} host @param {Event & { target: HTMLInputElement }} e */
export function onGamma(host, e) {
  const r = applyGamma(ctl(host), SimState, Number(e.target.value));
  commit(host, r, 'gamma');
  if (r.error) e.target.value = String(r.value);
}

/** @param {PhysicsControlsHost & HTMLElement} host @param {Event & { target: HTMLInputElement }} e */
export function onVolume(host, e) {
  const r = applyVolume(ctl(host), host.volume, Number(e.target.value));
  commit(host, r, 'volume');
  if (r.error) e.target.value = String(r.value);
}

/** @param {PhysicsControlsHost & HTMLElement} host @param {Event & { target: HTMLInputElement }} e */
export function onAlign(host, e) {
  const r = applyAlign(ctl(host), e.target.checked);
  commit(host, r, 'align');
  e.target.checked = Boolean(r.value);
}

/** @param {PhysicsControlsHost & HTMLElement} host @param {Event & { target: HTMLSelectElement }} e */
export function onConfig(host, e) {
  const r = applyConfig(ctl(host), e.target.value);
  host.config = r.value;
  host.error = r.error;
  if (r.align !== null) host.align = r.align;
  if (r.error) e.target.value = r.value;
}

/** @param {PhysicsControlsHost & HTMLElement} host @param {Event & { target: HTMLSelectElement }} e */
export function onSpeed(host, e) {
  const r = applySpeed(ctl(host), SPEEDS[Number(e.target.value)], host.speed);
  host.speed = Number(r.value);
  host.error = r.error;
}

/** Renderer-only settings: no message to the sim. */
export function view() {
  if (!SimState.view) SimState.view = { mode: 'ortho', locality: 1 };
  return SimState.view;
}

/**
 * The 2D/3D switch; the 3D footprint differs, so the Zoom_Fit is recomputed
 * (`refit`, Req 36.12) before the next frame.
 * @param {PhysicsControlsHost & HTMLElement} host @param {Event & { target: HTMLSelectElement }} e
 */
export function onViewMode(host, e) {
  view().mode = e.target.value === 'persp' ? 'persp' : 'ortho';
  host.viewMode = view().mode;
  refit();
}

/** @param {PhysicsControlsHost & HTMLElement} host @param {Event & { target: HTMLInputElement }} e */
export function onLocality(host, e) {
  view().locality = Number(e.target.value);
  host.locality = view().locality;
}

/** @param {PhysicsControlsHost & HTMLElement} host */
export function onStep(host) {
  const r = applyStep(ctl(host));
  host.error = r.error;
}

/** Pull current values from SimState / kernel into the host. @param {PhysicsControlsHost} host */
export function pull(host, sceneChanged = false) {
  const c = ctl(host);
  const cur = readCurrent(c, SimState);
  host.ready = Boolean(c);
  host.paused = cur.paused;
  host.bath = cur.bath;
  host.gamma = cur.gamma;
  if (cur.align !== null) host.align = cur.align;
  if (cur.config) host.config = cur.config;
  host.configList = cur.configs.join('\n');
  host.rates = formatRates(cur.rates);
  if (sceneChanged) {
    host.volume = 1;
    host.error = '';
  }
}
