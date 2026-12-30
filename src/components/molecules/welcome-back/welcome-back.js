/**
 * Welcome_Back_Card: shown on return visits when there is an unfinished lab.
 * Offers Continue, Pick a lab, and Free play.
 * Design Component 18 / guided-labs task 3.24.
 * @module components/molecules/welcome-back/welcome-back
 */
import { define, html } from 'hybrids';

function dispatch(type, detail = {}) {
  document.dispatchEvent(new CustomEvent(`welcome-back:${type}`, { detail, bubbles: true }));
}

const onContinue = (host) => dispatch('continue', { id: host.labId });
const onPick = (host) => dispatch('pick');
const onFree = (host) => dispatch('free');

export default define({
  tag: 'welcome-back',

  labId: '',
  labTitle: '',
  hidden: true,

  render: {
    shadow: false,
    value: ({ labId, labTitle, hidden }) => {
      if (hidden || !labId) return html`<div hidden></div>`;
      return html` <div class="welcome" role="dialog" aria-modal="false" aria-label="Welcome back">
        <p class="welcome-msg">Welcome back. Continue <strong>${labTitle}</strong>?</p>
        <div class="welcome-actions">
          <button
            class="welcome-continue"
            onclick="${onContinue}"
            aria-label="Continue ${labTitle}"
          >
            Continue
          </button>
          <button onclick="${onPick}">Pick a lab</button>
          <button onclick="${onFree}">Free play</button>
        </div>
      </div>`;
    },
  },
});
