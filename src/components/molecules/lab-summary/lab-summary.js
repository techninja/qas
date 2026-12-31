/**
 * Lab_Summary card: shown after lab completion with what/why, equation,
 * time taken, and Next lab / Replay / Keep playing / Pick another.
 * Design Component 16 / guided-labs task 3.23.
 * @module components/molecules/lab-summary/lab-summary
 */
import { define, html } from 'hybrids';

function dispatch(type, detail = {}) {
  document.dispatchEvent(new CustomEvent(`lab-summary:${type}`, { detail, bubbles: true }));
}

const onNext = (host) => dispatch('next', { lab: host.lab });
const onReplay = (host) => dispatch('replay', { lab: host.lab });
const onKeep = (host) => dispatch('keep');
const onPick = (host) => dispatch('pick');

function formatTime(ms) {
  if (!ms) return '';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)} min ${s % 60} s`;
}

export default define({
  tag: 'lab-summary',

  /** The lab object (has .summary, .id). */
  lab: null,
  /** The next lab entry (has .title) or null. */
  nextLab: null,
  /** Time taken in ms. */
  timeTakenMs: 0,
  /** Whether the bonus goal was done. */
  bonusDone: false,

  render: {
    shadow: false,
    value: ({ lab, nextLab, timeTakenMs, bonusDone }) => {
      if (!lab) return html`<div hidden></div>`;
      const s = lab.summary ?? {};
      const time = formatTime(timeTakenMs);

      return html` <div
        class="summary"
        role="dialog"
        aria-modal="true"
        aria-label="Lab complete: ${lab.goal ?? lab.id}"
      >
        <div class="summary-badge" aria-hidden="true">✓</div>
        <h2 class="summary-title">${lab.goal ?? 'Lab complete'}</h2>
        ${
          s.what
            ? html`<section>
                <h3>What happened</h3>
                <p>${s.what}</p>
              </section>`
            : ''
        }
        ${
          s.why
            ? html`<section>
                <h3>Why</h3>
                <p>${s.why}</p>
              </section>`
            : ''
        }
        ${s.equation ? html`<p class="summary-equation">${s.equation}${s.dH ? `  ΔH ${s.dH} kJ/mol` : ''}</p>` : ''}
        ${time ? html`<p class="summary-time">Time: ${time}</p>` : ''}
        ${
          lab.bonus
            ? html` <p class="summary-bonus ${bonusDone ? 'summary-bonus--done' : ''}">
                ${bonusDone ? '★ Bonus done' : '☆ Bonus'}: ${lab.bonus.title}
              </p>`
            : ''
        }
        <div class="summary-actions">
          ${nextLab ? html`<button class="summary-next" onclick="${onNext}">Next: ${nextLab.title}</button>` : ''}
          <button onclick="${onReplay}">Replay</button>
          <button onclick="${onKeep}">Keep playing</button>
          <button onclick="${onPick}">Pick another</button>
        </div>
        <div aria-live="polite" aria-atomic="true" class="summary-live">
          Lab complete: ${lab.goal ?? lab.id}
        </div>
      </div>`;
    },
  },
});
