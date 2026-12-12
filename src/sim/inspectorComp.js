/**
 * What the Inspector shows of an atom's Atom_Composition (subatomic-expansion
 * task 1.13, Req 5.3, 5.5, 23.4): the display fields of one Snapshot v2
 * composition record `{ z, n, ne, net, flags }` (`COMP_F`, `COMP_FLAG`), and
 * the reason text of a rejected `tickle`. Every value comes from the record
 * and the page copy of the Nuclide_Table; nothing here calls the kernel. A
 * nuclide with no `nuclides.js` row reads the Nuclide_Page_Data, whose
 * first use starts its fetch (`inspectorCompFull.js`, task 11.6). Pure
 * otherwise, so node tests drive it; the DOM side is `inspectorCompPanel.js`.
 * @module sim/inspectorComp
 */
import { COL } from '#data/nuclides.js';
import { COMP_FLAG } from '#sim/simProtocol.js';
import { decayText, nuclideRow, nuclideText, signed, symbolOf } from '#sim/nuclideFormat.js';
import { configIllustrative, configText } from '#sim/shellConfig.js';
import { nucleonReason, Z_ABOVE_MAX_WHY } from '#sim/inspectorCompWhy.js';
import { fullTierView, MASS_ESTIMATED_WHY } from '#sim/inspectorCompFull.js';
import { anionReason, ionizationView } from '#sim/inspectorCompIon.js';

/** @typedef {{ z: number, n: number, ne: number, net: number, flags: number }} CompRecord */
/** @typedef {'stable' | 'radioactive' | 'unknown'} Tone */

/** Label of an Unsupported_Element (Req 4.2, 23.4) and why. */
export const UNSUPPORTED_TEXT = 'Unsupported element (shown as inert)';
export const UNSUPPORTED_WHY =
  'No force-field row for this element: it interacts only by Lennard-Jones (and Coulomb when ' +
  'charged) with neon’s parameters, forms no bonds, and its size is illustrative.';
/** The reasons behind the Illustrative_Marker tags (Req 23.1); the tag text is in index.html. */
export const CONFIG_WHY =
  'Shells filled in Madelung order. A transition-metal ion really loses its outer s electrons ' +
  'first, and a few neutral atoms (Cr, Cu, …) differ, so this configuration is illustrative.';
export const MASS_WHY =
  'This nuclide is not in the nuclide table, so its mass is an estimate (Z + N u, or the ' +
  'β-stability line for an element with no tabulated isotope): illustrative.';

/**
 * Display fields of a composition record.
 * @param {CompRecord} c
 */
export function compositionView(c) {
  const has = (/** @type {number} */ bit) => (c.flags & bit) !== 0;
  const isomer = has(COMP_FLAG.ISOMER) ? 1 : 0;
  const untabulated = has(COMP_FLAG.UNTABULATED);
  const row = untabulated ? null : nuclideRow(c.z, c.n, isomer);
  // No Detailed_Tier row: the Nuclide_Page_Data, fetched the first time (task 11.6).
  const full = row || untabulated ? null : fullTierView(c, isomer);
  const exact = nuclideText(c.z, c.n, isomer);
  // Natural_Mode at the element's standard weight reads as the element; a
  // Natural_Mode atom stored at an isotope mass (isotope_ch4's D) as its nuclide.
  const natural = has(COMP_FLAG.NATURAL) && !has(COMP_FLAG.UNSUPPORTED) && row?.[COL.TOP] === 1;
  return {
    p: String(c.z),
    n: String(c.n),
    e: String(c.ne),
    symbol: symbolOf(c.z),
    massNumber: c.z + c.n,
    nuclide: natural ? `${symbolOf(c.z)} (natural)` : exact,
    nuclideTitle: natural
      ? `Natural isotopic mix at the standard atomic weight, counted as ${exact}`
      : `${exact}: ${c.z} protons and ${c.n} neutrons`,
    net: `net ${signed(c.net)}`,
    ...{ stabilityIllustrative: false, stabilityWhy: '', pending: null },
    ...(full ?? stabilityOf(row, has(COMP_FLAG.RADIOACTIVE), untabulated)),
    unsupported: has(COMP_FLAG.UNSUPPORTED),
    massIllustrative: untabulated || Boolean(full?.massEstimated),
    massWhy: untabulated ? MASS_WHY : MASS_ESTIMATED_WHY,
    config: configText(c.ne),
    configIllustrative: configIllustrative(c.z, c.net),
    ...ionizationView(c), // the e⁻ buttons' energies (task 3.17)
  };
}

/**
 * Stability text, tone and tooltip.
 * @param {import('#sim/nuclideFormat.js').NuclideRow | null} row
 * @param {boolean} radioactive @param {boolean} untabulated
 * @returns {{ stability: string, tone: Tone, stabilityTitle: string }}
 */
function stabilityOf(row, radioactive, untabulated) {
  if (untabulated || !row)
    return {
      stability: 'not in the nuclide table',
      tone: 'unknown',
      stabilityTitle: 'No half-life or decay data is committed for this nuclide.',
    };
  if (!radioactive)
    return { stability: 'stable', tone: 'stable', stabilityTitle: 'Stable (NUBASE2020).' };
  const d = decayText(row);
  return {
    stability: `radioactive · ${d.modes} · t½ ${d.halfLife}`,
    tone: 'radioactive',
    stabilityTitle: `Half-life ${d.halfLife}; decay ${d.branches} (NUBASE2020).`,
  };
}

/** Composition after op `op` (`+e -e +p -p +n -n`). @param {CompRecord} c @param {string} op */
export function afterOp(c, op) {
  const d = op[0] === '+' ? 1 : -1;
  const k = op[1];
  return {
    z: c.z + (k === 'p' ? d : 0),
    n: c.n + (k === 'n' ? d : 0),
    ne: c.ne + (k === 'e' ? d : 0),
  };
}

/** Why composition changes are unavailable while the Subatomic_Layer is off. */
export const LAYER_OFF_WHY =
  'Composition changes need the subatomic layer (Developer drawer → Subatomic layer)';

/**
 * Reason text of a `tickle` result other than `ok` (`TICKLE_RESULTS`). An
 * `unbound` or `noNuclide` result teaches why (`inspectorCompWhy.js`, task
 * 11.4), from the kernel's `hint` when the worker sent one.
 * @param {string | null} result  null: no Sim_Worker
 * @param {CompRecord | null | undefined} c  the atom's composition before the op
 * @param {string} op
 * @param {import('#sim/inspectorCompWhy.js').TickleHint | null} [hint]
 */
export function tickleReason(result, c, op, hint = null) {
  const t = hint ?? (c ? afterOp(c, op) : null);
  const nucleon = (/** @type {string} */ r) =>
    t ? nucleonReason(r, t, hint) : 'This nucleus cannot hold together';
  /** @type {Record<string, string>} */
  const why = {
    layerOff: LAYER_OFF_WHY,
    unbound: nucleon('unbound'),
    noNuclide: nucleon('noNuclide'),
    zBelowOne: 'At least one proton',
    zAboveMax: Z_ABOVE_MAX_WHY,
    nNegative: 'No neutrons left to remove',
    neNegative: 'No electrons left to remove',
    neOverflow: 'At most 255 electrons',
    unboundAnion: c ? anionReason(c) : 'This atom does not hold another electron',
    badSlot: 'This atom is no longer in the simulation',
    badOp: 'Unknown composition change',
    queueFull: 'Too many changes waiting; try again after the next frame',
  };
  if (result === null) return 'The simulation is not running';
  return why[result] ?? `Rejected (${result})`;
}
