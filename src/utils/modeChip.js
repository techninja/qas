/**
 * The Mode_Chip face (canvas-first-ui tasks 30.1, 30.2; Req 37.11, 37.12,
 * 37.15; design §30; Property 53; subatomic-expansion task 3.13, Req 17.8). Pure.
 *
 * The Mode_Chip shows exactly while an editing or Radiation Tool is active,
 * naming the mode so a tap never changes the scene by surprise: the
 * Place_Tool reads "Placing" and the chosen element's symbol ("Placing O"),
 * in the Build tint; the Erase_Tool reads "Erasing" in a warning red
 * (ERASING_TINT), because its tap removes atoms; the Radioactive_Source reads
 * "Emitting" and the armed source's glyph ("Emitting α") and the
 * Geiger_Counter "Counting", in the Radiation tint, or, while the scene has
 * the Subatomic_Layer off, "Subatomic layer off" in a muted grey
 * (LAYER_OFF_TINT), since their taps then do nothing. Every other Tool hides
 * it. The face takes no Toolbar state, so the Toolbar being shown or
 * autohidden never changes it (Req 37.11).
 * @module utils/modeChip
 */
import {
  ELECTRON,
  ERASE,
  GEIGER,
  PHOTON,
  PLACE,
  SOURCE,
  SPECTROMETER,
} from "#sim/trapToolRegistry.js";
import { contextOf } from "#utils/toolbarContexts.js";

/**
 * @typedef {{ shown: boolean, text: string, icon: string, tint: string }} ModeChipFace
 *   `icon` is a UI_ICONS key; `tint` a CSS colour ('' while hidden)
 */
/** @typedef {{ source?: string, photon?: string, electron?: string, layerOn?: boolean }} RadiationMode  the armed source/light/beam; the layer */

/** The face while no editing Tool is active. @type {Readonly<ModeChipFace>} */
export const HIDDEN_FACE = Object.freeze({
  shown: false,
  text: "",
  icon: "",
  tint: "",
});

/** The Erasing face's warning red (Tailwind red-400), at least 3:1 on the chip's dark glass. */
export const ERASING_TINT = "#f87171";
/** A Radiation Tool's face while the layer is off (Tailwind slate-400, about 7:1 on the glass). */
export const LAYER_OFF_TINT = "#94a3b8";

/**
 * The Radiation Tools' face: "Emitting α", "Counting", or the layer-off face.
 * @param {string} tool @param {RadiationMode} rad @returns {ModeChipFace}
 */
function radiationChip(tool, rad) {
  if (rad.layerOn === false)
    return {
      shown: true,
      text: "Subatomic layer off",
      icon: tool,
      tint: LAYER_OFF_TINT,
    };
  if (tool === PHOTON) {
    const wl = String(rad.photon ?? "").trim();
    return {
      shown: true,
      text: wl ? `Emitting ${wl}` : "Emitting photons",
      icon: tool,
      tint: contextOf(tool)?.tint ?? "",
    };
  }
  if (tool === ELECTRON) {
    const ke = String(rad.electron ?? "").trim();
    return {
      shown: true,
      text: ke ? `Firing ${ke} e⁻` : "Firing electrons",
      icon: tool,
      tint: contextOf(tool)?.tint ?? "",
    };
  }
  const glyph = String(rad.source ?? "").trim();
  const text =
    tool === GEIGER
      ? "Counting"
      : tool === SPECTROMETER
        ? "Measuring spectrum"
        : glyph
          ? `Emitting ${glyph}`
          : "Emitting";
  return { shown: true, text, icon: tool, tint: contextOf(tool)?.tint ?? "" };
}

/**
 * The Mode_Chip face for the active Tool `tool`, the Element_Palette's
 * chosen `element` (a symbol, or '' while none is chosen; the Erasing face
 * ignores it), and the Radiation state `rad` (the armed source glyph, and
 * `layerOn` false while the Subatomic_Layer is off; absent: on).
 * @param {string} tool @param {string} [element] @param {RadiationMode} [rad]
 * @returns {ModeChipFace}
 */
export function modeChipFace(tool, element = "", rad = {}) {
  if (tool === ERASE)
    return { shown: true, text: "Erasing", icon: "erase", tint: ERASING_TINT };
  if (
    tool === SOURCE ||
    tool === GEIGER ||
    tool === PHOTON ||
    tool === ELECTRON ||
    tool === SPECTROMETER
  )
    return radiationChip(tool, rad ?? {});
  if (tool !== PLACE) return { ...HIDDEN_FACE };
  const sym = String(element ?? "").trim();
  return {
    shown: true,
    text: sym ? `Placing ${sym}` : "Placing",
    icon: "place",
    tint: contextOf(PLACE)?.tint ?? "",
  };
}
