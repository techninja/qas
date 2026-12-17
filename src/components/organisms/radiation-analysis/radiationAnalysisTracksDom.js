/**
 * The Tracks mode's markup and painting (subatomic-expansion task 13.22;
 * Req 47.2, 47.3, 47.5, 47.6; design Component 26 "Track inspection"), for
 * radiationAnalysisTracks.js:
 * - `TRACKS_MARKUP`: the details card first (right under the panel's
 *   header, hidden until a pick), its title, its Close button and its rows;
 *   then the note and the event list, a `listbox` of the 50 newest
 *   births, decays and captures, each row a native 44 px button with the
 *   `option` role;
 * - `paintCard`: the card's title, rows (`trackDetails.js` `pickDetails`)
 *   with their Illustrative_Markers, and whether the track is highlighted;
 * - `paintEvents`: the rows, keyed by entry, so a row that stays keeps its
 *   node (and its focus), each with the Illustrative_Marker when its parent
 *   is illustrative (task 13.24); `aria-selected` on the picked one and one
 *   roving tab stop (the picked row, else the last focused, else the first).
 * @module components/organisms/radiation-analysis/radiationAnalysisTracksDom
 */
import { entryText, entryWhy, pickDetails } from '#sim/trackDetails.js';

/** The mode's content. */
export const TRACKS_MARKUP =
  '<div class="ra-tracks"><section class="ra-track-card" data-ra-track-card aria-label="Track details" hidden>' +
  '<div class="ra-track-head"><h3 class="ra-track-title" data-ra-track-title aria-live="polite"></h3>' +
  '<button type="button" class="ra-btn" data-ra-track-close aria-label="Close the track details" title="Close the details and drop the highlight">Close</button></div>' +
  '<dl class="ra-track-rows" data-ra-track-rows></dl><p class="ra-energy-note" data-ra-track-lit></p></section>' +
  '<p class="ra-energy-note" data-ra-tracks-note></p>' +
  '<div class="ra-events" role="listbox" aria-label="Recent births, decays and captures, newest first" data-ra-events></div></div>'; // prettier-ignore

/** An Illustrative_Marker tag with its reason. @param {string} why */
function tag(why) {
  const t = Object.assign(document.createElement('span'), { className: 'illustrative-tag', textContent: 'illustrative', title: why }); // prettier-ignore
  t.setAttribute('role', 'note');
  t.setAttribute('aria-label', `illustrative: ${why}`);
  return t;
}

/**
 * Fill the card for `pick` (hidden with none) at the Range_Scale `rs`;
 * the rows are rebuilt only when their text changes.
 * @param {HTMLElement} card @param {import('#sim/rendererTracksPick.js').TrackPick | null} pick @param {number} rs
 */
export function paintCard(card, pick, rs) {
  card.hidden = !pick;
  if (!pick) return null;
  const d = pickDetails(pick, rs);
  const q = (/** @type {string} */ s) => /** @type {HTMLElement} */ (card.querySelector(s));
  if (q('[data-ra-track-title]').textContent !== d.title) q('[data-ra-track-title]').textContent = d.title; // prettier-ignore
  const lit = pick.lit ? 'Highlighted on the canvas until you pick another or close.' : pick.rec ? 'Its track has faded from the canvas.' : ''; // prettier-ignore
  q('[data-ra-track-lit]').textContent = lit;
  const rows = q('[data-ra-track-rows]');
  const sig = JSON.stringify(d.rows);
  if (rows.dataset.sig === sig) return d;
  rows.dataset.sig = sig;
  rows.replaceChildren(
    ...d.rows.map((r) => {
      const div = Object.assign(document.createElement('div'), { className: 'ra-track-row' });
      const dd = Object.assign(document.createElement('dd'), { textContent: r.text });
      if (r.why) dd.append(' ', tag(r.why));
      div.append(Object.assign(document.createElement('dt'), { textContent: r.label }), dd);
      return div;
    }),
  );
  return d;
}

/** A row's button for entry `e` under `key`. @param {any} e @param {string} key */
function row(e, key) {
  const t = entryText(e);
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'ra-event' }); // prettier-ignore
  b.setAttribute('role', 'option');
  b.dataset.raEvent = key;
  const span = (/** @type {string} */ cls, /** @type {string} */ text) => Object.assign(document.createElement('span'), { className: cls, textContent: text }); // prettier-ignore
  const sub = span('ra-event-sub', t.sub);
  // An illustrative parent's marker; an option's children are presentational, so it reads "illustrative".
  const why = entryWhy(e);
  if (why) sub.append(' ', Object.assign(span('illustrative-tag', 'illustrative'), { title: why }));
  b.append(span('ra-event-main', t.main), sub);
  return b;
}

/**
 * Show `entries` (newest first) in `list` under their `keys`, `picked` the
 * key of the picked one; rows that stay keep their nodes, a focused row
 * that left hands focus to the row now at its place.
 * @param {HTMLElement} list @param {any[]} entries @param {string[]} keys @param {string | null} picked
 */
export function paintEvents(list, entries, keys, picked) {
  const old = /** @type {HTMLElement[]} */ ([...list.children]);
  if (list.dataset.sig !== keys.join(',')) {
    list.dataset.sig = keys.join(',');
    const had = old.find((b) => b === document.activeElement);
    const at = had ? old.indexOf(had) : -1;
    const by = new Map(old.map((b) => [b.dataset.raEvent, b]));
    const want = entries.map((e, i) => by.get(keys[i]) ?? row(e, keys[i]));
    const keep = new Set(want);
    for (const b of old) if (!keep.has(b)) b.remove();
    want.forEach((b, i) => list.children[i] !== b && list.insertBefore(b, list.children[i] ?? null)); // prettier-ignore
    if (had && !keep.has(had)) /** @type {HTMLElement | undefined} */ (want[Math.min(at, want.length - 1)])?.focus(); // prettier-ignore
  }
  const rows = /** @type {HTMLElement[]} */ ([...list.children]);
  const stop = rows.find((b) => b.dataset.raEvent === picked) ?? rows.find((b) => b.dataset.raEvent === list.dataset.stop) ?? rows[0]; // prettier-ignore
  for (const b of rows) {
    b.setAttribute('aria-selected', String(b.dataset.raEvent === picked));
    b.tabIndex = b === stop ? 0 : -1;
  }
  return rows.length;
}

/** The roving keys: the row index `i` of `n` moves to. @param {string} key @param {number} i @param {number} n */
export function rovingTarget(key, i, n) {
  const to = /** @type {Record<string, number>} */ ({ ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: n - 1, PageDown: i + 10, PageUp: i - 10 })[key]; // prettier-ignore
  return to === undefined || i < 0 ? -1 : Math.max(0, Math.min(n - 1, to));
}
