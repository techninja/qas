/**
 * Faces of the Toolbar's Cloud_Mode button (tasks 21.5, 23.5; Req 30.24,
 * 31.25; split from toolbarItems.js, which re-exports the tables): its icon
 * shows the mode drawn and its accessible name the mode and the next in the
 * cycle (splatCloudMode.js `CLOUD_CYCLE`). Pure.
 *
 * While the active renderer cannot draw clouds (task 31.2, Req 41.2), the
 * ToolbarView's `cloudsWhy` holds why (splatCloudGate.js `cloudGate`): the
 * button keeps its mode icon but is disabled (`aria-disabled`, dimmed, and
 * a tap does not cycle), and its name says it is unavailable and why, so
 * the long-press tooltip and the tap's tooltip (appToolbarTip.js) show the
 * reason. With `cloudsWhy` empty it is active and cycles as before (Req 41.3).
 * @module utils/toolbarClouds
 */
import { cloudModeOf } from '#sim/splat/splatCloudMode.js';

/** Accessible name of the Cloud_Mode button by the mode drawn. */
export const CLOUD_LABELS = Object.freeze({
  combined: 'Cloud mode: Combined (switch to Orbitals)',
  orbitals: 'Cloud mode: Orbitals (switch to Density)',
  density: 'Cloud mode: Density (switch to Combined)',
});

/** Icon of the Cloud_Mode button by the mode drawn (`UI_ICONS` keys). */
export const CLOUD_ICONS = Object.freeze({
  combined: 'clouds-combined',
  orbitals: 'clouds-orbitals',
  density: 'clouds-density',
});

/** The Cloud_Modes as the disabled face names them. */
const CLOUD_NAMES = Object.freeze({
  combined: 'Combined',
  orbitals: 'Orbitals',
  density: 'Density',
});

/**
 * Icon and accessible name of the Cloud_Mode button while `mode` draws
 * (absent or unknown: Combined, the default), disabled and named with the
 * reason while `why`, why the clouds cannot draw, is not empty.
 * @param {unknown} mode
 * @param {string} [why]
 * @returns {{ icon: string, label: string, disabled?: boolean }}
 */
export function cloudFace(mode, why = '') {
  const m = cloudModeOf(mode);
  if (!why) return { icon: CLOUD_ICONS[m], label: CLOUD_LABELS[m] };
  const label = `Cloud mode: ${CLOUD_NAMES[m]}, unavailable. ${why}`;
  return { icon: CLOUD_ICONS[m], label, disabled: true };
}
