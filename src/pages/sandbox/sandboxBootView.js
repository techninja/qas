/**
 * Renders the Boot_Stage state (`#utils/bootStages.js`) into the Startup_Loader markup of
 * `src/index.html` (canvas-first-ui task 36.1, Req 44.4–44.6, 44.13, 44.16–44.18; design §38):
 * each stage's mark, state word and `data-state` (shape and text as well as colour), the polite
 * stage line, the progress bar, and after a failure the `role="alert"` message. A node is
 * written only when its text changes, so the live regions announce a change once.
 * @module pages/sandbox/sandboxBootView
 */

/** @typedef {import('#utils/bootStages.js').BootState} BootState */

/** Each state's mark and word. */
export const STATE_FACE = Object.freeze({
  waiting: ['○', 'waiting'],
  active: ['◐', 'in progress'],
  done: ['✓', 'done'],
  failed: ['✕', 'failed'],
});

/** What went wrong at each stage, in plain words. */
const REASON = Object.freeze({
  styles: "The page styles didn't load",
  app: "Part of the app didn't download",
  worker: "The simulation worker didn't start",
  kernel: "The physics kernel didn't load",
  scene: "The scene didn't load",
  frame: "The first frame wasn't drawn",
});

/** @param {Element | null} el @param {string} text */
const put = (el, text) => {
  if (el && el.textContent !== text) el.textContent = text;
};

/**
 * The stage line: the stage in progress, the failed stage, or ready.
 * @param {BootState} st
 */
export function statusText(st) {
  const n = st.stages.length;
  if (st.failed) {
    const s = st.stages.find((x) => x.key === st.failed?.key);
    return `Couldn't finish: ${s?.label ?? st.failed.key}`;
  }
  if (st.ready) return 'Ready';
  return `${st.stages[st.current].label}… (${st.current + 1} of ${n})`;
}

/**
 * The alert message for a failure.
 * @param {BootState} st @param {number} timeoutMs
 */
export function failText(st, timeoutMs) {
  const f = /** @type {{ key: string, cause: string }} */ (st.failed);
  const label = st.stages.find((x) => x.key === f.key)?.label ?? f.key;
  const why =
    f.cause === 'timeout'
      ? `It took longer than ${Math.round(timeoutMs / 1000)} s`
      : (REASON[/** @type {keyof typeof REASON} */ (f.key)] ?? 'It failed');
  return `Couldn't finish: ${label}. ${why}. Check the connection, then retry.`;
}

/**
 * Write `st` into the loader `root`.
 * @param {HTMLElement} root  #startupLoader
 * @param {BootState} st @param {number} timeoutMs
 */
export function renderBoot(root, st, timeoutMs) {
  for (const s of st.stages) {
    const li = /** @type {HTMLElement | null} */ (root.querySelector(`[data-stage="${s.key}"]`));
    if (!li || li.dataset.state === s.state) continue;
    li.dataset.state = s.state;
    const [mark, word] = STATE_FACE[s.state];
    put(li.querySelector('.bl-mk'), mark);
    put(li.querySelector('.bl-st'), word);
  }
  put(root.querySelector('#bootStatus'), statusText(st));
  const done = st.stages.filter((s) => s.state === 'done').length;
  const bar = /** @type {HTMLElement | null} */ (root.querySelector('#bootBar'));
  if (bar) {
    bar.style.transform = `scaleX(${st.ready ? 1 : (done + 0.35) / st.stages.length})`;
    bar.dataset.failed = String(Boolean(st.failed));
  }
  const alert = /** @type {HTMLElement | null} */ (root.querySelector('#bootError'));
  if (!st.failed || !alert) return;
  alert.hidden = false;
  put(alert.querySelector('#bootErrorText'), failText(st, timeoutMs));
}
