/**
 * Tracks toolbar-action counts since the last load/reset for the Lab_Observer.
 * Listens to `toolbar-action` events on the document.
 * Design Component 11 / guided-labs task 3.21.
 * @module pages/sandbox/sandboxLabEvents
 */

/** @type {Map<string, number>} */
let _counts = new Map();

/** Reset all action counts (call on each new epoch / load). */
export function resetActionCounts() {
  _counts = new Map();
}

/** Current action counts snapshot (read-only view). */
export function actionCounts() {
  return _counts;
}

if (typeof document !== 'undefined') {
  document.addEventListener('toolbar-action', (e) => {
    const key = e.detail?.key ?? e.detail?.action;
    if (typeof key === 'string') _counts.set(key, (_counts.get(key) ?? 0) + 1);
  });
}
