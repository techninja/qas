/**
 * Current_Experiment_Chip — always-visible chip over the canvas that names
 * the loaded experiment and its progress, and opens the Experiment_Details.
 *
 * Design Component 3 / guided-labs task 1.6.
 * @module components/molecules/experiment-chip/experiment-chip
 */
import { define, html } from 'hybrids';
import { currentEntry, onEntryChange } from '#sim/experimentState.js';
import { chipFace } from '#sim/experimentChipFace.js';
import { chipAnchor } from '#sim/experimentChipAnchor.js';

const MIN_SIZE = 44;

function obstacles() {
  return ['appToolbar', 'modeChip', 'labCoach']
    .map((id) => document.getElementById(id)?.getBoundingClientRect())
    .filter(Boolean)
    .map((r) => ({ x: r.left, y: r.top, w: r.width, h: r.height }));
}

function reposition(host) {
  const rect = host.getBoundingClientRect();
  const pos = chipAnchor(
    { w: Math.max(rect.width, 120), h: Math.max(rect.height, MIN_SIZE) },
    { w: window.innerWidth, h: window.innerHeight },
    obstacles(),
  );
  host.style.top = `${pos.top}px`;
  host.style.left = `${pos.left}px`;
}

export default define({
  tag: 'experiment-chip',

  // Reactive property: holds the current ChipFace. The connect callback
  // subscribes to experiment-change and calls invalidate so Hybrids
  // re-evaluates the getter and re-renders.
  face: {
    value: () => chipFace(currentEntry()),
    connect(host, key, invalidate) {
      const off = onEntryChange(() => invalidate());
      const onResize = () => requestAnimationFrame(() => reposition(host));
      window.addEventListener('resize', onResize, { passive: true });
      // Also reposition when the toolbar moves or autohides
      const onToolbar = () => requestAnimationFrame(() => reposition(host));
      document.addEventListener('toolbar-move', onToolbar, { passive: true });
      document.addEventListener('toolbar-autohide', onToolbar, { passive: true });
      return () => {
        off();
        window.removeEventListener('resize', onResize);
        document.removeEventListener('toolbar-move', onToolbar);
        document.removeEventListener('toolbar-autohide', onToolbar);
      };
    },
    observe(host) {
      // Defer reposition until after the toolbar has had a chance to paint
      setTimeout(() => reposition(host), 0);
    },
  },

  // Open/close the Experiment_Details on click or Enter/Space
  _click: {
    value: false,
    connect(host) {
      function toggle() {
        const det = document.getElementById('experimentDetails');
        if (det) det.open = !det.open;
      }
      const onClick = () => toggle();
      const onKey = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggle();
        }
      };
      host.addEventListener('click', onClick);
      host.addEventListener('keydown', onKey);
      return () => {
        host.removeEventListener('click', onClick);
        host.removeEventListener('keydown', onKey);
      };
    },
  },

  render: {
    value: ({ face }) => {
      const dashOffset =
        face.ringTotal > 0 ? 2 * Math.PI * 8 * (1 - face.ringDone / face.ringTotal) : 0;

      return html`
        ${
          face.ringTotal > 0 &&
          html`
            <svg class="ec-ring" viewBox="0 0 20 20" aria-hidden="true" width="18" height="18">
              <circle
                cx="10"
                cy="10"
                r="8"
                fill="none"
                stroke="currentColor"
                stroke-opacity="0.2"
                stroke-width="2.5"
              ></circle>
              <circle
                cx="10"
                cy="10"
                r="8"
                fill="none"
                stroke="currentColor"
                stroke-width="2.5"
                stroke-dasharray="${2 * Math.PI * 8}"
                stroke-dashoffset="${dashOffset}"
                stroke-linecap="round"
                transform="rotate(-90 10 10)"
              ></circle>
            </svg>
          `
        }
        ${face.dot && html`<span class="ec-dot ec-dot--${face.dot}" aria-hidden="true"></span>`}
        <span class="ec-label">${face.label || '…'}</span>
      `;
    },
    shadow: false,
  },
});
