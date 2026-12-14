/**
 * Canonical Icon_Set for the canvas-first Sandbox_UI.
 *
 * Every glyph the toolbar, tools, panels, and Lab_Gallery render goes
 * through `<app-icon name="…">`, and every such name is a key of
 * `UI_ICONS`. Each value is the Lucide (lucide-static) glyph it is built
 * from. `scripts/build-icons.js` merges this map into its `ICON_MAP`, so
 * adding a glyph here and re-running the build (`npm run postinstall`, or
 * `node scripts/build-icons.js`) puts it in `src/icons.json`
 * (Requirement 16.2). `uiIcons.test.js` checks that every name resolves.
 *
 * Keys are role names (what the control means); values are Lucide names
 * (what it looks like). One Lucide glyph may back more than one role.
 * A value may instead name a composite icon from `scripts/iconComposites.js`
 * (`COMPOSITE_ICONS`, task 19.18): a small SVG built from Lucide glyphs where
 * no single glyph says what a Default_Tool does (Requirement 16.4).
 *
 * Gallery categories use `category-<slug>` (`uiIconsGallery.js`, merged in
 * last). `category-other` is the fallback for a label without its own glyph.
 *
 * @module utils/uiIcons
 */
import { GALLERY_ICONS } from './uiIconsGallery.js';
import { RADIATION_ICONS } from './uiIconsRadiation.js';

export const UI_ICONS = Object.freeze({
  /** Brand_Button (task 29.2): the caret beside the Ψ² mark; the About_Sheet opens under it. */
  brand: 'chevron-down',
  // ── Default_Tools: the Explore context (task 29.1) ───────────────────
  /** Explore_Tool: tap to select, drag to pan; a pointer clicking. */
  explore: 'mouse-pointer-click',
  /** Fit_View: frame the whole stage at the Zoom_Fit; a viewfinder. */
  fit: 'scan',

  // ── Default_Tools: pointer Tools ─────────────────────────────────────
  /** Optical_Tweezer: a bead held in the waist of a focused laser beam (composite). */
  tweezer: 'optical-tweezer',
  /** AFM_Tip: a cantilever with a sharp tip over an atom (composite). */
  afm: 'afm-tip',
  /** Force_Hand: an open hand with a sparkle, an unphysical 1:1 mover (composite). */
  hand: 'force-hand',
  /** Slingshot: a fork with its band pulled back on a stone (composite). */
  slingshot: 'slingshot',
  // ── Default_Tools: the Build context (task 30) ───────────────────────
  /** Place_Tool and its Mode_Chip: a map pin with a plus, put an atom here. */
  place: 'map-pin-plus',
  /** Erase_Tool and its Mode_Chip (task 30.2): an eraser, take atoms away. */
  erase: 'eraser',
  /** Edit_Undo (task 30.2): an arrow turning back, undo the last add or erase. */
  undo: 'undo-2',
  ...RADIATION_ICONS, // the Radiation context (subatomic task 3.13, uiIconsRadiation.js)

  // ── Default_Tools: controls ──────────────────────────────────────────
  /** Lab_Gallery opener (was the 🧪 Lab button). */
  lab: 'flask-conical',
  /** Temperature control. */
  temperature: 'thermometer',
  /** Heat: thermal pulse / raise bath (was ⚡ Thermal Pulse, 🔥). */
  hot: 'flame',
  /** Cool: cool bath (was ❄️ Cool Bath). */
  cold: 'snowflake',
  /** Spark ignition (was ✨ Spark). */
  spark: 'zap',
  /** Reset the scene (was ↺ Reset). */
  reset: 'rotate-ccw',
  /** Clear the field. */
  clear: 'trash-2',
  /** Audio toggle, on (was 🔊). */
  'audio-on': 'volume-2',
  /** Audio toggle, off (was 🔇). */
  'audio-off': 'volume-x',
  /** Audio_Mixer master mute (task 17.5): a speaker with no sound. */
  'audio-mute': 'volume-off',
  /** Audio_Mixer Calm_Preset (task 17.5): a feather, light and quiet. */
  'audio-calm': 'feather',
  /** Pause (was ⏸). */
  pause: 'pause',
  /** Play / resume (was ▶). */
  play: 'play',
  /** Single step. */
  step: 'step-forward',

  // ── Chrome: drawer, panels, toolbar ──────────────────────────────────
  /** Developer_Drawer opener: the raw physics sliders live there. */
  developer: 'sliders-horizontal',
  /** Panel_Header direct transition (task 29.3): `bar` → `window`, open the panel downwards. */
  'panel-open': 'chevron-down',
  /** Direct transition: dock to the right edge. */
  'panel-dock': 'panel-right',
  /** Direct transition: dock to the left edge (task 29.3). */
  'panel-dock-left': 'panel-left',
  /** Direct transition (task 29.3): `window` or `docked` → `bar`, fold it up to its header. */
  'panel-collapse': 'chevron-up',
  /** Direct transition (task 29.3): `docked` → `window`, float it off the edge. */
  'panel-float': 'picture-in-picture-2',
  /** Panels_Menu (task 29.3): the Toolbar item that reopens a closed panel. */
  'panels-menu': 'app-window',
  /** Hide_All_Toggle while the panels show; a Panels_Menu entry while its panel shows. */
  'panels-shown': 'eye',
  /** Hide_All_Toggle while the panels are hidden; a Panels_Menu entry while its panel is closed. */
  'panels-hidden': 'eye-off',
  /** Inspector Floating_Panel (its move-handle glyph): look closely at the Selection. */
  'panel-inspector': 'scan-search',
  /** Species Floating_Panel: the molecules on stage. */
  'panel-species': 'hexagon',
  /** Reaction log Floating_Panel. */
  'panel-reactions': 'scroll-text',
  /** Energy_Readout Floating_Panel: a gauge of the energy you've added. */
  'panel-energy': 'gauge',
  /** Move a Toolbar or Floating_Panel. */
  move: 'move',
  /** Drag handle on a horizontal bar. */
  handle: 'grip-horizontal',
  /** Toolbar autohide on: the bar is unpinned and fades when idle. */
  'autohide-on': 'pin-off',
  /** Toolbar autohide off: the bar stays pinned. */
  'autohide-off': 'pin',
  /** Fullscreen_Toggle while not in fullscreen: enter it. */
  'fullscreen-enter': 'maximize',
  /** Fullscreen_Toggle while in fullscreen: leave it. */
  'fullscreen-exit': 'minimize',
  /** Cloud_Mode button while Orbitals_Mode draws: an atom's orbits, for the orbital lobes. */
  'clouds-orbitals': 'atom',
  /** Cloud_Mode button while Density_Mode draws: overlapping discs, the summed density. */
  'clouds-density': 'blend',
  /** Cloud_Mode button while Combined_Mode draws (task 23.5): two layers, the lobes over the density (not `focal-depth`'s three). */
  'clouds-combined': 'layers-2',
  /** Toolbar_Overflow "more" button: the controls that do not fit the row. */
  more: 'ellipsis',
  /** Toolbar_Labels toggle (task 29.1): the text labels under the icons. */
  labels: 'tag',
  /** Toolbar_Handle grip (task 29.1): pull the autohidden Toolbar back down. */
  'toolbar-show': 'chevron-down',
  /** Search field (Lab_Gallery). */
  search: 'search',
  /** Close an overlay or panel (was ✕). */
  close: 'x',

  // ── Camera and view (Phase 2) ────────────────────────────────────────
  /** Focal_Slab depth control: stacked depth layers. */
  'focal-depth': 'layers',
  /** Zoom in. */
  'zoom-in': 'zoom-in',
  /** Zoom out. */
  'zoom-out': 'zoom-out',

  // ── Lab_Gallery categories (uiIconsGallery.js) ───────────────────────
  ...GALLERY_ICONS,
});
