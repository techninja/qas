/**
 * Current_Experiment_Chip — always-visible chip over the canvas that names
 * the loaded experiment and its progress, and opens the Experiment_Details.
 *
 * Always-on from Page_Ready. Subscribes to experiment-change events and
 * re-renders from the pure chipFace function. Positioned by chipAnchor
 * on resize and whenever obstacles change.
 *
 * Design Component 3 / guided-labs task 1.6.
 * @module components/molecules/experiment-chip/experiment-chip
 */
import { define } from 'hybrids';
import { currentEntry, onEntryChange } from '#sim/experimentState.js';
import { chipFace } from '#sim/experimentChipFace.js';
import { chipAnchor } from '#sim/experimentChipAnchor.js';

const MIN_SIZE = 44; // px — touch target minimum

/** Collect obstacle rects from the live DOM. */
function obstacles() {
  const ids = ['appToolbar', 'modeChip', 'labCoach'];
  return ids
    .map((id) => document.getElementById(id)?.getBoundingClientRect())
    .filter(Boolean)
    .map((r) => ({ x: r.left, y: r.top, w: r.width, h: r.height }));
}

/** Reposition the chip element. */
function reposition(host) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const rect = host.getBoundingClientRect();
  const pos = chipAnchor(
    { w: Math.max(rect.width, 120), h: Math.max(rect.height, MIN_SIZE) },
    { w: vw, h: vh },
    obstacles(),
  );
  host.style.top = `${pos.top}px`;
  host.style.left = `${pos.left}px`;
}

/** Render the chip's inner HTML from a ChipFace. */
function render(host, face) {
  if (!face.label && !face.loading) {
    host.hidden = true;
    return;
  }
  host.hidden = false;
  host.setAttribute('aria-label', face.accessibleName);

  // Progress ring SVG (shown only for labs)
  const ring =
    face.ringTotal > 0
      ? `<svg class="ec-ring" viewBox="0 0 20 20" aria-hidden="true" width="18" height="18">
           <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-opacity="0.2" stroke-width="2.5"/>
           <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="2.5"
             stroke-dasharray="${2 * Math.PI * 8}"
             stroke-dashoffset="${2 * Math.PI * 8 * (1 - face.ringDone / face.ringTotal)}"
             stroke-linecap="round" transform="rotate(-90 10 10)"/>
         </svg>`
      : '';

  // Status dot
  const dotClass =
    face.dot === 'green'
      ? 'ec-dot ec-dot--green'
      : face.dot === 'amber'
        ? 'ec-dot ec-dot--amber'
        : face.dot === 'pulse'
          ? 'ec-dot ec-dot--pulse'
          : '';
  const dot = dotClass ? `<span class="${dotClass}" aria-hidden="true"></span>` : '';

  host.innerHTML = `${ring}${dot}<span class="ec-label">${face.label}</span>`;
}

/** Connect: subscribe to entry changes and reposition on resize. */
function connect(host) {
  // Initial render
  render(host, chipFace(currentEntry()));
  requestAnimationFrame(() => reposition(host));

  const off = onEntryChange((entry) => {
    render(host, chipFace(entry));
    requestAnimationFrame(() => reposition(host));
  });

  const onResize = () => requestAnimationFrame(() => reposition(host));
  window.addEventListener('resize', onResize, { passive: true });

  return () => {
    off();
    window.removeEventListener('resize', onResize);
  };
}

export default define({
  tag: 'experiment-chip',
  render: { shadow: false },
  connect: { value: connect, connect },
});
