/**
 * The Mode_Chip over the canvas (canvas-first-ui tasks 30.1, 30.2; Req 37.11,
 * 37.12, 37.14, 37.15; design §30): a small pill naming the editing mode,
 * "Placing O" or, in warning red, "Erasing", shown exactly while the
 * Place_Tool or the Erase_Tool is active (`modeChipFace`), whether the
 * Toolbar is shown or autohidden; and "Emitting α" (a Neutron_Source kind,
 * task 3.32: "Emitting n thermal", "Emitting p 20 MeV") or "Counting" while a
 * Radiation Tool is (subatomic task 3.13, Req 17.8), or "Subatomic layer
 * off" while the scene has the layer off.
 *
 * - Where: in `#toolbarMount`, before the `app-toolbar`, so the bar and its
 *   popovers draw over it; at the top edge the Toolbar docks to, 4.5 rem
 *   down, just under the docked bar (52–58 px tall from 8 px) and the
 *   Toolbar_Handle, its right edge 4 px left of their centre axis: the
 *   default right-hand panel column starts at that axis on a 768 px tablet,
 *   so the chip never covers a panel title there, and it stays clear of the
 *   Scale_Bar's bottom-left corner.
 * - View only (Req 37.14): `pointer-events: none` on the chip and its pill,
 *   so a tap on it reaches the canvas and the active Tool beneath; it sends
 *   no Command.
 * - A polite status message (Req 37.15): the chip is a `role="status"` live
 *   region that stays in the document; its pill shows the face's text and is
 *   emptied and not displayed while no editing Tool is active.
 * - It re-renders on every `toolchange` (bubbling from the toolbar), every
 *   PALETTE_EVENT (the armed element changed), SOURCE_EVENT (the armed
 *   source changed), and RADIATION_GATE_EVENT (the layer turned on or off).
 * @module pages/sandbox/sandboxModeChip
 */
import "#atoms/app-icon/app-icon.js";
import { modeChipFace } from "#utils/modeChip.js";
import { pointerTrapTool } from "#pages/sandbox/sandboxFieldPointer.js";
import { PALETTE_EVENT, armed } from "#pages/sandbox/sandboxPalette.js";
import {
  SOURCE_EVENT,
  armedSource,
} from "#pages/sandbox/sandboxFieldRadiationSource.js";
import {
  PHOTON_WAVELENGTH_EVENT,
  photonWavelength,
} from "#pages/sandbox/sandboxFieldRadiationPhoton.js";
import {
  ELECTRON_ENERGY_EVENT,
  electronEnergy,
} from "#pages/sandbox/sandboxFieldRadiationElectron.js";
import {
  RADIATION_GATE_EVENT,
  radiationWhy,
} from "#pages/sandbox/sandboxFieldRadiationGate.js";

/** Id of the Mode_Chip element. */
export const MODE_CHIP_ID = "modeChip";

/** The chip: under the docked bar, ending 4 px left of its axis, never a pointer target. */
const CHIP_CSS =
  "position:absolute;top:4.5rem;left:50%;translate:calc(-100% - 0.25rem) 0;pointer-events:none";
/** The pill: the face's icon and text in its tint, on the bar's dark glass. */
const PILL_CSS = [
  "align-items:center;gap:0.375rem;padding:0.25rem 0.75rem 0.25rem 0.5rem",
  "border:1px solid currentcolor;border-radius:999px;background:rgb(2 6 23 / 85%)",
  "box-shadow:0 4px 12px rgb(0 0 0 / 35%);font:600 13px/1.5 system-ui,sans-serif",
  "white-space:nowrap;pointer-events:none",
].join(";");

/** The property, not the attribute: app-icon reads `name` when it connects. @param {Document} doc @param {string} name */
function icon(doc, name) {
  const i = Object.assign(doc.createElement("app-icon"), { name });
  i.setAttribute("aria-hidden", "true");
  return i;
}

/**
 * Draw the face `f` on the chip made by `mountModeChip`.
 * @param {HTMLElement} chip @param {import('#utils/modeChip.js').ModeChipFace} f
 */
export function renderModeChip(chip, f) {
  const pill = /** @type {HTMLElement} */ (chip.firstElementChild);
  const [glyph, text] = /** @type {[any, HTMLElement]} */ ([...pill.children]);
  pill.hidden = !f.shown;
  pill.style.display = f.shown ? "flex" : "none";
  pill.style.color = f.tint;
  if (text.textContent !== f.text) text.textContent = f.text;
  // app-icon resolves its glyph once, on connect: a new name needs a new element.
  if (f.icon && glyph.name !== f.icon)
    glyph.replaceWith(icon(chip.ownerDocument, f.icon));
}

/**
 * Mount the Mode_Chip in `mount` (the page's `#toolbarMount`) and keep it in
 * step with the active Tool and the armed element.
 * @param {Document} [doc] @param {HTMLElement | null} [mount]
 * @returns {HTMLElement | null} the chip, or null with no mount
 */
export function mountModeChip(
  doc = document,
  mount = doc.getElementById("toolbarMount"),
) {
  if (!mount) {
    console.warn("[qas] mountModeChip: no #toolbarMount");
    return null;
  }
  let chip = doc.getElementById(MODE_CHIP_ID);
  if (!chip) {
    chip = Object.assign(doc.createElement("div"), { id: MODE_CHIP_ID });
    chip.setAttribute("role", "status");
    chip.setAttribute("aria-live", "polite");
    chip.style.cssText = CHIP_CSS;
    const pill = Object.assign(doc.createElement("span"), {
      className: "mode-chip-pill",
    });
    pill.style.cssText = PILL_CSS;
    pill.append(icon(doc, "place"), doc.createElement("span"));
    chip.append(pill);
    mount.prepend(chip);
  }
  const el = chip;
  // A nucleon kind (task 3.32) names its spectrum or energy: "Emitting n thermal", "Emitting p 20 MeV".
  const rad = () => ({
    source: armedSource().mode ?? armedSource().glyph,
    photon: `${photonWavelength()} nm`,
    electron: `${electronEnergy()} keV`,
    layerOn: !radiationWhy(),
  });
  const render = () =>
    renderModeChip(
      el,
      modeChipFace(pointerTrapTool().tool().id, armed().symbol, rad()),
    );
  for (const ev of [
    "toolchange",
    PALETTE_EVENT,
    SOURCE_EVENT,
    PHOTON_WAVELENGTH_EVENT,
    ELECTRON_ENERGY_EVENT,
    RADIATION_GATE_EVENT,
  ])
    doc.addEventListener(ev, render);
  render();
  return chip;
}
