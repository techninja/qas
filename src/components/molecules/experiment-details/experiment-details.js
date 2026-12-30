/**
 * Experiment_Details — non-modal popover anchored under the chip.
 * Design Component 3 / guided-labs task 1.7.
 * @module components/molecules/experiment-details/experiment-details
 */
import { define, html } from 'hybrids';
import { currentEntry, onEntryChange } from '#sim/experimentState.js';
import SimState from '#store/SimState.js';
import { resetExperiment } from '#sim/experiments.js';
import { openLabPicker } from '#organisms/lab-picker/lab-picker.js';
import { productRows, verdictClass, positionUnderChip } from './experiment-details-helpers.js';

function dispatch(type) {
  document.dispatchEvent(new CustomEvent(type, { bubbles: true }));
}

function stepList(lab, step, done) {
  if (!lab?.steps?.length) return '';
  return lab.steps
    .map((s, i) => {
      const state = done?.includes(s.id) ? 'done' : i === step ? 'current' : 'upcoming';
      return `<li class="ed-step ed-step--${state}">${s.title}</li>`;
    })
    .join('');
}

function renderPanel(entry) {
  const rows = productRows();
  const best = SimState.experimentHighestVerdict ?? 'NONE';
  const spec = SimState.activeExperimentSpec;
  const labProg = entry.lab;
  return html`
    <div
      class="ed-backdrop"
      onclick="${(h) => {
        h.open = false;
      }}"
    ></div>
    <div class="ed-panel" role="dialog" aria-label="Experiment details" aria-modal="false">
      <div class="ed-header">
        <div class="ed-title-row">
          ${entry.icon && html`<span aria-hidden="true">${entry.icon}</span>`}
          <span class="ed-title">${entry.title || entry.name || 'Experiment'}</span>
        </div>
        ${entry.name !== entry.title && html`<div class="ed-name">${entry.name}</div>`}
        ${spec?.equation && html`<div class="ed-equation">${spec.equation}</div>`}
        ${spec?.dH && spec.dH !== '0' && html`<div class="ed-dh">ΔH = ${spec.dH} kJ/mol</div>`}
        ${entry.badge && html`<span class="ed-badge">${entry.badge}</span>`}
      </div>
      ${
        labProg
          ? html`<ol class="ed-steps">
              ${{ __html: stepList(labProg.lab, labProg.step, labProg.doneIds) }}
            </ol>`
          : rows.length > 0 &&
            html`
              <div class="ed-products">
                ${rows.map(
                  (r) => html`
                    <div class="ed-product-row ${r.met ? 'ed-product-row--met' : ''}">
                      <span>${r.met ? '✓' : '·'} ${r.formula} ${r.count}/${r.min_count}</span>
                      <span class="ed-product-verdict">${r.verdict}</span>
                    </div>
                  `,
                )}
                <div class="ed-verdict-row">
                  <span>Highest verdict</span>
                  <span class="ed-verdict ${verdictClass(best)}">${best}</span>
                </div>
              </div>
            `
      }
      ${entry.edited && html`<div class="ed-edited-note">Field edited since load</div>`}
      <div class="ed-controls">
        <button class="ed-btn ed-btn--primary" onclick="${() => resetExperiment()}">Reset</button>
        ${labProg && html`<button class="ed-btn" onclick="${() => dispatch('lab-restart')}">Restart lab</button>`}
        ${labProg && html`<button class="ed-btn" onclick="${() => dispatch('lab-exit-guide')}">Exit guide</button>`}
        ${labProg && html`<button class="ed-btn" onclick="${() => dispatch('lab-reset-progress')}">Reset progress</button>`}
        <button
          class="ed-btn"
          onclick="${(h) => {
            h.open = false;
            const p = document.getElementById('labPicker');
            if (p) openLabPicker(p);
          }}"
        >
          ⚗ Change experiment
        </button>
        <button
          class="ed-btn ed-btn--close"
          onclick="${(h) => {
            h.open = false;
            document.getElementById('experimentChip')?.focus();
          }}"
          aria-label="Close details"
        >
          ✕
        </button>
      </div>
    </div>
  `;
}

export default define({
  tag: 'experiment-details',
  open: {
    value: false,
    connect(host, key) {
      const fn = (e) => {
        if (host[key] && e.key === 'Escape') {
          host[key] = false;
          document.getElementById('experimentChip')?.focus();
        }
      };
      document.addEventListener('keydown', fn);
      return () => document.removeEventListener('keydown', fn);
    },
    observe(host, value) {
      if (value) setTimeout(() => positionUnderChip(host), 0);
    },
  },
  entry: {
    value: () => currentEntry(),
    connect(_host, _key, invalidate) {
      return onEntryChange(() => invalidate());
    },
  },
  _tick: {
    value: 0,
    connect(host, key, invalidate) {
      const fn = () => {
        host[key] = (host[key] + 1) & 0xffff;
        invalidate();
      };
      document.addEventListener('experiment-products-update', fn, {
        passive: true,
      });
      return () => document.removeEventListener('experiment-products-update', fn);
    },
  },
  render: {
    value: ({ open, entry }) => (open ? renderPanel(entry) : html``),
    shadow: false,
  },
});
