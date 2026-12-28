/**
 * Pure helpers for experiment-details.js.
 * @module components/molecules/experiment-details/experiment-details-helpers
 */
import SimState from '#store/SimState.js';

export function productRows() {
  if (SimState.experimentProducts?.length) return SimState.experimentProducts;
  return (SimState.activeExperimentSpec?.expected_products ?? []).map((p) => ({
    formula: p.formula,
    count: 0,
    min_count: p.min_count,
    verdict: p.verdict,
    met: false,
  }));
}

export const verdictClass = (v) =>
  v === 'COMPLETE' ? 'ed-verdict--complete' : v === 'PARTIAL' ? 'ed-verdict--partial' : '';

export function positionUnderChip(host) {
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
