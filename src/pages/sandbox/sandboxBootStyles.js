/**
 * The `styles` Boot_Stage probe of the Startup_Loader (canvas-first-ui task 36.1, Req 44.4;
 * design §38). It settles when all of these hold:
 * - every page stylesheet (`tokens.css`, `components.css`) has loaded. Module scripts run only
 *   once the parser-inserted stylesheets before them have loaded or failed, and each link's
 *   `onerror` records a failure as `data-failed`, so a recorded error or a missing sheet here
 *   is a failure; `GRACE_MS` covers a browser that has not settled one yet;
 * - the Tailwind runtime is there (`window.tailwind`) and its utilities are attached: the
 *   `.sr-only` page heading and the late `#toolbarMount` compute `position: absolute`, so the
 *   build that landed saw the end of the document. Its `<style>` then moves after the page
 *   links (`keepUtilitiesLast`), so utilities still win over component rules as before;
 * - the web fonts have loaded, or `FONT_CAP_MS` has passed. Fallback faces are not a failure,
 *   and a fonts stylesheet that did not load is skipped (`display=swap` swaps them in later).
 * It rejects when a page stylesheet or the runtime did not load.
 * @module pages/sandbox/sandboxBootStyles
 */

/** The longest the `styles` stage waits for the web fonts (ms). */
export const FONT_CAP_MS = 3000;
/** How long a page stylesheet with no sheet yet may still load (ms). */
export const GRACE_MS = 1000;
/** The faces the fonts stylesheet declares (`index.html`), loaded for their Latin subset. */
export const FONT_FACES = Object.freeze(
  ['400', '500', '600', '700']
    .map((w) => `${w} 1em Inter`)
    .concat(['400', '500', '600'].map((w) => `${w} 1em "JetBrains Mono"`)),
);
/** Elements whose computed `position` is `absolute` once the Tailwind utilities apply. */
const PROBES = ['body > h1.sr-only', '#toolbarMount'];

/** @param {HTMLLinkElement} l */
const isFonts = (l) => /fonts\.googleapis\.com/.test(l.href);

/** Whether the link's `onerror` (index.html) recorded a failed load. @param {HTMLLinkElement} l */
const failed = (l) => 'failed' in l.dataset;

/**
 * A page stylesheet. Chrome gives a link whose load failed an empty `sheet`, so the recorded
 * error is checked first, and `sheet` counts as loaded only without it.
 * @param {HTMLLinkElement} link @param {Window} win
 * @returns {Promise<void>}
 */
function sheetOf(link, win) {
  const bad = () => new Error(`stylesheet ${link.getAttribute('href')} did not load`);
  if (failed(link)) return Promise.reject(bad());
  if (link.sheet) return Promise.resolve();
  return new Promise((ok, no) => {
    link.addEventListener('load', () => ok(), { once: true });
    link.addEventListener('error', () => no(bad()), { once: true });
    win.setTimeout(() => (link.sheet && !failed(link) ? ok() : no(bad())), GRACE_MS);
  });
}

/**
 * Keep the cascade order the page had with its stylesheets in `<head>`: the runtime appends its
 * `<style>` to `<head>`, now before the page links in `<body>`, so move it after the last of
 * them. The runtime keeps its reference and rewrites that element in place on each build.
 * @param {Document} doc @param {HTMLLinkElement[]} links
 */
export function keepUtilitiesLast(doc, links) {
  const own = [...doc.head.querySelectorAll('style:not([id])')].find((s) =>
    s.textContent?.includes('--tw-'),
  );
  if (own && links.length) links[links.length - 1].after(own);
}

/**
 * @param {Document} doc @param {Window & { tailwind?: unknown }} win @param {HTMLLinkElement[]} links
 * @returns {Promise<void>}
 */
function utilities(doc, win, links) {
  if (!win.tailwind) return Promise.reject(new Error('the Tailwind runtime did not load'));
  const els = PROBES.map((s) => doc.querySelector(s)).filter((el) => el !== null);
  const on = () => els.every((el) => win.getComputedStyle(el).position === 'absolute');
  return new Promise((ok) => {
    const poll = () => (on() ? ok(keepUtilitiesLast(doc, links)) : win.setTimeout(poll, 50));
    poll();
  });
}

/** @param {Document} doc @param {HTMLLinkElement | undefined} link @param {Window} win */
function fonts(doc, link, win) {
  if (!link?.sheet || failed(link) || !doc.fonts) return Promise.resolve();
  const loaded = Promise.all(FONT_FACES.map((f) => doc.fonts.load(f).catch(() => [])));
  const cap = new Promise((r) => win.setTimeout(r, FONT_CAP_MS));
  return Promise.race([loaded.then(() => doc.fonts.ready), cap]).then(() => undefined);
}

/**
 * Watch the `styles` stage of `doc`.
 * @param {Document} doc
 * @returns {Promise<void>}
 */
export function watchStyles(doc) {
  const win = /** @type {Window & typeof globalThis} */ (doc.defaultView);
  const links = /** @type {HTMLLinkElement[]} */ ([
    ...doc.querySelectorAll('link[rel="stylesheet"]'),
  ]);
  return Promise.all([
    ...links.filter((l) => !isFonts(l)).map((l) => sheetOf(l, win)),
    utilities(doc, win, links),
    fonts(doc, links.find(isFonts), win),
  ]).then(() => undefined);
}
