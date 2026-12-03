/**
 * Orbital label atom: the persistent, unobtrusive corner tag that marks the
 * Splat_Renderer's electron clouds as illustrative (canvas-first-ui
 * Req 21.5). The Physics_Kernel is classical and carries no electrons; the
 * clouds are drawn from Slater-type valence orbitals on the simulated atoms.
 * @module components/atoms/orbital-label
 */
import { html, define } from 'hybrids';

export const LABEL_TEXT = 'Electron clouds: illustrative (classical kernel)';
export const LABEL_DETAIL =
  'The physics kernel is classical and carries no electrons. The clouds are ' +
  'Slater-type valence orbitals drawn on the simulated atoms, sized and ' +
  'coloured by their partial charge.';

export default define({
  tag: 'orbital-label',
  render: {
    value: () => html`
      <span class="orbital-label" role="note" aria-label="${LABEL_TEXT}. ${LABEL_DETAIL}">
        ${LABEL_TEXT}
      </span>
    `,
    shadow: false,
  },
});
