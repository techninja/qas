/**
 * Orbital label atom: the persistent, unobtrusive corner tag that marks the
 * Splat_Renderer's electron clouds as illustrative (canvas-first-ui
 * Req 21.5, 30.19, 30.23). The Physics_Kernel is classical and carries no
 * electrons; the clouds are drawn from Slater-type valence orbitals on the
 * simulated atoms. `mode` is the Cloud_Mode drawn (splatMixtures.js
 * CLOUD_MODES; 'orbitals', the default, or 'density').
 * @module components/atoms/orbital-label
 */
import { html, define } from 'hybrids';

const KERNEL = 'The physics kernel is classical and carries no electrons. ';
/** Label text by Cloud_Mode. */
export const LABEL_TEXTS = Object.freeze({
  orbitals: 'Orbitals: illustrative (classical kernel)',
  density: 'Electron density: illustrative (classical kernel)',
});
/** The reason given with the label (its accessible name), by Cloud_Mode. */
export const LABEL_DETAILS = Object.freeze({
  orbitals:
    KERNEL +
    'The lobes are textbook valence orbitals, and hybrid orbitals (sp, sp², sp³) chosen from ' +
    'the bonds, fitted from Slater-type orbitals and drawn on the simulated atoms, with the ' +
    'phase in two colours: orange for +, blue for −.',
  density:
    KERNEL +
    'The cloud is the sum of each atom’s Slater-type valence density drawn on the simulated ' +
    'atoms, sized and coloured by their partial charge, with a little extra density between ' +
    'bonded atoms.',
});
/** The default Cloud_Mode's (Orbitals_Mode) label and reason. */
export const LABEL_TEXT = LABEL_TEXTS.orbitals;
export const LABEL_DETAIL = LABEL_DETAILS.orbitals;

/** @param {string} mode */
const keyOf = (mode) => (mode === 'density' ? 'density' : 'orbitals');

export default define({
  tag: 'orbital-label',
  mode: 'orbitals',
  render: {
    value: ({ mode }) => {
      const k = keyOf(mode);
      return html`
        <span class="orbital-label" role="note" aria-label="${LABEL_TEXTS[k]}. ${LABEL_DETAILS[k]}">
          ${LABEL_TEXTS[k]}
        </span>
      `;
    },
    shadow: false,
  },
});
