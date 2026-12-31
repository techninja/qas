/**
 * Picker_Entry model — builds the unified list the Lab_Picker displays from
 * the Experiment_Catalog, Built_in_Packages and imported packages.
 *
 * Design Component 5 / guided-labs task 1.9.
 * @module sim/pickerEntries
 */

import { hookFor } from '#data/experimentHooks.js';

/**
 * @typedef {'lab' | 'scene'} EntryKind
 * @typedef {'catalog' | 'builtin' | 'imported'} EntrySource
 *
 * @typedef {Object} PickerEntry
 * @property {string}       id
 * @property {EntryKind}    kind
 * @property {EntrySource}  source
 * @property {string}       title       - Layman title or name
 * @property {string}       name        - Technical name
 * @property {string}       hook        - One-line hook for the card
 * @property {string}       desc
 * @property {string}       formula
 * @property {string}       dH
 * @property {string}       category
 * @property {string}       icon
 * @property {string[]}     tags
 * @property {string}       difficulty  - '' | 'beginner' | 'intermediate' | 'advanced'
 * @property {number}       minutes
 * @property {string}       thumb       - Path or data URL, '' when absent
 * @property {string[]}     shots       - Screenshot paths or data URLs
 * @property {object|null}  sceneRef
 * @property {object|null}  layers
 * @property {{ text: string, why: string }[]} markers
 * @property {number}       featured    - Launch order index (0 = not featured)
 * @property {number}       steps       - Number of Lab_Steps (0 for Free_Scenes)
 * @property {string}       goal        - Lab_Goal text ('' for Free_Scenes)
 */

/**
 * Build Picker_Entries from the Experiment_Catalog (Free_Scenes).
 * @param {import('#data/experimentCatalog.js').EXPERIMENT_CATALOG} catalog
 * @returns {PickerEntry[]}
 */
export function catalogEntries(catalog) {
  return catalog.map((e) => ({
    id: e.id,
    kind: 'scene',
    source: 'catalog',
    title: e.layman ?? e.name,
    name: e.name,
    hook: hookFor(e.id, e.desc ?? ''),
    desc: e.desc ?? '',
    formula: e.equation ?? '',
    dH: e.dH ?? '',
    category: e.category ?? '',
    icon: e.icon ?? '',
    tags: e.tags ?? [],
    difficulty: '',
    minutes: 0,
    thumb: `/data/thumbs/${e.id}.webp`,
    shots: [],
    sceneRef: { builtin: e.id },
    layers: null,
    markers: [],
    featured: 0,
    steps: 0,
    goal: '',
  }));
}

/**
 * Build a Picker_Entry from an Experiment_Package.
 * @param {object} pkg  - A validated Experiment_Package
 * @param {EntrySource} source
 * @param {number} [featuredIndex]
 * @returns {PickerEntry}
 */
export function packageEntry(pkg, source, featuredIndex = 0) {
  const meta = pkg.meta ?? {};
  const lab = pkg.lab ?? null;
  const media = pkg.media ?? {};
  return {
    id: pkg.id,
    kind: lab ? 'lab' : 'scene',
    source,
    title: meta.title ?? pkg.id,
    name: meta.title ?? pkg.id,
    hook: meta.hook ?? '',
    desc: meta.description ?? '',
    formula: lab?.summary?.equation ?? '',
    dH: lab?.summary?.dH ?? '',
    category: meta.category ?? '',
    icon: '',
    tags: meta.tags ?? [],
    difficulty: meta.difficulty ?? '',
    minutes: meta.minutes ?? 0,
    thumb: media.thumbnail?.file
      ? `/data/thumbs/${media.thumbnail.file}`
      : (media.thumbnail?.data ?? ''),
    shots: (media.screenshots ?? []).map((s) =>
      s.file ? `/data/thumbs/${s.file}` : (s.data ?? ''),
    ),
    sceneRef: pkg.scene ?? null,
    layers: pkg.layers ?? null,
    markers: [],
    featured: featuredIndex,
    steps: lab?.steps?.length ?? 0,
    goal: lab?.goal ?? '',
  };
}

/**
 * Merge catalog entries, built-in packages and imported packages into one list.
 * Built-in packages replace their catalog counterpart when ids match.
 * @param {{ catalog: object[], builtins?: object[], imported?: object[] }} opts
 * @returns {PickerEntry[]}
 */
export function allEntries({ catalog, builtins = [], imported = [] }) {
  const builtinIds = new Set(builtins.map((p) => p.id));
  const base = catalogEntries(catalog).filter((e) => !builtinIds.has(e.id));
  const builtinEntries = builtins.map((p, i) => packageEntry(p, 'builtin', i + 1));
  const importedEntries = imported.map((p) => packageEntry(p, 'imported'));
  return [...builtinEntries, ...base, ...importedEntries];
}
