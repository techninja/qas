/**
 * `<floating-panel>` markup (split from floating-panel.js): the panel root
 * placed floating or in its dock slot, the Panel_Header (the move handle with
 * its Panel_Grip, the title, the direct-transition buttons, and the close
 * button: floatingPanelButtons.js, task 29.3), the body, and the window
 * resize grip.
 *
 * The root carries the drag handlers, so the whole Panel_Header drags
 * (floatingPanelDrag.js decides what counts as the header in each state).
 * @module components/molecules/floating-panel/floatingPanelTemplate
 */
import { html } from 'hybrids';
import { onDragEnd, onDragMove, onDragStart } from './floatingPanelDrag.js';
import { onGripEnd, onGripMove, onGripReset, onGripStart } from './floatingPanelResize.js';
import { headButtons, moveHandle } from './floatingPanelButtons.js';

/**
 * @typedef {import('./floatingPanelPlace.js').PanelHost
 *   & { label: string, icon: string, closable: boolean }} FloatingPanelHost
 */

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
  const docked = state === 'docked' && host.dock;
  return html`
    <section
      class="fp"
      data-fp-root
      data-state="${state}"
      data-dock="${docked}"
      data-dragging="${host.dragging}"
      role="region"
      aria-label="${label}"
      style="${place(host)}"
      onpointerdown="${onDragStart}"
      onpointermove="${onDragMove}"
      onpointerup="${onDragEnd}"
      onpointercancel="${onDragEnd}"
      onlostpointercapture="${onDragEnd}"
    >
      <div class="fp-head">
        ${moveHandle(/** @type {any} */ (host))}
        <span class="fp-title">${label}</span>
        ${headButtons(/** @type {any} */ (host))}
      </div>
      <div class="fp-body" data-fp-body></div>
      <div
        class="fp-grip"
        data-fp-grip
        data-fp-nodrag
        aria-hidden="true"
        hidden="${state !== 'window'}"
        title="Drag to resize, double-click to fit the content"
        onpointerdown="${onGripStart}"
        onpointermove="${onGripMove}"
        onpointerup="${onGripEnd}"
        onpointercancel="${onGripEnd}"
        ondblclick="${onGripReset}"
      ></div>
    </section>
  `;
}
