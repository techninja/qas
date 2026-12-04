/**
 * Orbital label atom: the persistent, unobtrusive corner tag that marks the
 * Splat_Renderer's electron clouds as illustrative (canvas-first-ui
 * Req 21.5, 30.19, 30.23, 31.26). The Physics_Kernel is classical and
 * carries no electrons; the clouds are drawn from Slater-type valence
 * orbitals on the simulated atoms. `mode` is the Cloud_Mode drawn
 * (splatCloudMode.js CLOUD_MODES; 'combined', the default since task 23.5,
 * 'orbitals' or 'density'). Its tooltip (`title`) and accessible name give
 * the reason and the display mapping (Req 31.11, task 23.2: splatDisplay.js;
 * the Combined_Mode backdrop: splatBackdrop.js), from the mapping's own
 * numbers.
 * @module components/atoms/orbital-label
 */
import { html, define } from 'hybrids';
import { DISPLAY } from '#sim/splat/splatDisplay.js';
import { LOBE_STYLE } from '#sim/splat/splatLobeStyle.js';
import { BACKDROP } from '#sim/splat/splatBackdrop.js';
import { DEFAULT_CLOUD_MODE, cloudModeOf } from '#sim/splat/splatCloudMode.js';

const KERNEL = 'The physics kernel is classical and carries no electrons. ';
const pc = (/** @type {number} */ x) => `${Math.round(100 * x)} %`;
/** Label text by Cloud_Mode. */
export const LABEL_TEXTS = Object.freeze({
  orbitals: 'Orbitals: illustrative (classical kernel)',
  density: 'Electron density: illustrative (classical kernel)',
  combined: 'Orbitals + density: illustrative (classical kernel)',
});
const LOBE_NOTE =
  `each lobe is scaled to its own peak and outlined at ${pc(LOBE_STYLE.iso)} of it; ` +
  'its fill is brighter the denser its atom’s cloud (a log scale, at least ' +
  `${pc(DISPLAY.floor)}), so a diffuse orbital such as sodium’s 3s is large but dim.`;
/** The display mapping by Cloud_Mode (Req 31.11), the last line of the tooltip. */
export const DISPLAY_NOTES = Object.freeze({
  orbitals: `Display: ${LOBE_NOTE}`,
  density:
    'Display: each atom’s cloud is scaled to its own peak and drawn out to ' +
    `${pc(DISPLAY.edge)} of it, so its size reads however thin it is; its brightness shows its ` +
    `absolute density (a log scale, at least ${pc(DISPLAY.floor)}), so a diffuse atom such as ` +
    'sodium is large but dimmer than fluorine.',
  combined:
    `Display: the density backdrop is drawn at ${pc(BACKDROP.alpha)} opacity and ` +
    `${pc(BACKDROP.desat)} greyed, each atom’s cloud scaled to its own peak and drawn out to ` +
    `${pc(DISPLAY.edge)} of it; ${LOBE_NOTE}`,
});
const LOBES =
  'The lobes are textbook valence orbitals, and hybrid orbitals (sp, sp², sp³) chosen from ' +
  'the bonds, fitted from Slater-type orbitals and drawn on the simulated atoms, with the ' +
  'phase in two colours: orange for +, blue for −. ';
/** The reason given with the label (its tooltip and accessible name), by Cloud_Mode. */
export const LABEL_DETAILS = Object.freeze({
  orbitals: KERNEL + LOBES + DISPLAY_NOTES.orbitals,
  density:
    KERNEL +
    'The cloud is the sum of each atom’s Slater-type valence density drawn on the simulated ' +
    'atoms, sized and coloured by their partial charge, with a little extra density between ' +
    `bonded atoms. ${DISPLAY_NOTES.density}`,
  combined:
    KERNEL +
    'A faint, greyed backdrop shows the total valence density, the sum of each atom’s ' +
    'Slater-type valence density; the orbital lobes are drawn over it, outlined. ' +
    LOBES +
    DISPLAY_NOTES.combined,
});
/** The default Cloud_Mode's (Combined_Mode, task 23.5) label and reason. */
export const LABEL_TEXT = LABEL_TEXTS[DEFAULT_CLOUD_MODE];
export const LABEL_DETAIL = LABEL_DETAILS[DEFAULT_CLOUD_MODE];

export default define({
  tag: 'orbital-label',
  mode: DEFAULT_CLOUD_MODE,
  render: {
    value: ({ mode }) => {
      const k = cloudModeOf(mode);
      return html`
        <span
          class="orbital-label"
          role="note"
          title="${LABEL_DETAILS[k]}"
          aria-label="${LABEL_TEXTS[k]}. ${LABEL_DETAILS[k]}"
        >
          ${LABEL_TEXTS[k]}
        </span>
      `;
    },
    shadow: false,
  },
});
