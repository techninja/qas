/**
 * Floating_Panel header controls (canvas-first-ui task 29.3; Req 40.1–40.3,
 * 40.7, 17; design §33): the move handle with its Panel_Grip, and the
 * direct-transition and close buttons of the Panel_Header.
 *
 * - Move handle: a 44 px button holding the Panel_Grip (a 2 × 3 dot grip,
 *   floating-panel-head.css) beside the panel's icon, so the header reads as
 *   draggable. It drags with the header (floatingPanelDrag.js); its keys:
 *   the arrows nudge, Enter and Space cycle bar → window → docked → bar (the
 *   state cycle of Req 3.2 kept as the handle's keyboard path).
 * - Direct transitions: one button per other Panel_State (`directTargets`),
 *   each calling `setState` once, so no state is passed through (Req 40.3):
 *   Collapse (to `bar`), Open or Float (to `window`, from `bar` or
 *   `docked`), and Dock (to `docked`, its glyph the edge it would pick).
 *   Focus moves to the button that goes back, as the pressed one is gone.
 * - Close (`closable`): hides the panel and persists `closed` (closePanel).
 *
 * Every button is at least 44 × 44 CSS px with a smaller glyph inside, a
 * native button (focus, Enter, Space), and named by its action and the
 * panel label, e.g. "Dock Inspector" (Req 17.1, 17.2, 17.5, 40.7).
 * @module components/molecules/floating-panel/floatingPanelButtons
 */
import { html } from 'hybrids';
import { PANEL_STATES, directTargets, nextPanelState } from '#utils/panelState.js';
import { closePanel, setState } from './floatingPanelPlace.js';
import { onHandleKey } from './floatingPanelDrag.js';

/** @typedef {import('./floatingPanelPlace.js').PanelHost & { label: string, icon: string,
 *   closable: boolean, reopenHint: string, render: () => unknown }} ButtonHost */
/** @typedef {import('#utils/panelState.js').PanelState} PanelState */

/** Keyed so a name change mounts a fresh `app-icon` (it resolves once). @param {string} name */
export const glyph = (name) =>
  [name].map((n) => html`<app-icon name="${n}" aria-hidden="true"></app-icon>`.key(n));

/**
 * Verb, Icon_Set glyph, and tooltip of the button that sets `to`.
 * @param {ButtonHost} host @param {PanelState} to
 */
function face(host, to) {
  const { label } = host;
  if (to === 'bar')
    return { verb: 'Collapse', icon: 'panel-collapse', tip: `Collapse ${label} to its header` };
  if (to === 'window')
    return host.state === 'bar'
      ? { verb: 'Open', icon: 'panel-open', tip: `Open ${label} as a window` }
      : { verb: 'Float', icon: 'panel-float', tip: `Float ${label} as a window` };
  // `edge` is the side docking picks now (Req 3.9), kept by keepInBounds (floatingPanelPlace.js).
  const { edge } = host;
  const icon = edge === 'left' ? 'panel-dock-left' : 'panel-dock';
  return { verb: 'Dock', icon, tip: `Dock ${label} to the ${edge} edge` };
}

/**
 * Set `to` at once (Req 40.3); when the pressed button held focus, render
 * and give focus to the button that returns to the state just left.
 * @param {ButtonHost} host @param {PanelState} to
 */
function go(host, to) {
  const from = host.state;
  const focused = host.contains(host.ownerDocument.activeElement);
  setState(host, to);
  if (!focused) return;
  host.render();
  /** @type {HTMLElement | null} */ (host.querySelector(`[data-fp-to="${from}"]`))?.focus();
}

/** One click handler per target state, made once. */
const GO = Object.freeze(
  Object.fromEntries(PANEL_STATES.map((s) => [s, (/** @type {ButtonHost} */ host) => go(host, s)])),
);

/** Close; a click with no pointer detail came from a key. @param {ButtonHost} host @param {MouseEvent} e */
const onClose = (host, e) => closePanel(host, e.detail === 0);

/**
 * Enter and Space on the move handle cycle the Panel_State; the arrows nudge.
 * @param {ButtonHost} host @param {KeyboardEvent} e
 */
export function onHandleKeys(host, e) {
  if (e.key !== 'Enter' && e.key !== ' ') return onHandleKey(host, e);
  e.preventDefault();
  if (!e.repeat) setState(host, nextPanelState(host.state));
}

/** The move handle: the Panel_Grip and the panel's icon. @param {ButtonHost} host */
export const moveHandle = (host) => html`
  <button
    type="button"
    class="fp-btn fp-handle"
    data-fp-handle
    aria-label="${`Move ${host.label}`}"
    title="Drag the header to move; or focus here: the arrow keys move, Enter changes the view"
    onkeydown="${onHandleKeys}"
  >
    <span class="fp-panel-grip" data-fp-panel-grip aria-hidden="true"></span>
    ${glyph(host.icon || 'handle')}
  </button>
`;

/** @param {ButtonHost} host @param {PanelState} to */
function transition(host, to) {
  const f = face(host, to);
  return html`
    <button
      type="button"
      class="fp-btn fp-act"
      data-fp-to="${to}"
      aria-label="${`${f.verb} ${host.label}`}"
      title="${f.tip}"
      onclick="${GO[to]}"
    >
      ${glyph(f.icon)}
    </button>
  `.key(to);
}

/** The direct-transition buttons and, when `closable`, the close button. @param {ButtonHost} host */
export const headButtons = (host) => html`
  ${directTargets(host.state).map((to) => transition(host, to))}
  ${
    host.closable &&
    html`
      <button
        type="button"
        class="fp-btn fp-act fp-close"
        data-fp-close
        aria-label="${`Close ${host.label}`}"
        title="${`Close ${host.label} (reopen it from ${host.reopenHint})`}"
        onclick="${onClose}"
      >
        ${glyph('close')}
      </button>
    `
  }
`;
