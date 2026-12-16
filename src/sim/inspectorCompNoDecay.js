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
 * Pure.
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
