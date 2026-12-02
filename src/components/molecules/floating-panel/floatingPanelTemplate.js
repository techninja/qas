/**
 * `<floating-panel>` markup (split from floating-panel.js): the panel root
 * placed floating or in its dock slot, the Panel_Header (move handle,
 * title, state button, optional close button), the body, and the window
 * resize grip, with the state-button and close handlers.
 *
 * The root carries the drag handlers, so the whole Panel_Header drags
 * (floatingPanelDrag.js decides what counts as the header in each state).
 * @module components/molecules/floating-panel/floatingPanelTemplate
 */
import { html, dispatch } from 'hybrids';
import { nextPanelState } from '#utils/panelState.js';
import { setState } from './floatingPanelPlace.js';
import { onDragEnd, onDragMove, onDragStart, onHandleKey } from './floatingPanelDrag.js';
import { onGripEnd, onGripMove, onGripReset, onGripStart } from './floatingPanelResize.js';

/**
 * @typedef {import('./floatingPanelPlace.js').PanelHost
 *   & { label: string, icon: string, closable: boolean }} FloatingPanelHost
 */

/** The state button's action and Icon_Set glyph per current Panel_State. */
const ACTIONS = {
  bar: { verb: 'Open', icon: 'panel-open' },
  window: { verb: 'Dock', icon: 'panel-dock' },
  docked: { verb: 'Minimize', icon: 'panel-minimize' },
};

/** Keyed so a name change mounts a fresh `app-icon` (it resolves once). */
const glyph = (/** @type {string} */ name) =>
  [name].map((n) => html`<app-icon name="${n}"></app-icon>`.key(n));

/** @param {FloatingPanelHost} host */
const cycle = (host) => setState(host, nextPanelState(host.state));

/** @param {FloatingPanelHost} host */
function close(host) {
  setState(host, 'bar');
  dispatch(host, 'close', { bubbles: true });
}

/** Inline placement: floating at (x, y), or in its dock slot. @param {FloatingPanelHost} host */
function place({ state, x, y, dock, h, dockTop, dockHeight }) {
  if (state !== 'docked') {
    const sized = state === 'window' && h > 0;
    return { left: `${x}px`, top: `${y}px`, height: sized && `${h}px`, maxHeight: sized && '100%' };
  }
  const edge = dock === 'left' ? { left: '0px' } : { right: '0px' };
  return { ...edge, top: `${dockTop}px`, height: dockHeight > 0 && `${dockHeight}px` };
}

/** @param {FloatingPanelHost} host */
export function panelTemplate(host) {
  const { state, label } = host;
  const action = ACTIONS[state];
  const docked = state === 'docked' && host.dock;
  return html`
    <section class="fp" data-fp-root data-state="${state}" data-dock="${docked}"
      data-dragging="${host.dragging}" role="region" aria-label="${label}" style="${place(host)}"
      onpointerdown="${onDragStart}" onpointermove="${onDragMove}" onpointerup="${onDragEnd}"
      onpointercancel="${onDragEnd}" onlostpointercapture="${onDragEnd}">
      <div class="fp-head">
        <button type="button" class="fp-btn fp-handle" data-fp-handle aria-label="${`Move ${label}`}"
          title="Drag the header to move, or focus here and use the arrow keys"
          onkeydown="${onHandleKey}">${glyph(host.icon || 'handle')}</button>
        <span class="fp-title">${label}</span>
        <button type="button" class="fp-btn" data-fp-state aria-label="${`${action.verb} ${label}`}"
          title="${`${action.verb} ${label}`}" onclick="${cycle}">${glyph(action.icon)}</button>
        ${host.closable && state !== 'bar' && html`
          <button type="button" class="fp-btn" data-fp-close aria-label="${`Close ${label}`}"
            title="${`Close ${label}`}" onclick="${close}">${glyph('close')}</button>
        `}
      </div>
      <div class="fp-body" data-fp-body></div>
      <div class="fp-grip" data-fp-grip data-fp-nodrag aria-hidden="true" hidden="${state !== 'window'}"
        title="Drag to resize, double-click to fit the content" onpointerdown="${onGripStart}"
        onpointermove="${onGripMove}" onpointerup="${onGripEnd}" onpointercancel="${onGripEnd}"
        ondblclick="${onGripReset}"></div>
    </section>
  `;
}
