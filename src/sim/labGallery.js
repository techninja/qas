/**
 * Lab_Gallery logic: pure functions over the Experiment_Catalog that group
 * entries by `category`, filter them by a text search, a tag and the
 * validation toggle, and shape one entry into a card view. No DOM access,
 * so the node tests cover every rule here (Requirements 14.1–14.3, 14.5).
 * @module sim/labGallery
 */

import { LAB_CATEGORIES, VALIDATION_CATEGORY } from '#data/experimentCatalog.js';
import { UI_ICONS } from '#utils/uiIcons.js';

/** |ΔH| in kJ/mol that fills the card's enthalpy bar (largest entry: 1644). */
export const DH_FULL_SCALE = 2000;

/** Subscript and superscript digits folded to ASCII, so `h2o` finds `H₂O`. */
const DIGITS = Object.fromEntries(
  [...'₀₁₂₃₄₅₆₇₈₉', ...'⁰¹²³⁴⁵⁶⁷⁸⁹'].map((c, i) => [c, String(i % 10)]),
);

/** Lower-case `s` and fold sub- and superscript digits to ASCII digits. */
export const fold = (s) => [...String(s ?? '').toLowerCase()].map((c) => DIGITS[c] ?? c).join('');

/** `Acids & bases` → `acids-bases`: lower-case, each non-alphanumeric run → `-`. */
export const categorySlug = (label) =>
  String(label ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/**
 * Icon_Set name for a category: `category-<slug>` when the Icon_Set has it,
 * else `category-other`.
 * @param {string} label @param {Record<string, string>} [icons]
 */
export function categoryIcon(label, icons = UI_ICONS) {
  const name = `category-${categorySlug(label)}`;
  return Object.hasOwn(icons, name) ? name : 'category-other';
}

/** True when every whitespace-separated word of `query` is in the entry's name, Layman_Title, formula, description or tags. */
export function matchesQuery(e, query = '') {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = fold([e.name, e.layman, e.equation, e.desc, ...(e.tags ?? [])].join('\n'));
  return words.every((w) => text.includes(w));
}

/**
 * Entries that pass the validation toggle, the tag filter and the search.
 * @param {any[]} entries
 * @param {{ query?: string, tag?: string, showValidation?: boolean }} [state]
 */
export function filterEntries(entries, { query = '', tag = '', showValidation = false } = {}) {
  return entries.filter(
    (e) =>
      (showValidation || e.category !== VALIDATION_CATEGORY) &&
      (!tag || (e.tags ?? []).includes(tag)) &&
      matchesQuery(e, query),
  );
}

/** Distinct tags of `entries`, in first-seen catalog order. */
export const galleryTags = (entries) => [...new Set(entries.flatMap((e) => e.tags ?? []))];

/**
 * Group entries by category in `order` (LAB_CATEGORIES); a category outside
 * `order` follows in first-seen order. Empty groups are dropped and each
 * group keeps the entries' catalog order.
 */
export function groupEntries(entries, order = LAB_CATEGORIES) {
  /** @type {Map<string, any[]>} */
  const by = new Map(order.map((c) => [c, []]));
  for (const e of entries) {
    const c = e.category ?? 'Other';
    if (!by.has(c)) by.set(c, []);
    by.get(c).push(e);
  }
  return [...by]
    .filter(([, list]) => list.length)
    .map(([category, list]) => ({
      category,
      slug: categorySlug(category),
      icon: categoryIcon(category),
      entries: list,
    }));
}

/**
 * Everything the gallery renders for one filter state. The tag list comes
 * from the entries the validation toggle shows, and a tag no longer in that
 * list is dropped, so hiding validation scenes cannot leave a dead filter.
 * @param {any[]} entries
 * @param {{ query?: string, tag?: string, showValidation?: boolean }} [state]
 */
export function buildGallery(entries, state = {}) {
  const showValidation = !!state.showValidation;
  const pool = filterEntries(entries, { showValidation });
  const tags = galleryTags(pool);
  const tag = tags.includes(state.tag ?? '') ? state.tag : '';
  const hits = filterEntries(pool, { query: state.query ?? '', tag, showValidation: true });
  return {
    groups: groupEntries(hits),
    tags,
    tag,
    count: hits.length,
    validationCount: entries.filter((e) => e.category === VALIDATION_CATEGORY).length,
  };
}

/**
 * ΔH for display: the catalog string (`−484`, `+4`, `0`), whether the
 * reaction releases or absorbs heat, and a 0–1 bar length on a log scale.
 * @param {string|number} dH
 */
export function enthalpy(dH) {
  const text = String(dH ?? '').trim();
  const magnitude = Number(text.replace(/^[−+-]/, ''));
  const known = text !== '' && Number.isFinite(magnitude);
  const kind = !known || magnitude === 0 ? 'neutral' : /^[−-]/.test(text) ? 'exo' : 'endo';
  const hint = { exo: 'releases heat', endo: 'absorbs heat', neutral: 'no net heat' }[kind];
  const bar =
    kind === 'neutral' ? 0 : Math.min(1, Math.log1p(magnitude) / Math.log1p(DH_FULL_SCALE));
  return { text: known ? text : '—', kind, hint, bar };
}

/**
 * Card view of one entry. `title` is the Layman_Title (the name when there
 * is none) and `name` the technical title shown under it.
 */
export function cardView(e) {
  const tags = e.tags ?? [];
  return {
    id: e.id,
    title: e.layman || e.name,
    name: e.layman && e.layman !== e.name ? e.name : '',
    formula: e.equation,
    desc: e.desc ?? '',
    icon: categoryIcon(e.category),
    tags,
    ignition: tags.includes('spark') ? 'spark' : tags.includes('thermal') ? 'thermal' : '',
    trigger: e.trigger === true,
    dH: enthalpy(e.dH),
    // An Illustrative_Marker quantity the card states (task 3.33: a scene's Cross_Section_Scale).
    marker: e.marker?.text ? { text: e.marker.text, why: e.marker.why ?? '' } : null,
  };
}
