/**
 * Lab_Coach — card at the bottom centre showing the current step instruction,
 * hint ladder, Show Me and Skip controls.
 * Design Component 13 / guided-labs task 3.21.
 * @module components/molecules/lab-coach/lab-coach
 */
import { define, html } from 'hybrids';

/** Dispatch a lab-coach event on the document. */
function dispatch(type, detail = {}) {
  document.dispatchEvent(new CustomEvent(`lab-coach:${type}`, { detail, bubbles: true }));
}

function onHint(host) {
  dispatch('hint');
}
function onShowMe(host) {
  dispatch('show-me');
}
function onSkip(host) {
  dispatch('skip');
}
function onCollapse(host) {
  host.collapsed = !host.collapsed;
}

function dots(steps, current, done) {
  if (!steps?.length) return '';
  return steps
    .map((s, i) => {
      const state = done?.includes(s.id) ? 'done' : i === current ? 'current' : 'upcoming';
      return `<span class="coach-dot coach-dot--${state}" aria-label="${s.title}: ${state}"></span>`;
    })
    .join('');
}

export default define({
  tag: 'lab-coach',

  /** The current lab object (has .steps, .goal). */
  lab: null,
  /** Current step index (0-based). */
  step: 0,
  /** Array of completed step ids. */
  done: { value: Object.freeze([]) },
  /** HintState { revealed, nudged }. */
  hints: { value: Object.freeze({ revealed: 0, nudged: false }) },
  /** Whether Show Me is the primary action. */
  showMePrimary: false,
  /** Whether the card is collapsed. */
  collapsed: false,

  render: {
    shadow: false,
    value: ({ lab, step, done, hints, showMePrimary, collapsed }) => {
      if (!lab) return html`<div hidden></div>`;
      const steps = lab.steps ?? [];
      const current = steps[step];
      if (!current) return html`<div hidden></div>`;
      const total = steps.length;
      const hintText = current.hints?.[hints.revealed - 1] ?? '';
      const nudge = hints.nudged && !showMePrimary;

      if (collapsed) {
        return html` <div
          id="labCoach"
          class="coach coach--collapsed"
          role="complementary"
          aria-label="Lab guide"
        >
          <button class="coach-summary" aria-expanded="false" onclick="${onCollapse}">
            Step ${step + 1} of ${total} · ${current.title}
          </button>
        </div>`;
      }

      return html` <div
        id="labCoach"
        class="coach"
        role="complementary"
        aria-label="Lab guide, step ${step + 1} of ${total}"
      >
        <div class="coach-header">
          <div class="coach-dots" role="list" aria-label="Steps">
            ${{ __html: dots(steps, step, done) }}
          </div>
          <span class="coach-step-label">Step ${step + 1} of ${total} · ${current.title}</span>
          <button class="coach-collapse" aria-label="Collapse guide" onclick="${onCollapse}">
            –
          </button>
        </div>
        <p class="coach-instruction">${current.instruction}</p>
        ${hintText ? html`<p class="coach-hint">${hintText}</p>` : ''}
        <div class="coach-actions">
          <button
            class="coach-hint-btn${nudge ? ' coach-hint-btn--nudge' : ''}"
            onclick="${onHint}"
            aria-label="${nudge ? 'Need a hint?' : 'Hint'}"
          >
            ${nudge ? 'Need a hint?' : 'Hint'}
          </button>
          <button
            class="coach-show-me${showMePrimary ? ' coach-show-me--primary' : ''}"
            onclick="${onShowMe}"
            aria-label="Show me"
          >
            Show me
          </button>
          <button class="coach-skip" onclick="${onSkip}" aria-label="Skip lab">Skip</button>
        </div>
        <div aria-live="polite" aria-atomic="true" class="coach-live"></div>
      </div>`;
    },
  },
});
