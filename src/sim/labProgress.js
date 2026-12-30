/**
 * Lab_Progress_Store: the `ui.labs` record through uiGet/uiSet.
 * Coalesced writes (≤ 1/s), pagehide flush, malformed-entry drop,
 * version fallback, 64-entry cap.
 * Design Component 17 / guided-labs task 3.19.
 * @module sim/labProgress
 */
import { uiGet, uiSet } from '#utils/uiPersist.js';

const KEY = 'labs';
const MAX_LABS = 64;
const WRITE_INTERVAL_MS = 1000;

const DEFAULTS = Object.freeze({
  v: 1,
  firstVisitDone: false,
  last: '',
  labs: {},
});

let _pending = null;
let _timer = null;

/** @returns {{ v: number, firstVisitDone: boolean, last: string, labs: object }} */
export function loadProgress() {
  const raw = uiGet(KEY, DEFAULTS);
  if (!raw || raw.v !== 1) return { ...DEFAULTS };
  const labs = {};
  for (const [id, entry] of Object.entries(raw.labs ?? {})) {
    if (isValidEntry(entry)) labs[id] = entry;
  }
  return {
    v: 1,
    firstVisitDone: Boolean(raw.firstVisitDone),
    last: raw.last ?? '',
    labs,
  };
}

function isValidEntry(e) {
  return e && typeof e === 'object' && typeof e.step === 'number' && Array.isArray(e.doneSteps);
}

function flush() {
  if (_pending) {
    uiSet(KEY, _pending);
    _pending = null;
  }
  _timer = null;
}

/** Write progress, coalesced to at most once per second. */
export function saveProgress(progress) {
  _pending = trimProgress(progress);
  if (!_timer) _timer = setTimeout(flush, WRITE_INTERVAL_MS);
}

function trimProgress(p) {
  const entries = Object.entries(p.labs);
  if (entries.length <= MAX_LABS) return p;
  entries.sort((a, b) => ((b[1].played ?? '') < (a[1].played ?? '') ? -1 : 1));
  return { ...p, labs: Object.fromEntries(entries.slice(0, MAX_LABS)) };
}

/** Mark a step done and write. */
export function markStep(progress, labId, stepId, meta = {}) {
  const prev = progress.labs[labId] ?? {
    step: 0,
    doneSteps: [],
    hints: 0,
    demos: 0,
  };
  const doneSteps = prev.doneSteps.includes(stepId) ? prev.doneSteps : [...prev.doneSteps, stepId];
  const next = {
    ...progress,
    last: labId,
    labs: {
      ...progress.labs,
      [labId]: {
        ...prev,
        ...meta,
        step: doneSteps.length,
        doneSteps,
        played: new Date().toISOString(),
      },
    },
  };
  saveProgress(next);
  return next;
}

/** Mark a lab complete and write. */
export function markDone(progress, labId, meta = {}) {
  const prev = progress.labs[labId] ?? {
    step: 0,
    doneSteps: [],
    hints: 0,
    demos: 0,
  };
  const next = {
    ...progress,
    last: labId,
    labs: {
      ...progress.labs,
      [labId]: {
        ...prev,
        ...meta,
        done: true,
        doneAt: new Date().toISOString(),
        played: new Date().toISOString(),
      },
    },
  };
  saveProgress(next);
  return next;
}

/** Touch a lab entry with title and played time (call when a lab starts). */
export function touchProgress(progress, labId, title) {
  const prev = progress.labs[labId] ?? { step: 0, doneSteps: [], hints: 0, demos: 0 };
  const next = {
    ...progress,
    labs: { ...progress.labs, [labId]: { ...prev, title, played: new Date().toISOString() } },
  };
  saveProgress(next);
  return next;
}

/** Flush immediately (call on pagehide). */
export function flushProgress() {
  flush();
}

if (typeof window !== 'undefined')
  window.addEventListener('pagehide', flushProgress, { passive: true });
