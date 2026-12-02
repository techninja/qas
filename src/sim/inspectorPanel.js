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
import { getAtomById } from '#sim/atomManager.js';
import { setText } from '#sim/inspectorAtom.js';
import { clusterIds } from '#pages/sandbox/sandboxFieldCluster.js';
import {
  atomScope,
  inspectorView,
  moleculeModel,
  summaryText,
  viewKey,
} from '#sim/inspectorSelection.js';

const BADGE = 'text-[10px] mono px-1.5 py-0.5 rounded';
const STABLE = `${BADGE} bg-emerald-500/15 text-emerald-300 border border-emerald-500/30`;
const UNSTABLE = `${BADGE} bg-amber-500/15 text-amber-300 border border-amber-500/30`;

/** Change key of the last render; '' forces the first one. */
let lastKey = '';

/** @param {string} id @param {boolean} on */
function show(id, on) {
  const el = document.getElementById(id);
  if (el && el.hidden === on) el.hidden = !on;
}

/**
 * Fill the atom section: element card, isotope and electron counts, stability.
 * @param {import('#sim/atomManager.js').Atom} atom
 */
export function renderAtomCard(atom) {
  const el = ELEMENTS[atom.symbol];
  if (!el) return;
  setText('inspMassSup', String(atom.mass));
  setText('inspSymbol', atom.symbol === 'H' && atom.mass === 2 ? 'D' : atom.symbol);
  setText('inspName', el.isotopeNames?.[atom.mass] || `${el.name}-${atom.mass}`);
  setText('inspChargeBadge', `q = ${atom.charge > 0 ? '+' : ''}${atom.charge}`);
  setText('inspConfig', `${el.config} · χ = ${el.chi > 0 ? el.chi.toFixed(2) : 'Inert'}`);
  setText('inspMassVal', `${atom.mass.toFixed(1)} u`);
  setText('inspNeutronCount', `${atom.neutrons} n⁰`);
  // Snapshot atoms carry no `electrons`; derive it from Z and the charge.
  const electrons = atom.electrons ?? el.Z - Math.round(atom.charge ?? 0);
  setText('inspElectronCount', `${electrons} e⁻`);
  const stable =
    el.isotopes.includes(atom.mass) && atom.mass !== 3 && atom.mass !== 14 && atom.mass !== 18;
  setText('inspStability', stable ? 'Stable Isotope' : 'Radioisotope / Unstable');
  const badge = document.getElementById('inspStability');
  if (badge) badge.className = stable ? STABLE : UNSTABLE;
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
    return view;
  }
  const info = classifyCluster(view.moleculeIds.map(getAtomById).filter(Boolean));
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
