/**
 * The Inspector's stability line for a radioactive nuclide that is not a
 * Decaying_Nuclide (subatomic-expansion task 13.7, Req 43.4; design
 * Component 25, OD9): it names the decay NUBASE2020 lists, the real
 * half-life, why the simulation will not decay the atom, and shows the
 * Illustrative_Marker. ²⁸²Cn reads "radioactive · spontaneous fission ≈ 100 %
 * · t½ 1.1 ms · fission is not modelled, so this atom will not decay here".
 *
 * Which nuclides: a Full_Tier row with the page data's `NO_CHANNEL` bit (a
 * half-life but no modelled channel; `wasm-kernel/tests/superheavy_chain.rs`
 * pins it to the kernel's `decay::is_decaying`), a bound one with no
 * half-life, and a Detailed_Tier row whose modes are all unmodelled (¹²⁸Te,
 * 2β⁻ only). An unbound nuclide is left to its Unbound_Breakup. The fields
 * carry no `halfLifeS`, so the Decay_Clock adds no "shown ≈ …", and
 * `noDecay`, so the layer-off note (`inspectorCompLayer.js`) stays away.
 *
 * Task 15.4 (Req 51, OD29): a nuclide with a modelled and an unmodelled
 * mode runs the modelled ones scaled up, and its line says so, marked:
 * ²⁸⁶Fl reads "SF 41 % not modelled here; α runs as 100 %". Pure.
 * @module sim/inspectorCompNoDecay
 */
import { COL } from '#data/nuclides.js';

/** Full names of the unmodelled NUBASE2020 keys, for the line. */
const LONG = /** @type {Record<string, string>} */ ({
  ...{ SF: 'spontaneous fission', 'B-SF': 'β⁻-delayed fission', 'B+SF': 'β⁺-delayed fission' },
  ...{ '2B-': 'double β⁻ decay', '2B+': 'double β⁺ decay' },
});
/** Detailed_Tier mode names the Decay_Engine does not model, as NUBASE2020 keys. */
const DETAILED_UNMODELLED = /** @type {Record<string, string>} */ ({ '2beta-': '2B-' });

/** The unmodelled process of a NUBASE2020 key (OD9), or ''. @param {string} key */
export function unmodelledOf(key) {
  if (/SF$/.test(key)) return 'fission';
  if (key === '2B-' || key === '2B+') return 'double β decay';
  return /^\d+[A-Z]/.test(key) ? 'cluster emission' : '';
}

/** Why the Illustrative_Marker shows, by the reason the atom will not decay. */
export const NO_DECAY_WHY = Object.freeze({
  modes:
    'In nature this nuclide decays, but only in ways the simulation does not model, so the atom ' +
    'keeps its nuclide here: its stability is illustrative.',
  halfLife:
    'NUBASE2020 gives no half-life for this nuclide, so the simulation has no decay rate for it ' +
    'and the atom keeps its nuclide: its stability is illustrative.',
});
/** What the tooltip adds. */
const NO_DECAY_TITLE = Object.freeze({
  modes:
    'The simulation does not model fission, double β decay or cluster emission, and drops a mode ' +
    'with no positive Q-value in AME2020, so nothing is left for this nuclide.',
  halfLife: 'With no half-life there is no decay rate.',
});

/**
 * @typedef {{ key: string, name: string, branch: { text: string } }} Item
 * A decay item: its NUBASE2020 key, short name (α, SF) and branch text.
 */
/**
 * Stability fields of a radioactive nuclide that will not decay here.
 * @param {'modes' | 'halfLife'} why  what stops it
 * @param {{ shown: Item[], keys: string[], hl: string, title: string, marked?: string }} v
 *   the main items, largest first; every item's key; the half-life text; the
 *   NUBASE2020 tooltip; why an estimate or limit is illustrative, if one is
 */
export function noDecayFields(why, { shown, keys, hl, title, marked = '' }) {
  const what = [...new Set(keys.map(unmodelledOf).filter(Boolean))].join(' and ');
  const verb = what.includes(' and ') ? 'are' : 'is';
  const reason =
    why === 'halfLife'
      ? 'NUBASE2020 gives no half-life'
      : what
        ? `${what} ${verb} not modelled`
        : 'its decay modes are not modelled';
  const modes = shown.map((m) => `${LONG[m.key] ?? m.name} ${m.branch.text}`).join(' / ');
  return {
    stability: `radioactive · ${modes ? `${modes} · ` : ''}t½ ${hl} · ${reason}, so this atom will not decay here`, // prettier-ignore
    tone: /** @type {'radioactive'} */ ('radioactive'),
    stabilityTitle: `${title} ${NO_DECAY_TITLE[why]}`,
    stabilityIllustrative: true,
    stabilityWhy: marked ? `${marked} ${NO_DECAY_WHY[why]}` : NO_DECAY_WHY[why],
    noDecay: true,
  };
}

/** The β items a β-delayed fission item is part of; the kernel carves it out of them. */
const BETA_OF = /** @type {Record<string, string[]>} */ ({ 'B-SF': ['B-', 'B'], 'B+SF': ['B+', 'EC+B+'] }); // prettier-ignore
/** What the tooltip and the marker's reason add when a branch is dropped (Req 51.3, OD9). */
export const RENORM_TITLE =
  'The simulation does not model fission, double β decay or cluster emission. It keeps the ' +
  'half-life and picks among the other branches by their measured shares (equal shares when ' +
  'none is measured), so they run scaled up to 100 %.';
export const RENORM_WHY =
  'In nature this nuclide also decays in ways not modelled here: the simulation drops those ' +
  'branches and scales the others up to make every decay, so the branch shares are illustrative.';

/** @typedef {Item & { part: boolean, branch: import('#sim/inspectorCompFullText.js').Value }} FullItem */ // prettier-ignore
/**
 * How the Decay_Engine runs a nuclide that lists an unmodelled item beside a
 * modelled one (Req 51; OD9): the unmodelled items and each modelled main
 * mode's share of the decays that run, largest first, or null. The kernel's
 * rule (`decay_modes::full_channels`) on the branches: `?` weighs 0 beside a
 * measured item (1 when all are `?`), a β-delayed fission item is carved out
 * of its β item, and a decay picks by weight / Σ weight. `fullChannels.test.js`
 * pins it to the build's mirror, Q-values included, on every `NO_CHANNEL`-free row.
 * @param {FullItem[]} items  `decayItems` of the entry
 */
export function renormalised(items) {
  const dropped = items.filter((m) => unmodelledOf(m.key));
  const equal = items.every((m) => m.branch.op === '?');
  const w = (/** @type {FullItem} */ m) => (m.branch.op === '?' ? Number(equal) : m.branch.value);
  const runs = /** @type {Map<string, number>} */ (new Map());
  for (const m of dropped.length ? items : []) {
    if (m.part || unmodelledOf(m.key)) continue;
    const cut = equal ? 0 : dropped.reduce((s, d) => s + (BETA_OF[d.key]?.includes(m.key) ? w(d) : 0), 0); // prettier-ignore
    const v = Math.max(0, w(m) - cut);
    if (v > 0) runs.set(m.name, (runs.get(m.name) ?? 0) + v);
  }
  const total = [...runs.values()].reduce((s, v) => s + v, 0);
  if (!(total > 0)) return null;
  const shares = [...runs].map(([name, v]) => ({ name, share: v / total }));
  return { dropped, runs: shares.sort((a, b) => b.share - a.share) };
}
/** "x, y and z". @param {string[]} xs */
const listOf = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0]);
/** "SF 41 % not modelled here; α runs as 100 %" (3 figures), or ''. @param {FullItem[]} items */
export function renormNote(items) {
  const r = renormalised(items);
  if (!r) return '';
  const runs = r.runs.map((m, k) => `${m.name} ${k ? 'as' : 'runs as'} ${Number((100 * m.share).toPrecision(3))} %`); // prettier-ignore
  return `${listOf(r.dropped.map((m) => `${m.name} ${m.branch.text}`))} not modelled here; ${listOf(runs)}`; // prettier-ignore
}

/**
 * The fields of a Detailed_Tier row whose every mode is unmodelled, else null.
 * @param {import('#sim/nuclideFormat.js').NuclideRow} row
 * @param {string} hl  the half-life text @param {string} title
 */
export function detailedNoDecay(row, hl, title) {
  const flat = /** @type {any[]} */ (row[COL.MODES]);
  const names = flat.filter((_, k) => k % 2 === 0);
  if (!names.length || !names.every((n) => DETAILED_UNMODELLED[n])) return null;
  const shown = names.map((n, k) => ({
    key: DETAILED_UNMODELLED[n],
    name: n,
    branch: { text: `${Number((flat[2 * k + 1] * 100).toPrecision(4))} %` },
  }));
  return noDecayFields('modes', { shown, keys: shown.map((s) => s.key), hl, title });
}
