/**
 * The Inspector's ionization line and the `unboundAnion` reason
 * (subatomic-expansion task 3.17, Req 30.4–30.8; design Component 17), from
 * the page copy of the Ionization_Table (`src/data/ionization.js`). The
 * line names what the e⁻ buttons book: "next ionization 10.45 eV" (− e)
 * and, for a neutral atom, "electron affinity 3.059 eV" (+ e). A NIST mark,
 * a calculated or limit affinity and a Slater estimate show the
 * Illustrative_Marker with the reason. Pure, so node tests drive it.
 * @module sim/inspectorCompIon
 */
import { EA_TEXT, IE_TEXT } from '#data/ionization.js';
import { COL, ELEMENTS_ALL } from '#data/elementsAll.js';
import { slaterIe } from '#sim/ionizationEstimate.js';
import { superscript, symbolOf } from '#sim/nuclideFormat.js';

/** @typedef {{ z: number, ne: number }} Counts */
/** @typedef {'' | '[]' | '()' | 'est'} IeMark */
/** @typedef {'measured' | 'calculated' | 'limit' | 'unbound' | 'unlisted'} EaKind */

const PERIOD_START = [0, 2, 10, 18, 36, 54, 86, 118];
/** Why each mark is illustrative (NIST ASD's own definitions). */
const IE_WHY = {
  '()': 'NIST ASD gives this ionization energy from a calculation ( ), not from evaluated measurements.',
  '[]': 'NIST ASD derives this ionization energy by interpolation or extrapolation [ ].',
  est: 'NIST ASD lists no value for this stage, so it is estimated with Slater’s rules.',
};
const EA_WHY = {
  calculated: 'Ning and Lu 2022 recommend a calculated electron affinity.',
  limit: 'Ning and Lu 2022 give only an upper limit for this electron affinity.',
  unlisted:
    'Ning and Lu 2022 list no electron affinity for this element, so adding or removing its extra electron books 0 eV.',
};
const ANION_WHY = 'No free atom binds this extra electron, so − e books 0 eV.';

/** A token's value text and mark: `(13.598)` → ['13.598', '()']. @param {string} t */
const unmark = (t) => (/^[[(]/.test(t) ? [t.slice(1, -1), `${t[0]}${t.at(-1)}`] : [t, '']);

/**
 * The ionization energy (eV) of the ion of element `z` with charge `q`
 * (0 ≤ q < z) and its mark, the Slater estimate (`est`) where NIST lists
 * none; null outside the table. `text` is the source's value text.
 * @param {number} z @param {number} q
 * @returns {{ ev: number, text: string, mark: IeMark } | null}
 */
export function ieOf(z, q) {
  const t = IE_TEXT[z - 1]?.split(' ')[q];
  if (!t || q < 0) return null;
  if (t === '-') return { ev: slaterIe(z, q), text: '', mark: 'est' };
  const [text, mark] = unmark(t);
  return { ev: Number(text), text, mark: /** @type {IeMark} */ (mark) };
}

/**
 * The electron affinity of element `z` (Ning and Lu 2022): value (null for an
 * unbound or unlisted element), value text and kind.
 * @param {number} z
 * @returns {{ ev: number | null, text: string, kind: EaKind }}
 */
export function eaOf(z) {
  const p = PERIOD_START.findIndex((s, i) => z > s && z <= PERIOD_START[i + 1]);
  const t = EA_TEXT[p]?.split(' ')[z - PERIOD_START[p] - 1] ?? '-';
  if (t === '-') return { ev: null, text: '', kind: 'unlisted' };
  if (t === '<0') return { ev: null, text: '', kind: 'unbound' };
  const [text, mark] = unmark(t.replace(/^</, ''));
  const kind = t[0] === '<' ? 'limit' : mark ? 'calculated' : 'measured';
  return { ev: Number(text), text, kind };
}

/** "13.60 eV", "204.4 keV": at most 4 significant digits, no more than the source gives. */
export function energyText(/** @type {number} */ ev, /** @type {string} */ text = '') {
  const digits = text ? text.replace('.', '').replace(/^0+/, '').length : 3;
  const p = Math.max(1, Math.min(4, digits));
  return ev >= 1000 ? `${(ev / 1000).toPrecision(p)} keV` : `${ev.toPrecision(p)} eV`;
}

/** "N⁻", "Cl²⁻". @param {number} z @param {number} charge  ≤ −1 */
export const anionName = (z, charge) => `${symbolOf(z)}${charge < -1 ? superscript(-charge) : ''}⁻`;
const elementName = (/** @type {number} */ z) =>
  String(ELEMENTS_ALL[z - 1]?.[COL.NAME] ?? symbolOf(z)).toLowerCase();

/**
 * Status-line reason of an `unboundAnion` refusal of + e on composition `c`
 * (Req 30.7). A queued + e may already have made the anion, so an element
 * whose anion is bound is refused for a second extra electron.
 * @param {Counts} c
 */
export function anionReason(c) {
  const charge = c.z - c.ne - 1;
  if (charge === -1 && eaOf(c.z).kind === 'unbound')
    return `${anionName(c.z, -1)} is unbound: ${elementName(c.z)} doesn’t hold an extra electron`;
  const k = Math.min(charge, -2);
  return `${anionName(c.z, k)} is unbound: no free atom holds a second extra electron`;
}

/**
 * The ionization line of composition `c`, its tooltip, and the marker.
 * @param {Counts} c
 */
export function ionizationView(c) {
  const q = c.z - c.ne;
  const why = new Set();
  const parts = [];
  const title = [];
  const ie = c.ne > 0 && q >= 0 ? ieOf(c.z, q) : null;
  if (ie) {
    const v = ie.mark === 'est' ? `≈ ${energyText(ie.ev)}` : energyText(ie.ev, ie.text);
    parts.push(`next ionization ${v}`);
    const src = ie.mark === 'est' ? 'Slater estimate' : 'NIST ASD ver. 5.12';
    title.push(`− e costs ${ie.text || `about ${ie.ev.toPrecision(4)}`} eV (${src}).`);
    if (ie.mark) why.add(IE_WHY[ie.mark]);
  } else if (c.ne === 0) parts.push('no electrons');
  const ea = q === 0 || q === -1 ? eaOf(c.z) : null;
  if (ea && ea.ev !== null) {
    parts.push(`electron affinity ${ea.kind === 'limit' ? '< ' : ''}${energyText(ea.ev, ea.text)}`);
    const at = ea.kind === 'limit' ? 'at most ' : '';
    title.push(`${q === 0 ? '+ e releases' : '− e costs'} ${at}${ea.text} eV (Ning and Lu 2022).`);
    if (ea.kind !== 'measured') why.add(EA_WHY[/** @type {'limit'} */ (ea.kind)]);
  } else if (ea?.kind === 'unlisted') {
    parts.push('electron affinity not known');
    why.add(EA_WHY.unlisted);
  } else if (ea || q < -1) {
    parts.push(q === 0 ? 'no bound anion' : 'extra electron unbound');
    if (q < 0) why.add(ANION_WHY);
  }
  const prev = q >= 1 ? ieOf(c.z, q - 1) : null;
  if (prev) {
    const v = prev.mark === 'est' ? `about ${prev.ev.toPrecision(4)}` : prev.text;
    title.push(`+ e releases ${v} eV, the ionization energy of the stage it restores.`);
  }
  return {
    ionization: parts.join(' · ') || '—',
    ionizationTitle: title.join(' '),
    ionIllustrative: why.size > 0,
    ionWhy: [...why].join(' '),
  };
}
