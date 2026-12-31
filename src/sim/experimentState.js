/**
 * Current experiment entry state — the single record the chip, the
 * Experiment_Details and the Lab_Engine read.
 *
 * Emits a `experiment-change` CustomEvent on `document` whenever the record
 * changes. Subscribers receive the new CurrentEntry as `event.detail`.
 *
 * Design Component 2 / guided-labs task 1.1.
 * @module sim/experimentState
 */

/**
 * @typedef {'scene' | 'lab' | 'empty' | 'none'} EntryKind
 * @typedef {'NONE' | 'PARTIAL' | 'COMPLETE' | null} Verdict
 * @typedef {{ id: string, step: number, steps: number, done: number } | null} LabProgress
 *
 * @typedef {Object} CurrentEntry
 * @property {string}      id       - Scene or lab id, '' when empty/none
 * @property {EntryKind}   kind
 * @property {string}      title    - Layman title or name
 * @property {string}      name     - Technical name / formula
 * @property {string}      icon     - Category icon key
 * @property {boolean}     loading
 * @property {boolean}     edited   - True after a Place/Erase/Undo since last load
 * @property {number}      epoch    - Snapshot epoch of the loaded scene, -1 before first load
 * @property {Verdict}     verdict  - Highest verdict for a Free_Scene with products
 * @property {string}      badge    - Short badge text (e.g. 'Radioactive')
 * @property {LabProgress} lab      - Non-null while a Guided_Lab runs
 */

/** @returns {CurrentEntry} */
function _blank() {
  return {
    id: '',
    kind: 'none',
    title: '',
    name: '',
    icon: '',
    loading: false,
    edited: false,
    epoch: -1,
    verdict: null,
    badge: '',
    lab: null,
  };
}

/** @type {CurrentEntry} */
let _entry = _blank();

/** @type {Set<(e: CurrentEntry) => void>} */
const _listeners = new Set();

function _emit() {
  const detail = { ..._entry };
  document.dispatchEvent(new CustomEvent('experiment-change', { detail }));
  for (const fn of _listeners) fn(detail);
}

// ─── Public API ──────────────────────────────────────────────────────────────

/** The current entry record (read-only snapshot). @returns {CurrentEntry} */
export const currentEntry = () => ({ ..._entry });

/**
 * Subscribe to entry changes. Returns an unsubscribe function.
 * @param {(e: CurrentEntry) => void} fn
 * @returns {() => void}
 */
export function onEntryChange(fn) {
  _listeners.add(fn);
  return () => _listeners.delete(fn);
}

/**
 * Called by loadClassicExperiment before the kernel await.
 * @param {{ id: string, title?: string, name?: string, icon?: string, kind?: EntryKind }} entry
 */
export function noteLoadStart(entry) {
  _entry = {
    ..._blank(),
    id: entry.id ?? '',
    kind: entry.kind ?? 'scene',
    title: entry.title ?? '',
    name: entry.name ?? '',
    icon: entry.icon ?? '',
    loading: true,
  };
  _emit();
}

/**
 * Called by loadClassicExperiment after syncSceneState.
 * @param {number} epoch
 */
export function noteLoadDone(epoch) {
  _entry = { ..._entry, loading: false, edited: false, epoch };
  _emit();
}

/** Called by Place_Tool, Erase_Tool and Edit_Undo paths. */
export function noteEdit() {
  if (_entry.edited) return;
  _entry = { ..._entry, edited: true };
  _emit();
}

/** Called by clearField. */
export function noteClear() {
  _entry = { ..._blank(), kind: 'empty' };
  _emit();
}

/**
 * Called by experimentHud adapters when the highest verdict changes.
 * @param {Verdict} verdict
 * @param {string} [badge]
 */
export function noteVerdict(verdict, badge = '') {
  if (_entry.verdict === verdict && _entry.badge === badge) return;
  _entry = { ..._entry, verdict, badge };
  _emit();
}

/**
 * Called by the Lab_Engine to update step progress.
 * @param {LabProgress} lab
 */
export function noteLab(lab) {
  _entry = { ..._entry, lab };
  _emit();
}
