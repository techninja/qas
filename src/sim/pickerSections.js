/**
 * Picker sections and filters — pure functions over PickerEntry[].
 * Reuses fold, groupEntries and the validation rule from labGallery.js.
 * Each entry appears in exactly one category section (Property 3).
 *
 * Design Component 4 / guided-labs task 1.10.
 * @module sim/pickerSections
 */

import { VALIDATION_CATEGORY } from '#data/experimentCatalog.js';
import { fold, groupEntries } from '#sim/labGallery.js';

/**
 * @typedef {import('#sim/pickerEntries.js').PickerEntry} PickerEntry
 *
 * @typedef {Object} PickerFilter
 * @property {string}  query
 * @property {string}  kind          - '' | 'lab' | 'scene'
 * @property {string}  difficulty    - '' | 'beginner' | 'intermediate' | 'advanced'
 * @property {string}  tag
 * @property {boolean} showValidation
 *
 * @typedef {Object} PickerSection
 * @property {'continue'|'featured'|'category'} type
 * @property {string}      label
 * @property {string}      slug
 * @property {PickerEntry[]} entries
 */

// ─── Matching ────────────────────────────────────────────────────────────────

/** True when every word of query appears in the entry's searchable text. */
function matchesEntry(e, query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = fold([e.title, e.name, e.formula, e.desc, e.hook, ...e.tags].join('\n'));
  return words.every((w) => text.includes(w));
}

/** True when the entry passes all active filters. */
function matchesFilter(e, f) {
  if (!f.showValidation && e.category === VALIDATION_CATEGORY) return false;
  if (f.kind && e.kind !== f.kind) return false;
  if (f.difficulty && e.difficulty !== f.difficulty) return false;
  if (f.tag && !e.tags.includes(f.tag)) return false;
  if (f.query && !matchesEntry(e, f.query)) return false;
  return true;
}

// ─── Sections ────────────────────────────────────────────────────────────────

const isFiltering = (f) => !!(f.query || f.kind || f.difficulty || f.tag);

/**
 * Continue section: entries the user has previously interacted with.
 * Currently returns the entry matching the active experiment id (≤ 3).
 * @param {PickerEntry[]} entries
 * @param {string} activeId
 * @returns {PickerSection | null}
 */
function continueSection(entries, activeId) {
  if (!activeId) return null;
  const hits = entries.filter((e) => e.id === activeId).slice(0, 3);
  if (!hits.length) return null;
  return { type: 'continue', label: 'Continue', slug: 'continue', entries: hits };
}

/**
 * Featured section: entries with featured > 0, sorted by featured index.
 * Hidden while any filter is active.
 * @param {PickerEntry[]} entries
 * @returns {PickerSection | null}
 */
function featuredSection(entries) {
  const hits = entries.filter((e) => e.featured > 0).sort((a, b) => a.featured - b.featured);
  if (!hits.length) return null;
  return { type: 'featured', label: 'Start here', slug: 'featured', entries: hits };
}

/**
 * Build all picker sections for the given filter state.
 * @param {PickerEntry[]} entries
 * @param {Partial<PickerFilter>} [filter]
 * @param {{ activeId?: string }} [opts]
 * @returns {{ sections: PickerSection[], tags: string[], totalHits: number }}
 */
export function pickerSections(entries, filter = {}, { activeId = '' } = {}) {
  const f = { query: '', kind: '', difficulty: '', tag: '', showValidation: false, ...filter };
  const filtering = isFiltering(f);

  // Pool for tag list: validation-toggled only
  const pool = entries.filter((e) => f.showValidation || e.category !== VALIDATION_CATEGORY);
  const tags = [...new Set(pool.flatMap((e) => e.tags))];
  // Drop tag filter if it's no longer in the pool
  if (f.tag && !tags.includes(f.tag)) f.tag = '';

  const hits = pool.filter((e) => matchesFilter(e, f));

  const sections = /** @type {PickerSection[]} */ ([]);

  if (!filtering) {
    const cont = continueSection(hits, activeId);
    if (cont) sections.push(cont);
    const feat = featuredSection(hits);
    if (feat) sections.push(feat);
  }

  // Category sections from groupEntries — each entry in exactly one group
  const groups = groupEntries(hits);
  for (const g of groups) {
    sections.push({ type: 'category', label: g.category, slug: g.slug, entries: g.entries });
  }

  return { sections, tags, totalHits: hits.length };
}

/** Distinct difficulty values present in entries (non-empty). */
export const pickerDifficulties = (entries) => [
  ...new Set(entries.map((e) => e.difficulty).filter(Boolean)),
];
