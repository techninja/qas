/**
 * Card view of one PickerEntry — everything the Picker_Card renders.
 * Design Component 4 / guided-labs task 1.13.
 * @module sim/pickerCardView
 */

/**
 * @typedef {import('#sim/pickerEntries.js').PickerEntry} PickerEntry
 *
 * @typedef {Object} CardView
 * @property {string}   id
 * @property {string}   title
 * @property {string}   hook
 * @property {string}   thumb
 * @property {string[]} tags          - up to 3
 * @property {string}   difficulty
 * @property {number}   minutes
 * @property {string}   kind
 * @property {string}   accessibleName
 */

const DIFF_LABEL = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' };

/**
 * @param {PickerEntry} e
 * @returns {CardView}
 */
export function cardView(e) {
  const tags = e.tags.slice(0, 3);
  const kindLabel = e.kind === 'lab' ? 'Guided lab' : 'Free scene';
  const diffLabel = DIFF_LABEL[e.difficulty] ?? '';
  const minLabel = e.minutes > 0 ? `about ${e.minutes} minute${e.minutes !== 1 ? 's' : ''}` : '';
  const metaParts = [kindLabel, diffLabel, minLabel].filter(Boolean);
  const accessibleName = [e.title, metaParts.join(', ')].filter(Boolean).join('. ') + '.';
  return {
    id: e.id,
    title: e.title,
    hook: e.hook,
    thumb: e.thumb,
    tags,
    difficulty: e.difficulty,
    minutes: e.minutes,
    kind: e.kind,
    accessibleName,
  };
}
