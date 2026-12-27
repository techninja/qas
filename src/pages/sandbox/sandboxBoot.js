/**
 * Startup_Loader controller (canvas-first-ui task 36.1, Req 44; design §38). Loaded by its own
 * module script before the app script, so it runs first; page modules import `bootDone` and
 * `bootFail` from this same URL and share its one instance.
 * - It renders the Boot_Stage model (`#utils/bootStages.js`) into `#startupLoader` on every
 *   report, and runs the Stage_Timeout `tick` once a second until ready or failed.
 * - It detects `styles` itself (`sandboxBootStyles.js`), and fails `app` when `#appScript`
 *   fires `error` (a module of the app graph did not download) or a script error is thrown
 *   before `app` is done. The other stages are reported by the page (`sandboxBootReport.js`).
 * - Page_Ready: it sets `<html data-ready>` and `aria-busy="false"` on `#appShell` in one task,
 *   then fades the loader (hidden on `transitionend`, or after `FADE_MS`), or hides it at once
 *   under Reduced_Motion. `#bootCss` stops its input as soon as the attribute is set.
 * - A failure shows the stage-named alert, moves focus to Retry (`location.reload()`, the same
 *   URL and query), and logs one `[qas] boot failed:` line.
 * - Each accepted stage adds a `qas:boot:<key>` performance mark; Page_Ready adds `qas:ready`
 *   and logs one `[qas] boot:` timing line (with the first contentful paint, the loader).
 * - It removes the static "Still starting?" reload link as soon as it runs.
 * @module pages/sandbox/sandboxBoot
 */
import { BOOT_STAGES, STAGE_TIMEOUT_MS, createBoot } from '#utils/bootStages.js';
import { renderBoot } from '#pages/sandbox/sandboxBootView.js';
import { watchStyles } from '#pages/sandbox/sandboxBootStyles.js';

/** When the loader is hidden after Page_Ready if no `transitionend` came (ms; the fade is 250). */
export const FADE_MS = 400;

/**
 * @typedef {object} BootEnv  injected for tests; each defaults to the loader's window
 * @property {Window} [win]
 * @property {Pick<Performance, 'now' | 'mark' | 'getEntriesByName'>} [performance]
 * @property {{ reload(): void }} [location]
 * @property {Pick<Console, 'error' | 'info'>} [console]
 * @property {number} [timeoutMs]
 * @property {() => boolean} [reducedMotion]
 */

/** @param {BootEnv['performance']} perf @param {Record<string, number>} times */
function timingLine(perf, times) {
  const fcp = perf?.getEntriesByName?.('first-contentful-paint')[0]?.startTime;
  const parts = BOOT_STAGES.map((s) => `${s.key} ${Math.round(times[s.key])} ms`);
  if (fcp !== undefined) parts.unshift(`loader ${Math.round(fcp)} ms`);
  return `[qas] boot: ${parts.join(' · ')}`;
}

/**
 * The controller over the loader `root`, without the page wiring of `startBoot`.
 * @param {HTMLElement} root  #startupLoader
 * @param {BootEnv} [env]
 */
export function createBootController(root, env = {}) {
  const doc = root.ownerDocument;
  const win = env.win ?? /** @type {Window} */ (doc.defaultView);
  const perf = /** @type {NonNullable<BootEnv['performance']>} */ (
    env.performance ?? win.performance
  );
  const loc = env.location ?? win.location;
  const log = env.console ?? console;
  const timeoutMs = env.timeoutMs ?? STAGE_TIMEOUT_MS;
  const reduced =
    env.reducedMotion ??
    (() => Boolean(win.matchMedia?.('(prefers-reduced-motion: reduce)').matches));
  const model = createBoot(BOOT_STAGES, { timeoutMs, start: perf.now() });
  /** @type {Record<string, number>} */
  const times = {};
  const retry = /** @type {HTMLElement | null} */ (root.querySelector('#bootRetry'));
  retry?.addEventListener('click', () => loc.reload());
  const render = () => renderBoot(root, model.state(), timeoutMs);
  const timer = win.setInterval(() => model.tick(perf.now()) && failed(), 1000);

  function failed() {
    win.clearInterval(timer);
    render();
    const f = model.state().failed;
    log.error('[qas] boot failed:', f?.key, f?.cause);
    retry?.focus();
  }
  function ready() {
    win.clearInterval(timer);
    doc.documentElement.setAttribute('data-ready', '');
    doc.getElementById('appShell')?.setAttribute('aria-busy', 'false');
    perf.mark('qas:ready');
    log.info(timingLine(perf, times));
    const hide = () => void (root.hidden = true);
    if (reduced()) return hide();
    root.addEventListener('transitionend', (e) => e.target === root && hide());
    win.setTimeout(hide, FADE_MS);
  }
  return {
    /** Report stage `key` done; true when the model accepted it. @param {string} key */
    done(key) {
      const t = perf.now();
      if (!model.done(key, t)) return false;
      times[key] = t;
      perf.mark(`qas:boot:${key}`, { startTime: t });
      render();
      if (model.state().ready) ready();
      return true;
    },
    /** Report stage `key` failed; true when it was the first failure. @param {string} key @param {unknown} cause */
    fail(key, cause) {
      if (!model.fail(key, String(cause))) return false;
      failed();
      return true;
    },
    /** Whether the boot has ended, ready or failed. */
    settled: () => model.state().ready || model.state().failed !== null,
    state: () => model.state(),
  };
}

/**
 * The controller plus the page wiring: the reload link, `#appScript`, script errors, `styles`.
 * @param {HTMLElement} root @param {BootEnv} [env]
 */
export function startBoot(root, env = {}) {
  const boot = createBootController(root, env);
  const doc = root.ownerDocument;
  const win = env.win ?? /** @type {Window} */ (doc.defaultView);
  doc.getElementById('bootReloadHint')?.remove();
  const appDone = () => boot.state().stages.find((s) => s.key === 'app')?.state === 'done';
  doc
    .getElementById('appScript')
    ?.addEventListener('error', () => boot.fail('app', 'a page module did not download'));
  win.addEventListener('error', (e) => e.filename && !appDone() && boot.fail('app', e.message));
  watchStyles(doc).then(
    () => boot.done('styles'),
    (e) => boot.fail('styles', e?.message ?? e),
  );
  return boot;
}

const root = typeof document === 'undefined' ? null : document.getElementById('startupLoader');
const boot = root ? startBoot(root) : null;

/** Report Boot_Stage `key` done (a no-op on a page without the loader). @param {string} key */
export const bootDone = (key) => boot?.done(key) ?? false;
/** Report Boot_Stage `key` failed with `cause`. @param {string} key @param {unknown} cause */
export const bootFail = (key, cause) => boot?.fail(key, cause) ?? false;
/** Whether the boot has ended (true on a page without the loader). */
export const bootSettled = () => boot?.settled() ?? true;
