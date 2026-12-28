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

function productRows() {
  if (SimState.experimentProducts?.length) return SimState.experimentProducts;
  return (SimState.activeExperimentSpec?.expected_products ?? []).map((p) => ({
    formula: p.formula,
    count: 0,
    min_count: p.min_count,
    verdict: p.verdict,
    met: false,
  }));
}

const vc = (v) =>
  v === 'COMPLETE' ? 'ed-verdict--complete' : v === 'PARTIAL' ? 'ed-verdict--partial' : '';

function positionUnderChip(host) {
  const chip = document.getElementById('experimentChip');
  if (!chip) return;
  const cr = chip.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = Math.min(420, vw - 16);
  let left = cr.left;
  if (left + w > vw - 8) left = vw - w - 8;
  if (left < 8) left = 8;
  host.style.width = `${w}px`;
  host.style.left = `${left}px`;
  if (cr.top > vh / 2) {
    host.style.top = '';
    host.style.bottom = `${vh - cr.top + 6}px`;
  } else {
    host.style.bottom = '';
    host.style.top = `${cr.bottom + 6}px`;
  }
}

function renderPanel(entry) {
  const rows = productRows();
  const best = SimState.experimentHighestVerdict ?? 'NONE';
  const spec = SimState.activeExperimentSpec;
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
        rows.length > 0 &&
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
              <span class="ed-verdict ${vc(best)}">${best}</span>
            </div>
          </div>
        `
      }
      ${entry.edited && html`<div class="ed-edited-note">Field edited since load</div>`}
      <div class="ed-controls">
        <button class="ed-btn ed-btn--primary" onclick="${() => resetExperiment()}">Reset</button>
        <button class="ed-btn" onclick="${(h) => { h.open = false; const p = document.getElementById('labPicker'); if (p) openLabPicker(p); }}">⚗ Change experiment</button>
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
      document.addEventListener('experiment-products-update', fn, { passive: true });
      return () => document.removeEventListener('experiment-products-update', fn);
    },
  },
  render: { value: ({ open, entry }) => (open ? renderPanel(entry) : html``), shadow: false },
});
