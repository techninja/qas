/**
 * Pure chip face — derives the visible text, accessible name and dot state
 * from a CurrentEntry record. No DOM, no side effects.
 *
 * Design Component 3 / guided-labs task 1.4.
 * @module sim/experimentChipFace
 */

/** @typedef {import('./experimentState.js').CurrentEntry} CurrentEntry */

/**
 * @typedef {Object} ChipFace
 * @property {string} label       - Truncatable visible text
 * @property {string} accessibleName - Full sentence for aria-label
 * @property {'none'|'amber'|'green'|'pulse'} dot
 * @property {number} ringDone    - Steps done (0 when not a lab)
 * @property {number} ringTotal   - Total steps (0 when not a lab)
 * @property {boolean} loading
 */

const VERDICT_WORD = { NONE: 'Waiting', PARTIAL: 'Partial', COMPLETE: 'Complete' };

/**
 * Derive the chip face from a CurrentEntry.
 * @param {CurrentEntry} entry
 * @returns {ChipFace}
 */
export function chipFace(entry) {
  if (entry.loading) {
    return {
      label: `Loading ${entry.title || 'experiment'}…`,
      accessibleName: `Current experiment: Loading ${entry.title || 'experiment'}`,
      dot: 'pulse',
      ringDone: 0,
      ringTotal: 0,
      loading: true,
    };
  }

  if (entry.kind === 'empty') {
    return {
      label: 'Empty field',
      accessibleName: 'Current experiment: Empty field. Open details.',
      dot: 'none',
      ringDone: 0,
      ringTotal: 0,
      loading: false,
    };
  }

  if (entry.kind === 'none') {
    return {
      label: '',
      accessibleName: 'No experiment loaded.',
      dot: 'none',
      ringDone: 0,
      ringTotal: 0,
      loading: false,
    };
  }

  const title = entry.title || entry.name || entry.id;
  const editSuffix = entry.edited ? ' · edited' : '';

  // Guided lab running
  if (entry.lab) {
    const { step, steps } = entry.lab;
    const label = `${title} · Step ${step} of ${steps}${editSuffix}`;
    const accessible = `Current experiment: ${title}. Step ${step} of ${steps}${entry.edited ? ', edited' : ''}. Open details.`;
    return {
      label,
      accessibleName: accessible,
      dot: 'none',
      ringDone: entry.lab.done,
      ringTotal: steps,
      loading: false,
    };
  }

  // Free scene with verdict
  if (entry.verdict && entry.verdict !== null) {
    const word = VERDICT_WORD[entry.verdict] ?? entry.verdict;
    const dot = entry.verdict === 'COMPLETE' ? 'green' : 'amber';
    const label = `${title} · ${word}${editSuffix}`;
    const accessible = `Current experiment: ${title}. Status: ${word}${entry.edited ? ', edited' : ''}. Open details.`;
    return { label, accessibleName: accessible, dot, ringDone: 0, ringTotal: 0, loading: false };
  }

  // Plain scene
  const label = `${title}${editSuffix}`;
  const accessible = `Current experiment: ${title}${entry.edited ? ', edited' : ''}. Open details.`;
  return {
    label,
    accessibleName: accessible,
    dot: 'none',
    ringDone: 0,
    ringTotal: 0,
    loading: false,
  };
}
