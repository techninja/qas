/**
 * Atom Inspector: selected-atom charges from the Snapshot mirror in SimState.
 * The Nucleus_View and its nucleon zoom now own the former drawer quark view.
 * Nothing here calls the kernel (Requirements 9.7 and 61.7).
 * @module sim/inspectorAtom
 */

import SimState from "#store/SimState.js";
import { getAtomById } from "#sim/atomManager.js";
import { formatPartial, formatFormal } from "#sim/chargeFormat.js";

/** Set an element's text only when it changed (called several times per second). */
export function setText(id, text) {
  const el = document.getElementById(id);
  if (el && el.textContent !== text) el.textContent = text;
}

/** The selected atom, or the first atom when nothing is selected. */
export const inspectedAtom = () => getAtomById(SimState.selectedAtomId) || SimState.atoms[0];

/** Show partial charge and Formal_Charge from the latest Snapshot. */
export function renderAtomCharges() {
  const atom = inspectedAtom();
  setText("inspPartialQ", atom ? formatPartial(atom.qPartial ?? atom.charge) : "—");
  setText("inspFormalQ", atom ? formatFormal(atom.formal) : "—");
}
