/**
 * The layer-off note on the Inspector's stability line (subatomic-expansion
 * task 13.7, Req 43.7, 43.8; design D26, Component 25, OD20). A radioactive
 * nuclide placed or shown while the Subatomic_Layer is off keeps its
 * composition and does not decay (Req 1.5), so its tabulated stability line
 * adds "decay is off: the subatomic layer is off", and its tooltip says how
 * to turn the layer on. Nothing here turns it on: the user does, with the
 * Developer_Drawer's Subatomic layer switch or, once canvas-first-ui builds
 * it, the Inspector's Subatomic toggle.
 *
 * Hook for canvas-first-ui (its Subatomic toggle in the Inspector): the
 * note is the text of `#inspStability`, in the composition header's span
 * with `#inspStabilityTag`; `inspectorCompPanel.js` sets `data-decay="off"`
 * on `#inspStability` while the note shows. The toggle mounts in that span,
 * after the tag, and the note then sits beside it; `DECAY_OFF_WHY` names the
 * drawer switch until then. A nuclide that will not decay with the layer on
 * either (`noDecay`, `inspectorCompNoDecay.js`) gets no note. Pure.
 * @module sim/inspectorCompLayer
 */

/** The note (Req 43.7). */
export const DECAY_OFF_NOTE = 'decay is off: the subatomic layer is off';
/** What the tooltip adds. */
export const DECAY_OFF_WHY =
  'Radioactive decay runs only with the subatomic layer on; placing a radioactive atom does not ' +
  'turn it on. Turn it on with the Developer drawer’s Subatomic layer switch.';

/**
 * The stability fields `v` with the note while the layer is off, for a
 * radioactive nuclide that the layer would decay; `decayOff` says whether
 * the note shows.
 * @template {{ stability: string, tone: string, stabilityTitle: string, noDecay?: boolean }} V
 * @param {V} v @param {boolean} layerOn
 * @returns {V & { decayOff: boolean }}
 */
export function layerFields(v, layerOn) {
  if (layerOn || v.tone !== 'radioactive' || v.noDecay) return { ...v, decayOff: false };
  return {
    ...v,
    stability: `${v.stability} · ${DECAY_OFF_NOTE}`,
    stabilityTitle: `${v.stabilityTitle} ${DECAY_OFF_WHY}`,
    decayOff: true,
  };
}
