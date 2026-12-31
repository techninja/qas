/**
 * Lab_Picker sheet template.
 * Design Component 4 / guided-labs task 1.15.
 * @module components/organisms/lab-picker/labPickerTemplate
 */
import { html } from 'hybrids';
import { cardView } from '#sim/pickerCardView.js';
import { loadClassicExperiment } from '#sim/experiments.js';

function renderCard(host, cv) {
  return html`
    <button
      class="lp-card"
      aria-label="${cv.accessibleName}"
      onclick="${(h) => {
        h.open = false;
        loadClassicExperiment(cv.id, { frame: true });
      }}"
    >
      ${
        cv.thumb
          ? html`<img
              class="lp-card-thumb"
              src="${cv.thumb}"
              alt=""
              loading="lazy"
              decoding="async"
            />`
          : html`<div class="lp-card-thumb lp-card-thumb--placeholder">${cv.title[0] ?? '?'}</div>`
      }
      <div class="lp-card-body">
        <div class="lp-card-title">${cv.title}</div>
        <div class="lp-card-hook">${cv.hook}</div>
        <div class="lp-card-meta">
          <span class="lp-card-kind">${cv.kind === 'lab' ? 'Guided' : 'Free'}</span>
          ${cv.difficulty && html`<span class="lp-card-diff">${cv.difficulty}</span>`}
          ${cv.minutes > 0 && html`<span class="lp-card-min">${cv.minutes} min</span>`}
        </div>
        ${
          cv.tags.length > 0 &&
          html`
            <div class="lp-card-tags">
              ${cv.tags.map((t) => html`<span class="lp-card-tag">${t}</span>`)}
            </div>
          `
        }
      </div>
    </button>
  `;
}

export function pickerTemplate(host, close) {
  const {
    _shape,
    query,
    sections: { sections, totalHits },
  } = host;
  return html`
    <div class="lp-scrim" onclick="${close}"></div>
    <div
      class="lp-sheet"
      data-shape="${_shape}"
      tabindex="-1"
      role="dialog"
      aria-modal="true"
      aria-label="Experiments"
    >
      <div class="lp-head">
        <span class="lp-head-title">Experiments</span>
        <button class="lp-close" onclick="${close}" aria-label="Close">✕</button>
      </div>
      <div class="lp-search-row">
        <input
          class="lp-search"
          type="search"
          placeholder="Search…"
          value="${query}"
          oninput="${(h, e) => {
            h.query = e.target.value;
          }}"
          aria-label="Search experiments"
        />
      </div>
      <div class="lp-list">
        ${sections.map(
          (sec) => html`
            <div class="lp-section">
              <div class="lp-section-label">${sec.label}</div>
              <div class="lp-cards">${sec.entries.map((e) => renderCard(host, cardView(e)))}</div>
            </div>
          `,
        )}
        ${totalHits === 0 && html`<div class="lp-empty">No experiments match.</div>`}
      </div>
    </div>
  `;
}
