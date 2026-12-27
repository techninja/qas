/**
 * The Radiation_Analysis Tracks mode: track inspection (subatomic-expansion
 * task 13.22; Req 47.1–47.6; design Component 26 "Track inspection").
 * `mountTracks(el, ctx)` is the mode's `mount` (radiationAnalysisModes.js).
 *
 * - While the mode shows, a tap near a drawn track picks it
 *   (`sandboxTrackPick.js`, through the panel binding's `tracksShown`); in
 *   the Cloud_Chamber_View a tap picks one with the panel closed or in
 *   another mode and opens it here.
 * - The details card comes first, under the header: the held pick
 *   (rendererTracksPick.js `heldPick`, `onPick`) in words
 *   (`trackDetails.js`), at the Range_Scale the chamber legend reads. Close
 *   drops the pick and its highlight; so does closing the panel (`destroy`)
 *   and a new scene.
 * - The event list: the store's 50 newest births, decays and captures,
 *   newest first (`eventList`). A tap, Enter or Space on a row picks its
 *   entry: its details, and its track highlighted while that track is
 *   visible (`entryTrack`, `trackVisible`), held past the fade as a canvas
 *   pick is. One roving tab stop; the arrow keys, Home, End, PageUp and
 *   PageDown move it. The list holds still while frozen and while a pointer
 *   is down on it, so a row does not move under a finger.
 * Nothing here sends a Command (Req 44.6).
 * @module components/organisms/radiation-analysis/radiationAnalysisTracks
 */
import { bridge } from '#sim/wasmBridgeState.js';
import { eventList } from '#sim/radiationStore.js';
import { trackClock } from '#sim/rendererTracks.js';
import { legendRangeScale } from '#sim/rendererTracksLegend.js';
import { heldPick, holdPick, onPick, releasePick } from '#sim/rendererTracksPick.js';
import { trackVisible } from '#sim/trackPick.js';
import { entryTrack } from '#sim/trackDetails.js';
import { TRACKS_MARKUP, paintCard, paintEvents, rovingTarget } from './radiationAnalysisTracksDom.js'; // prettier-ignore

/** @typedef {import('./radiationAnalysisModes.js').ModeContext} ModeContext */
/** The store a view reads: null when the mirrored scene is newer. @param {ModeContext} c */
const storeOf = (c) => (c.store && !(bridge.lastEpoch > c.store.epoch) ? c.store : null);
/** How long the list holds after a pointer lifts, ms (the click comes after the lift). */
const HOLD_AFTER_MS = 350;

/** Keys for entries: one per entry object, for the rows' nodes. */
const keys = new WeakMap();
let nextKey = 1;
const keyOf = (/** @type {object} */ e) => keys.get(e) ?? (keys.set(e, `e${nextKey}`), `e${nextKey++}`); // prettier-ignore
/** True when `e` is the entry of `pick` (a canvas pick is a birth by id). @param {any} e @param {any} pick */
const isPicked = (e, pick) =>
  Boolean(pick) && (e === pick.entry || (e.type === 'birth' && pick.entry.type === 'birth' && e.id === pick.entry.id)); // prettier-ignore

/**
 * Mount the Tracks mode in `el`; the view also carries its display state `view` (tests, live checks).
 * @param {HTMLElement} el @param {ModeContext} ctx
 * @returns {import('./radiationAnalysisModes.js').ModeView}
 */
export function mountTracks(el, ctx) {
  el.innerHTML = TRACKS_MARKUP;
  const placeholder = /** @type {HTMLElement | null} */ (el.parentElement?.querySelector('[data-ra-placeholder]') ?? null); // prettier-ignore
  if (placeholder) placeholder.hidden = true;
  const q = (/** @type {string} */ s) => /** @type {HTMLElement} */ (el.querySelector(s));
  const [card, note, list] = [q('[data-ra-track-card]'), q('[data-ra-tracks-note]'), q('[data-ra-events]')]; // prettier-ignore
  /** @type {{ last: ModeContext, entries: any[], hold: boolean, timer: any, fromList: boolean, details: any }} */
  const v = { last: ctx, entries: [], hold: false, timer: 0, fromList: false, details: null };

  function paintList() {
    const s = storeOf(v.last);
    if (!v.last.frozen && !v.hold) v.entries = s ? eventList(s) : [];
    const pick = heldPick();
    const picked = v.entries.find((e) => isPicked(e, pick));
    const n = paintEvents(list, v.entries, v.entries.map(keyOf), picked ? keyOf(picked) : null);
    const hint = 'Tap a track on the canvas (within 24 px), or choose an entry.';
    note.textContent = n ? `The ${n} newest births, decays and captures, newest first${v.last.frozen ? ' (frozen)' : ''}. ${hint}` : `No births, decays or captures yet. ${hint}`; // prettier-ignore
  }
  const paint = () => {
    v.details = paintCard(card, heldPick(), legendRangeScale());
    paintList();
  };

  /** Pick entry `e` from the list: its record, lit while its track is visible (Req 47.3). */
  function choose(/** @type {any} */ e) {
    const s = storeOf(v.last);
    if (!s) return;
    const rec = entryTrack(e, s.index);
    v.fromList = true;
    holdPick({
      entry: e,
      rec,
      lit: Boolean(rec && trackVisible(rec, trackClock())),
      epoch: s.epoch,
    });
    v.fromList = false;
  }

  const offPick = onPick((pick) => {
    paint();
    if (pick && !v.fromList) card.scrollIntoView?.({ block: 'nearest' }); // a canvas pick: show its details
  });
  q('[data-ra-track-close]').addEventListener('click', () => {
    const had = card.contains(document.activeElement);
    releasePick();
    if (had) /** @type {HTMLElement | null} */ (list.querySelector('[tabindex="0"]'))?.focus(); // focus stays in the mode
  });
  list.addEventListener('click', (e) => {
    const b = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (e.target).closest?.('[data-ra-event]')); // prettier-ignore
    const entry = b && v.entries[[...list.children].indexOf(b)];
    if (!b || !entry) return;
    list.dataset.stop = b.dataset.raEvent;
    choose(entry);
  });
  list.addEventListener('keydown', (e) => {
    const rows = /** @type {HTMLElement[]} */ ([...list.children]);
    const to = rovingTarget(
      e.key,
      rows.indexOf(/** @type {HTMLElement} */ (e.target)),
      rows.length,
    );
    if (to < 0) return;
    e.preventDefault();
    for (const b of rows) b.tabIndex = b === rows[to] ? 0 : -1;
    list.dataset.stop = rows[to].dataset.raEvent;
    rows[to].focus();
  });
  list.addEventListener('pointerdown', () => {
    clearTimeout(v.timer);
    v.hold = true;
  });
  const lift = () => {
    clearTimeout(v.timer);
    v.timer = setTimeout(() => void (v.hold = false), HOLD_AFTER_MS);
  };
  for (const t of ['pointerup', 'pointercancel']) list.addEventListener(t, lift);

  return {
    draw(c) {
      v.last = c;
      const pick = heldPick();
      const s = storeOf(c);
      if (pick && (!s || pick.epoch !== s.epoch)) releasePick(); // a new scene: the pick is gone
      paint();
    },
    destroy() {
      offPick();
      clearTimeout(v.timer);
      releasePick(); // closing the panel closes the details (Req 47.4)
      el.replaceChildren();
      if (placeholder) placeholder.hidden = false;
    },
    choose,
    view: v,
  };
}
