/**
 * The Boot_Stage model of the Startup_Loader (canvas-first-ui task 36.1, Req 44.4–44.6, 44.9,
 * 44.10, 44.17; design §38, Property 56). Pure: the page controller (`sandboxBoot.js`) feeds it
 * the reports and the clock, and renders `state()`.
 * - A `done` may arrive in any order and more than once; the stage in progress (`current`) is
 *   the first stage not done, so it never moves back.
 * - The last stage (`frame`) counts only once every other stage is done; an earlier report is
 *   ignored, and the page reports again on its next frame. The accepted one sets `ready`, once.
 * - The first failure is terminal: later reports change nothing. A stage already done cannot fail.
 * - `tick(now)` fails the stage in progress with the cause `timeout` once it has been current for
 *   longer than `timeoutMs`, counted from the report that made it current (or from `start`).
 * @module utils/bootStages
 */

/** @typedef {{ key: string, label: string }} BootStage */
/** @typedef {'waiting' | 'active' | 'done' | 'failed'} StageState */
/**
 * @typedef {object} BootState
 * @property {(BootStage & { state: StageState })[]} stages
 * @property {number} current  index of the first stage not done (`stages.length` once all are)
 * @property {{ key: string, cause: string } | null} failed
 * @property {boolean} ready
 */

/** The sandbox Boot_Stages, in order, with their plain-language labels. */
export const BOOT_STAGES = Object.freeze(
  /** @type {BootStage[]} */ ([
    { key: 'styles', label: 'Styling the page' },
    { key: 'app', label: 'Loading the app' },
    { key: 'worker', label: 'Starting the simulation worker' },
    { key: 'kernel', label: 'Loading the physics kernel' },
    { key: 'scene', label: 'Loading the scene' },
    { key: 'frame', label: 'Drawing the first frame' },
  ]).map((s) => Object.freeze(s)),
);

/**
 * The Stage_Timeout (ms): the longest a stage may stay in progress before it fails. Design §38
 * keeps it at least twice the slowest stage measured under the checkpoint 37 throttling; task
 * 36.1 measured `app` at about 44 s there (427 unbundled modules over 3G), so 90 s, not 45 s.
 */
export const STAGE_TIMEOUT_MS = 90000;

/**
 * @param {readonly BootStage[]} [stages]
 * @param {{ timeoutMs?: number, start?: number }} [o]  `start`: when the first stage became current
 */
export function createBoot(stages = BOOT_STAGES, { timeoutMs = STAGE_TIMEOUT_MS, start = 0 } = {}) {
  const keys = stages.map((s) => s.key);
  const last = keys.length - 1;
  const done = new Set();
  /** @type {{ key: string, cause: string } | null} */
  let failed = null;
  let ready = false;
  let current = 0;
  let since = start;
  const over = () => failed !== null || ready;

  return {
    /** Report stage `key` done at time `now`; true when the report was accepted. */
    done(/** @type {string} */ key, now = since) {
      const i = keys.indexOf(key);
      if (over() || i < 0 || done.has(key)) return false;
      if (i === last && done.size < last) return false; // a frame before the other stages
      done.add(key);
      const was = current;
      while (current < keys.length && done.has(keys[current])) current++;
      if (current !== was) since = now;
      if (i === last) ready = true;
      return true;
    },
    /** Report stage `key` failed with `cause`; true when it was the first failure. */
    fail(/** @type {string} */ key, cause = 'failed') {
      if (over() || !keys.includes(key) || done.has(key)) return false;
      failed = { key, cause: String(cause) };
      return true;
    },
    /** Fail the stage in progress as timed out when it has been current too long; true if it did. */
    tick(/** @type {number} */ now) {
      if (over() || now - since <= timeoutMs) return false;
      failed = { key: keys[current], cause: 'timeout' };
      return true;
    },
    /** @returns {BootState} */
    state() {
      /** @param {string} k @param {number} i @returns {StageState} */
      const of = (k, i) => {
        if (failed?.key === k) return 'failed';
        if (done.has(k)) return 'done';
        return i === current && !failed ? 'active' : 'waiting';
      };
      return {
        stages: stages.map((s, i) => ({ ...s, state: of(s.key, i) })),
        current,
        failed: failed && { ...failed },
        ready,
      };
    },
  };
}
