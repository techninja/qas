/**
 * The Inspector's composition buttons (subatomic-expansion task 1.13, Req
 * 5.4, 5.5): −/+ proton, neutron and electron on the atom the composition
 * section shows. A press sends exactly one `tickle` Command (`wasmTickle` →
 * `simClient.tickle(id, op)`); the Sim_Worker queues the op for its next
 * frame boundary and the next Snapshot shows the change. No atom property
 * changes on the main thread and no kernel function is called here.
 *
 * While the Subatomic_Layer is off, or the section shows no composition, the
 * buttons are `aria-disabled` but stay focusable and tappable, as the
 * toolbar's (canvas-first-ui task 31.2): a tap or a key press runs nothing
 * and the status line (`#inspCompWhy`) says why. A rejected op shows its
 * reason there ("Not in the nuclide table: ⁴H"); an op queued while the sim
 * is paused says it waits for the next step. `onCompositionChange` hooks
 * the Tool_Channel's blip (sandboxAudioTool.js) to a queued op.
 * @module sim/inspectorCompButtons
 */
import SimState from '#store/SimState.js';
import { wasmTickle } from '#sim/wasmBridgeCommands.js';
import { subatomicOn } from '#sim/wasmBridgeComp.js';
import { shownAtom } from '#sim/inspectorCompPanel.js';
import { LAYER_OFF_WHY, tickleReason } from '#sim/inspectorComp.js';

/** Why the buttons are disabled with no composition shown. */
export const NO_COMP_WHY = 'Select an atom in the simulation to change its composition';
/** Status line after an op is queued while the sim is paused. */
export const QUEUED_PAUSED = 'Queued: it applies at the next step';

/** @typedef {{ id: number, op: string, comp: import('#sim/inspectorComp.js').CompRecord }} CompChange */
/** @type {Set<(c: CompChange) => void>} */
const listeners = new Set();
/**
 * Call `fn` after each op the Sim_Worker queued. @param {(c: CompChange) => void} fn
 * @returns {() => void} unsubscribe
 */
export function onCompositionChange(fn) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** Why the buttons cannot act now, or '' when they can. */
export function compDisabledWhy() {
  const { comp } = shownAtom();
  if (!comp) return NO_COMP_WHY;
  return subatomicOn() ? '' : LAYER_OFF_WHY;
}

/** @param {Document | Element} root @param {string} text */
function explain(root, text) {
  const el = root.querySelector('#inspCompWhy');
  if (el && el.textContent !== text) el.textContent = text;
}

/** Last disabled reason, atom and composition: a change of any clears a stale status line. */
let last = '';

/**
 * Set the buttons' `aria-disabled` and reason from the layer state and the
 * shown atom (the Inspector's 10 Hz refresh).
 * @param {Document | Element} [root]
 */
export function refreshCompButtons(root = document) {
  const why = compDisabledWhy();
  const { id, comp } = shownAtom();
  const key = `${why}|${id}|${comp ? `${comp.z},${comp.n},${comp.ne}` : ''}`;
  if (key !== last) explain(root, '');
  last = key;
  for (const b of root.querySelectorAll('[data-comp-op]')) {
    const v = why ? 'true' : 'false';
    if (b.getAttribute('aria-disabled') !== v) b.setAttribute('aria-disabled', v);
    if (why) b.setAttribute('title', why);
    else b.removeAttribute('title');
  }
}

/**
 * Press composition button `btn`: explain why it is disabled, or send one
 * `tickle` and show the reply. Resolves the reply (`'ok'`, a reason, or
 * null without a worker), or null when disabled.
 * @param {HTMLElement} btn @param {Document | Element} [root]
 * @returns {Promise<string | null>}
 */
export async function pressComp(btn, root = document) {
  const why = compDisabledWhy();
  const { id, comp } = shownAtom();
  const op = btn.dataset.compOp ?? '';
  if (why || id === null || !comp) {
    explain(root, why || NO_COMP_WHY);
    return null;
  }
  const r = await wasmTickle(id, op);
  if (r !== 'ok') explain(root, tickleReason(r, comp, op));
  else {
    explain(root, SimState.paused ? QUEUED_PAUSED : '');
    for (const fn of listeners) fn({ id, op, comp });
  }
  return r;
}

/**
 * Bind the buttons inside `#inspCompRow` (one delegated click listener).
 * @param {Document | Element} [root]
 */
export function bindCompButtons(root = document) {
  root.querySelector('#inspCompRow')?.addEventListener('click', (e) => {
    const btn = /** @type {Element | null} */ (e.target)?.closest?.('[data-comp-op]');
    if (btn) void pressComp(/** @type {HTMLElement} */ (btn), root);
  });
  refreshCompButtons(root);
}
