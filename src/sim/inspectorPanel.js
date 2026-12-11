/**
 * Inspector Floating_Panel (canvas-first-ui Req 5.4): the selected molecule
 * and the marked atom shown together, read from the Selection
 * (`SimState.selectedMoleculeIds` / `selectedAtomId`) and the snapshot
 * mirror in SimState. Nothing here calls the kernel.
 *
 * `renderInspectors` (inspectorMolecule.js) calls `renderSelectionInspector`
 * at ~10 Hz so the panel follows the Selection whatever changed it (a tap, a
 * bond breaking, a scene load); it touches the DOM only when the view's
 * change key differs. `updateInspectorUI` (ui.js) forces a render after an
 * atom edit. What to show is decided by the pure `inspectorSelection.js`.
 * @module sim/inspectorPanel
 */
import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { classifyCluster } from '#data/moleculeClassifier.js';
import { asDrawn } from '#sim/atomDraw.js';
import { getAtomById } from '#sim/atomManager.js';
import { setText } from '#sim/inspectorAtom.js';
import { forgetShownAtom, renderCompCard } from '#sim/inspectorCompPanel.js';
import { clusterIds } from '#pages/sandbox/sandboxFieldCluster.js';
import {
  atomScope,
  inspectorView,
  moleculeModel,
  summaryText,
  viewKey,
} from '#sim/inspectorSelection.js';

/** Change key of the last render; '' forces the first one. */
let lastKey = '';

/** @param {string} id @param {boolean} on */
function show(id, on) {
  const el = document.getElementById(id);
  if (el && el.hidden === on) el.hidden = !on;
}

/**
 * Fill the atom section: the element card and the composition section from
 * the atom's Snapshot composition (`inspectorCompPanel.js`, subatomic task
 * 1.13). An atom without one (a page atom the worker has not added yet)
 * gets the element card from its page fields and an empty composition.
 * @param {import('#sim/atomManager.js').Atom} atom
 */
export function renderAtomCard(atom) {
  if (renderCompCard(/** @type {any} */ (atom))) return;
  const el = ELEMENTS[atom.symbol];
  if (!el) return;
  setText('inspMassSup', String(atom.mass));
  setText('inspSymbol', atom.symbol === 'H' && atom.mass === 2 ? 'D' : atom.symbol);
  setText('inspName', el.isotopeNames?.[atom.mass] || `${el.name}-${atom.mass}`);
  setText('inspChargeBadge', `q = ${atom.charge > 0 ? '+' : ''}${atom.charge}`);
  setText('inspConfig', `${el.config} · χ = ${el.chi > 0 ? el.chi.toFixed(2) : 'Inert'}`);
  setText('inspMassVal', `${atom.mass.toFixed(1)} u`);
}

/**
 * Show the current Selection in the Inspector: the empty hint, or the
 * molecule and the atom sections together, plus the one-line `bar` summary.
 * @param {boolean} [force] - render even when the change key is unchanged
 * @returns {import('#sim/inspectorSelection.js').InspectorView}
 */
export function renderSelectionInspector(force = false) {
  const sel = { moleculeIds: SimState.selectedMoleculeIds, atomId: SimState.selectedAtomId };
  const view = inspectorView(sel, getAtomById, clusterIds);
  const key = viewKey(view);
  if (!force && key === lastKey) return view;
  lastKey = key;
  show('inspEmpty', view.kind === 'none');
  show('inspDetail', view.kind !== 'none');
  if (view.kind === 'none') {
    setText('inspSummary', summaryText(view));
    forgetShownAtom();
    return view;
  }
  const info = classifyCluster(asDrawn(view.moleculeIds.map(getAtomById).filter(Boolean)));
  const m = moleculeModel(view, info);
  setText('inspMolScope', m.scope);
  setText('inspMolName', m.name);
  setText('inspMolFormula', m.formula);
  setText('inspMolAtoms', m.count);
  setText('inspMolDesc', m.desc);
  const wiki = /** @type {HTMLAnchorElement | null} */ (document.getElementById('inspMolWiki'));
  if (wiki) {
    wiki.hidden = !m.wiki;
    if (m.wiki) wiki.href = m.wiki;
  }
  setText('inspAtomScope', atomScope(view));
  renderAtomCard(/** @type {any} */ (view.atom));
  setText('inspSummary', summaryText(view, info));
  return view;
}
