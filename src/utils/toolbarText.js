/**
 * Toolbar_Labels (canvas-first-ui task 29.1; Req 38.1, 38.10; glossary
 * Toolbar_Label): the short text shown under each Toolbar icon while the
 * labels show. Each is a word of at most 8 letters, so it stays legible at
 * 10 px inside the 44 px button and the row keeps its width (Req 17.1, 29.3).
 * The accessible name stays the item's full `label`, which the long-press
 * tooltip and the "more" menu show. Pure.
 * @module utils/toolbarText
 */
import { ARMED_TEXT, AUDIO_KEY, showsArmed } from "#utils/toolbarAudio.js";

/**
 * The Toolbar_Label by key: a ToolbarItem key, or `move` (the move handle),
 * `more` (the Toolbar_Overflow button), and `show` (the Toolbar_Handle grip).
 * @type {Readonly<Record<string, string>>}
 */
export const ITEM_TEXT = Object.freeze({
  brand: "About",
  explore: "Explore",
  fit: "Fit",
  tweezer: "Tweezer",
  afm: "AFM",
  hand: "Hand",
  slingshot: "Sling",
  place: "Place",
  erase: "Erase",
  undo: "Undo",
  photon: "Light",
  electron: "Electron",
  source: "Source",
  geiger: "Geiger",
  spectrometer: "Spectra",
  chamber: "Tracks",
  analysis: "Analysis",
  lab: "Lab",
  hot: "Heat",
  cold: "Cool",
  spark: "Spark",
  reset: "Reset",
  clear: "Clear",
  audio: "Audio",
  pause: "Pause",
  step: "Step",
  developer: "Dev",
  clouds: "Clouds",
  panels: "Panels",
  panes: "Reopen",
  fullscreen: "Full",
  labels: "Labels",
  autohide: "Autohide",
  move: "Move",
  more: "More",
  show: "Toolbar",
});

/**
 * The Toolbar_Label of `key` in toolbar state `v`: pause reads Play while
 * paused, fullscreen Exit while in fullscreen, and audio Armed while the
 * Audio_Arm waits for the first gesture (toolbarAudio.js), as their icons
 * change; '' for a key with none.
 * @param {string} key
 * @param {{ paused?: boolean, fullscreen?: boolean, audio?: boolean, audioArmed?: boolean }} [v]
 */
export function itemText(key, v = {}) {
  if (key === "pause" && v.paused) return "Play";
  if (key === "fullscreen" && v.fullscreen) return "Exit";
  if (key === AUDIO_KEY && showsArmed(v)) return ARMED_TEXT;
  return Object.hasOwn(ITEM_TEXT, key) ? ITEM_TEXT[key] : "";
}
