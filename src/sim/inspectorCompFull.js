/**
 * The Inspector's stability line for a nuclide with no `src/data/nuclides.js`
 * row (subatomic-expansion task 11.6, Req 26.7, 26.8, 26.11, 26.12; design
 * Component 14), from the Nuclide_Page_Data (`nuclideFull.js`). ¹²⁸Xe reads
 * "stable"; ¹²⁸I reads "radioactive · β⁻ / β⁺+EC · t½ 24.99 min", with the
 * tooltip "Half-life 24.99 min (NUBASE2020). Branches, in % of all decays:
 * β⁻ 93.1 % · β⁺+EC 6.9 %." The line names the main modes; the tooltip has
 * every item in NUBASE2020's order (`inspectorCompFullText.js`). Estimated
 * (#) and limit (<, >) values carry the Illustrative_Marker. A radioactive
 * nuclide the Decay_Engine cannot decay (the `NO_CHANNEL` bit, or no
 * half-life) says so instead, marked too: ²⁸²Cn reads "radioactive ·
 * spontaneous fission ≈ 100 % · t½ 1.1 ms · fission is not modelled, so
 * this atom will not decay here" (task 13.7, `inspectorCompNoDecay.js`).
 * One that also has a modelled mode says how it runs, marked: ²⁸⁶Fl reads
 * "radioactive · α / SF · SF 41 % not modelled here; α runs as 100 % · t½
 * 130 ms" (task 15.4, Req 51).
 *
 * Until the data is there the line shows the Snapshot's stability and says
 * the decay data is loading or unavailable (Req 26.8). The first such
 * composition starts the fetch (Req 26.7). Pure but for starting the load,
 * so node tests drive it.
 * @module sim/inspectorCompFull
 */
import { COMP_FLAG } from '#sim/simProtocol.js';
import {
  FULL_FLAG,
  fullKey,
  fullTierEntry,
  fullTierStatus,
  loadFullTier,
} from '#sim/nuclideFull.js';
import { decayItems, halfLifeOf, markedWhy } from '#sim/inspectorCompFullText.js';
import { noDecayFields, RENORM_TITLE, RENORM_WHY, renormNote } from '#sim/inspectorCompNoDecay.js';
import { halfLifeSeconds } from '#sim/nuclideFormat.js';

/** @typedef {import('#sim/nuclideFull.js').FullEntry} FullEntry */

/** The stability fields; the Illustrative_Marker shows when `why` is not empty. */
function fields(
  /** @type {string} */ stability,
  /** @type {'stable' | 'radioactive'} */ tone,
  /** @type {string} */ stabilityTitle,
  why = '',
) {
  return { stability, tone, stabilityTitle, stabilityIllustrative: why !== '', stabilityWhy: why };
}

/**
 * Stability fields of a loaded entry; `radioactive` is the Snapshot flag.
 * The line names the main modes of at least 1 %, largest first (all main
 * modes when none is), and the tooltip every item with its branch.
 * @param {FullEntry} e @param {boolean} radioactive
 */
export function fullStability(e, radioactive) {
  const items = decayItems(e.modes);
  if (!radioactive) {
    const could = items.map((m) => m.name).join(' or ');
    const note = could ? ` No decay has been seen; NUBASE2020 lists ${could} as possible.` : '';
    return fields('stable', 'stable', `Stable (NUBASE2020).${note}`);
  }
  const hl = halfLifeOf(e);
  const main = items.filter((m) => !m.part);
  const big = main.filter((m) => m.branch.op !== '<' && m.branch.value >= 1);
  const shown = (big.length ? big : main).slice().sort((a, b) => b.branch.value - a.branch.value);
  const modes = shown.length ? `${shown.map((m) => m.name).join(' / ')} · ` : '';
  const list = items.map((m) => `${m.name} ${m.branch.text}`).join(' · ');
  const has = (/** @type {(m: (typeof items)[number]) => boolean} */ f) => items.some(f);
  const notes = [
    list ? ` Branches, in % of all decays: ${list}.` : '',
    has((m) => m.part && m.key[0] === 'B') ? ' A β-delayed branch is part of its β branch.' : '',
    has((m) => m.part && m.key[0] !== 'B') ? ' β⁺+EC is the sum of its β⁺ and EC items.' : '',
    has((m) => m.branch.op === '?') ? ' ? = branch not measured.' : '',
  ];
  const title = `Half-life ${hl.text} (NUBASE2020).${notes.join('')}`;
  const vals = [{ label: 't½', v: hl }, ...items.map((m) => ({ label: m.name, v: m.branch }))];
  // Not a Decaying_Nuclide (task 13.7, Req 43.4): it will not decay here, whatever the clock.
  const stop =
    e.flags & FULL_FLAG.UNBOUND ? 0 : e.flags & (FULL_FLAG.NO_CHANNEL | FULL_FLAG.HL_NONE);
  if (stop) {
    const v = { shown, keys: items.map((m) => m.key), hl: hl.text, title, marked: markedWhy(vals) };
    return noDecayFields(stop & FULL_FLAG.NO_CHANNEL ? 'modes' : 'halfLife', v);
  }
  // A modelled and an unmodelled branch: the modelled run scaled up (task 15.4, Req 51, OD9).
  const note = renormNote(items);
  const line = `radioactive · ${modes}${note ? `${note} · ` : ''}t½ ${hl.text}`;
  const why = [markedWhy(vals), note ? RENORM_WHY : ''].filter(Boolean).join(' ');
  const f = fields(line, 'radioactive', note ? `${title} ${RENORM_TITLE}` : title, why);
  return { ...f, halfLifeS: halfLifeSeconds(e.halfLife) }; // for the Decay_Clock (task 3.16)
}

/** Why the Snapshot's ESTIMATED bit is illustrative before the page data says which value. */
export const ESTIMATED_WHY =
  'AME2020 or NUBASE2020 estimates this nuclide’s mass or half-life from systematics, so it is ' +
  'illustrative.';
/** Why an estimated Full_Tier mass is illustrative. */
export const MASS_ESTIMATED_WHY =
  'AME2020 estimates this mass from systematics (#) rather than a measurement, so it is ' +
  'illustrative.';

/** Tooltips of the stability line while the page data is not there, by `fullTierStatus`. */
const WAIT_TITLES = /** @type {Record<string, string>} */ ({
  loading: 'Loading the NUBASE2020 decay data of this nuclide.',
  failed:
    'The NUBASE2020 decay data could not be loaded; it is tried again for the next composition.',
  ready: 'The page copy of the nuclide table has no row for this nuclide.',
});

/**
 * Stability fields of composition `c` (its Snapshot `flags`) from the page
 * data. Starts the load when the data is not loaded; `pending` is that
 * load, after which the caller renders again, or null when no fetch runs.
 * A failed fetch is not retried for the same composition (`loadFullTier`).
 * @param {{ z: number, n: number, flags: number }} c @param {number} iso
 */
export function fullTierView(c, iso) {
  const e = fullTierEntry(c.z, c.n, iso);
  const p = e === undefined ? loadFullTier(fullKey(c.z, c.n, iso)) : null;
  const status = fullTierStatus();
  const pending = p && status === 'loading' ? p : null;
  const radioactive = (c.flags & COMP_FLAG.RADIOACTIVE) !== 0;
  if (e) {
    const massEstimated = (e.flags & FULL_FLAG.MASS_ESTIMATED) !== 0;
    return { ...fullStability(e, radioactive), massEstimated, pending };
  }
  const base = radioactive ? 'radioactive' : 'stable';
  const line = `${base} · decay data ${pending ? 'loading…' : 'unavailable'}`;
  const est = (c.flags & COMP_FLAG.ESTIMATED) !== 0;
  const why = est ? ESTIMATED_WHY : '';
  return { ...fields(line, base, WAIT_TITLES[status], why), massEstimated: false, pending };
}
