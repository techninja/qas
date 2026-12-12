/**
 * Teaching text of the Inspector's composition buttons (subatomic-expansion
 * task 11.4, Req 27.3, 27.4, 32.4; design Component 14): why a nucleon op
 * was refused, and the ±p / ±n tooltip.
 *
 * A refused op names its target. For `unbound` (a listed resonance such as
 * ⁴H) and `noNuclide` (a (Z, N) outside the listed range of Z, such as
 * ¹⁴⁸I) the facts come from the kernel with the rejection (`TickleHint`,
 * `wasm_tickle_hint`): the listed and bound N ranges, the nearest bound N
 * and what the nucleus sheds. So no page copy of the Full_Tier is needed.
 * Without a hint (an older worker) the text names the nuclide only.
 * Pure, so node tests drive it.
 * @module sim/inspectorCompWhy
 */
import { nuclideText } from '#sim/nuclideFormat.js';

/** @typedef {import('#sim/simCoreCompCmds.js').TickleHint} TickleHint */

/** Why Z cannot go past 118 (Req 27.4). */
export const Z_ABOVE_MAX_WHY = 'No element beyond oganesson (Z = 118) is known';

const COUNTS = ['', 'a', 'two', 'three', 'four'];
/**
 * "a neutron", "two protons", …: `sheds` is +k neutrons or −k protons.
 * @param {number} sheds
 */
export function shedText(sheds) {
  const k = Math.abs(sheds);
  const kind = sheds > 0 ? 'neutron' : 'proton';
  return k === 1 ? `a ${kind}` : `${COUNTS[k] ?? k} ${kind}s`;
}

/**
 * The reason of an `unbound` or `noNuclide` rejection (Req 27.3).
 * @param {string} result  `unbound` or `noNuclide`
 * @param {{ z: number, n: number }} t  the target nuclide
 * @param {TickleHint | null | undefined} hint
 */
export function nucleonReason(result, t, hint) {
  const name = nuclideText(t.z, t.n);
  const tryIt = hint ? ` (try ${nuclideText(t.z, hint.nearest)})` : '';
  if (t.z === 2 && t.n === 0) {
    const he3 = tryIt || ' (try ³He)';
    return `²He is unbound: two protons with no neutron can’t hold together${he3}`;
  }
  if (!hint)
    return result === 'unbound'
      ? `${name} is unbound: it sheds a nucleon at once`
      : `${name} is not known: NUBASE2020 does not list it`;
  const side = hint.sheds > 0 ? 'neutron' : 'proton';
  if (result !== 'unbound') {
    // Not listed is not proof of unbound (¹⁴⁸I is likely a bound β⁻ emitter), so "counts as".
    const [lo, hi] = hint.listed.map((n) => nuclideText(t.z, n));
    const past = `so here it counts as past the ${side} drip line`;
    return `${name} is not known: NUBASE2020 lists ${lo} to ${hi}, ${past}${tryIt}`;
  }
  const beyond = hint.sheds > 0 ? t.n > hint.bound[1] : t.n < hint.bound[0];
  const where = beyond ? `beyond the ${side} drip line` : `though inside the ${side} drip line,`;
  return `${name} is unbound: ${where} it sheds ${shedText(hint.sheds)} at once${tryIt}`;
}

/**
 * Coulomb barrier (MeV) for a proton on a nucleus of charge `z` and mass
 * number `a`: V_C = 1.44 MeV·fm · Z₁Z₂ / R with R = 1.2 (A₁^⅓ + A₂^⅓) fm
 * (design Component 18, the sharp-cutoff barrier). ¹²⁷I gives 10.55 MeV.
 * @param {number} z @param {number} a
 */
export const coulombBarrierMeV = (z, a) => (1.44 * z) / (1.2 * (1 + Math.cbrt(a)));

/**
 * The ±p / ±n button tooltip for the atom whose composition is `c` (Req
 * 32.4): the buttons place the nucleon directly; in nature a slow neutron
 * needs no energy, and a free proton needs the Coulomb barrier energy.
 * @param {{ z: number, n: number }} c
 */
export function nucleonTip(c) {
  const v = coulombBarrierMeV(c.z, c.z + c.n);
  const mev = v >= 10 ? v.toFixed(1) : v.toFixed(2);
  return (
    'These buttons place or remove the nucleon directly, as an editor would. In nature a slow ' +
    'neutron has no charge, so nothing pushes it away and it is captured readily. A free proton ' +
    `must climb the Coulomb barrier, about ${mev} MeV for ${nuclideText(c.z, c.n)}, and at room ` +
    'temperature it has about 0.026 eV, so it never fuses. Real captures are not simulated yet.'
  );
}
