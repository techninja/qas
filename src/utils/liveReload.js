/**
 * The dev server's live reload, on the page side (`/_reload`, src/server.js).
 * The server sends `event: hello` with its boot time on every connect,
 * `event: reload` when a file under src/ changes, and a `: ping` comment
 * every 25 s, so an HTTPS proxy never sees the stream idle.
 *
 * - Drops never reload: EventSource reconnects by itself; only once it gives
 *   up (CLOSED) is it recreated, after 1 s, 2 s, 4 s … up to 15 s.
 * - A reload request is `event: reload`, or a `hello` whose boot time is not
 *   the first one seen (the server restarted).
 * - On localhost (`localhost`, `127.0.0.1`, `::1`) a request reloads the
 *   page. On any other origin (the tablet through the proxy, a LAN IP) it
 *   shows one "Updated · tap to reload" pill instead, so a save never resets
 *   the page mid-interaction.
 * - `?live=auto` reloads by itself on any origin; `?live=off` opens no stream.
 *
 * `reloadMode`, `decide`, and `backoffMs` are pure; `startLiveReload` wires
 * them to the page. A stub EventSource that never emits (the Playwright
 * noReload hook) leaves the page as it is.
 * @module utils/liveReload
 */

/** Hostnames where a reload request reloads by itself (the URL API brackets IPv6). */
export const LOCAL_HOSTS = Object.freeze(['localhost', '127.0.0.1', '::1', '[::1]']);
/** First and largest delay before a CLOSED stream is recreated. */
export const BACKOFF_MS = Object.freeze({ first: 1000, max: 15000 });
/** Id of the pill's live region. */
export const PILL_ID = 'liveReloadPill';
/** The pill's visible text and its button's accessible name. */
export const PILL_TEXT = 'Updated · tap to reload';
export const PILL_NAME = 'Updated: tap to reload the page';

/**
 * @typedef {'auto' | 'ask' | 'off'} ReloadMode
 * @typedef {{ boot: number | null }} ReloadState  the first boot time seen
 * @typedef {{ type: 'hello', boot: number | null } | { type: 'reload' } | { type: 'error' }} StreamEvent
 */

/**
 * What a reload request does at this location: `auto` reloads, `ask` shows
 * the pill, `off` opens no stream.
 * @param {{ hostname: string, search: string }} loc
 * @returns {ReloadMode}
 */
export function reloadMode(loc) {
  const live = new URLSearchParams(loc.search).get('live');
  if (live === 'off' || live === 'auto') return live;
  return LOCAL_HOSTS.includes(loc.hostname) ? 'auto' : 'ask';
}

/**
 * Fold one stream event into the state: whether it is a reload request.
 * An error never is; a hello is when its boot differs from the first one.
 * @param {ReloadState} state @param {StreamEvent} ev
 * @returns {{ state: ReloadState, reload: boolean }}
 */
export function decide(state, ev) {
  if (ev.type === 'reload') return { state, reload: true };
  if (ev.type !== 'hello' || ev.boot === null) return { state, reload: false };
  if (state.boot === null) return { state: { boot: ev.boot }, reload: false };
  return { state, reload: ev.boot !== state.boot };
}

/** Delay before the `attempt`-th recreation (0-based). @param {number} attempt */
export function backoffMs(attempt) {
  return Math.min(BACKOFF_MS.max, BACKOFF_MS.first * 2 ** Math.max(0, attempt));
}

/** The boot time in a hello's data, or null. @param {unknown} data */
export function parseBoot(data) {
  try {
    const boot = JSON.parse(String(data))?.boot;
    return Number.isFinite(boot) ? boot : null;
  } catch {
    return null;
  }
}

/**
 * Top-centre, under the docked Toolbar, its Toolbar_Handle and the Mode_Chip (bottom ≈102 px),
 * ending 4 px left of their axis as the Mode_Chip does: on a 768 px tablet the default
 * right-hand panel column starts at that axis, and a centred pill covered a panel title.
 */
const PILL_CSS =
  'position:fixed;top:7.5rem;left:50%;translate:calc(-100% - 0.25rem) 0;z-index:60;pointer-events:none';
const BUTTON_CSS = [
  'min-height:44px;min-width:44px;padding:0 1rem;pointer-events:auto;cursor:pointer',
  'border:1px solid #38bdf8;border-radius:999px;background:rgb(2 6 23 / 90%);color:#e2e8f0',
  'box-shadow:0 4px 12px rgb(0 0 0 / 35%);font:600 14px/1 system-ui,sans-serif;white-space:nowrap',
].join(';');

/**
 * Show the pill (once: a second request keeps the first pill). A tap reloads.
 * @param {Document} doc @param {{ reload(): void }} loc
 * @returns {HTMLElement} the pill's live region
 */
export function showPill(doc, loc) {
  const old = doc.getElementById(PILL_ID);
  if (old) return old;
  const region = Object.assign(doc.createElement('div'), { id: PILL_ID });
  region.setAttribute('role', 'status');
  region.style.cssText = PILL_CSS;
  doc.body.append(region);
  const button = Object.assign(doc.createElement('button'), { type: 'button' });
  button.setAttribute('aria-label', PILL_NAME);
  button.style.cssText = BUTTON_CSS;
  button.textContent = PILL_TEXT;
  button.addEventListener('click', () => loc.reload());
  region.append(button);
  return region;
}

/**
 * Open the reload stream for this page and act on its requests.
 * @param {any} [win] the page's window
 * @returns {ReloadMode | null} the mode, or null with no EventSource
 */
export function startLiveReload(win = globalThis) {
  const mode = reloadMode(win.location);
  if (mode === 'off' || typeof win.EventSource !== 'function') return mode === 'off' ? mode : null;
  /** @type {ReloadState} */
  let state = { boot: null };
  let attempt = 0;
  const request = () =>
    mode === 'auto' ? win.location.reload() : showPill(win.document, win.location);
  /** @param {StreamEvent} ev */
  const handle = (ev) => {
    const next = decide(state, ev);
    state = next.state;
    if (next.reload) request();
  };
  const open = () => {
    const es = new win.EventSource('/_reload');
    es.addEventListener('hello', (/** @type {MessageEvent} */ e) => {
      attempt = 0;
      handle({ type: 'hello', boot: parseBoot(e.data) });
    });
    es.addEventListener('reload', () => handle({ type: 'reload' }));
    es.addEventListener('error', () => {
      handle({ type: 'error' });
      if (es.readyState !== 2) return; // CONNECTING: the browser retries by itself
      es.close();
      setTimeout(open, backoffMs(attempt++));
    });
  };
  open();
  return mode;
}
