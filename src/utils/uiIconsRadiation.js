/**
 * The Radiation Interaction_Context's glyphs of the Icon_Set (subatomic-expansion
 * task 3.13; split from uiIcons.js, which merges them into `UI_ICONS`). Values
 * are Lucide (lucide-static) glyph names.
 * @module utils/uiIconsRadiation
 */
export const RADIATION_ICONS = Object.freeze({
  /** Photon_Source and its Mode_Chip: a lamp/laser emitter. */
  photon: 'flashlight',
  /** Electron_Gun and its Mode_Chip: a focused particle beam. */
  electron: 'scan-line',
  /** Radioactive_Source and its Mode_Chip: the radiation trefoil. */
  source: 'radiation',
  /** Spectrometer region tool: scan a selected part of the scene. */
  spectrometer: 'scan-line',
  /** Geiger_Counter and its Mode_Chip: a pulse trace, a counter's clicks. */
  geiger: 'activity',
  /** The source palette's stop control: stop every source. */
  'source-stop': 'circle-stop',
  /** The Cloud_Chamber_View toggle (task 3.28): a wiggly track. */
  chamber: 'line-squiggle',
  /** The Radiation_Analysis toggle and its panel's move handle (task 13.17): a bar chart. */
  analysis: 'chart-column',
});
