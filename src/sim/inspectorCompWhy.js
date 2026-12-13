/**
 * Teaching text of the Inspector's composition buttons (subatomic-expansion
 * tasks 11.4, 3.19 and 3.24, Req 27.3–27.5, 32.4; design Component 14): what
 * happened to a nucleus that cannot hold together, and the ±p / ±n tooltip
 * with the Coulomb barrier the Inspector's barrier line shows too.
 *
 * From task 3.19 an op onto a Particle_Unbound_Nuclide (a listed resonance
 * such as ⁴H, or a (Z, N) outside the listed range of Z such as ¹⁴⁸I) is
 * accepted, and Unbound_Breakup sheds its excess nucleons at the next
 * boundary. The Inspector shows the breakup as decay events ("⁴H → ³H + n")
 * and why it happened. The facts come from the kernel (`TickleHint`,
 * `wasm_tickle_hint`): the listed and bound N ranges, the nearest bound N
 * and what the nucleus sheds, so no page copy of the Full_Tier is needed.
 * Task 11.4's refusals, `unbound` and `noNuclide`, are no longer sent.
 * Pure, so node tests drive it.
 * @module sim/inspectorCompWhy
 */
import { nuclideText } from '#sim/nuclideFormat.js';

/** @typedef {import('#sim/simCoreCompCmds.js').TickleHint} TickleHint */
/** @typedef {import('#sim/simCoreBreakup.js').BreakupStep} BreakupStep */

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
 * Why nucleus `t` fell apart at once (Req 27.3): the drip line it lies
 * beyond and what it sheds, from the kernel's `hint` of the same nuclide.
 * @param {{ z: number, n: number }} t
 * @param {TickleHint | null | undefined} hint
 */
export function unboundReason(t, hint) {
  const name = nuclideText(t.z, t.n);
  if (t.z === 2 && t.n === 0)
    return '²He is unbound: two protons with no neutron can’t hold together';
  if (!hint || hint.z !== t.z || hint.n !== t.n)
    return `${name} is unbound: it sheds nucleons at once`;
  const side = hint.sheds > 0 ? 'neutron' : 'proton';
  if (t.n < hint.listed[0] || t.n > hint.listed[1]) {
    // Not listed is not proof of unbound (¹⁴⁸I is likely a bound β⁻ emitter), so "counts as".
    const [lo, hi] = hint.listed.map((n) => nuclideText(t.z, n));
    const past = `so here it counts as past the ${side} drip line and sheds ${side}s at once`;
    return `${name} is not known: NUBASE2020 lists ${lo} to ${hi}, ${past}`;
  }
  const beyond = hint.sheds > 0 ? t.n > hint.bound[1] : t.n < hint.bound[0];
  const where = beyond ? `beyond the ${side} drip line` : `though inside the ${side} drip line,`;
  return `${name} is unbound: ${where} it sheds ${shedText(hint.sheds)} at once`;
}
/** Breakup steps the chain names one by one; a longer one shows its ends. */
const STEPS_SHOWN = 4;
/**
 * An Unbound_Breakup as decay events, then why (Req 27.5; task 3.19):
 * "⁴H → ³H + n. ⁴H is unbound: beyond the neutron drip line it sheds a
 * neutron at once", or "⁵H → ⁴H + n → ³H + n. …". A liquid-drop mass in any
 * step adds the Illustrative_Marker note. '' for no steps.
 * @param {BreakupStep[]} steps  in order (`simCoreBreakup.js`)
 * @param {TickleHint | null | undefined} hint  the op's target
 */
export function breakupText(steps, hint) {
  if (!steps.length) return '';
  const arrows = steps.map((s) => ` → ${nuclideText(s.z1, s.n1)} + ${s.mode}`);
  const long = arrows.length > STEPS_SHOWN;
  const shown = long ? [...arrows.slice(0, 2), ' → …', arrows.at(-1)] : arrows;
  const [z, n] = [steps[0].z0, steps[0].n0];
  const chain = `${nuclideText(z, n)}${shown.join('')}${long ? ` (${steps.length} steps)` : ''}`;
  const ld = steps.some((s) => s.illustrative) ? ' (liquid-drop masses, illustrative)' : '';
  return `${chain}. ${unboundReason({ z, n }, hint)}${ld}`;
}

/**
 * Coulomb barrier (MeV) for a proton on a nucleus of charge `z` and mass
 * number `a`: V_C = 1.44 MeV·fm · Z₁Z₂ / R with R = 1.2 (A₁^⅓ + A₂^⅓) fm
 * (design Component 18, the sharp-cutoff barrier). ¹²⁷I gives 10.55 MeV.
 * @param {number} z @param {number} a
 */
export const coulombBarrierMeV = (z, a) => (1.44 * z) / (1.2 * (1 + Math.cbrt(a)));

/** A barrier in MeV as the tooltip and the Inspector line show it: "10.55 MeV". @param {number} mev */
export const barrierText = (mev) => `${mev.toFixed(2)} MeV`;

/**
 * The ±p / ±n button tooltip for the atom whose composition is `c` (Req
 * 32.4): the buttons place the nucleon directly; in nature a slow neutron
 * needs no energy, and a free proton needs the Coulomb barrier energy. Since
 * task 3.24 the simulation's own particles follow that rule.
 * @param {{ z: number, n: number }} c
 */
export function nucleonTip(c) {
  const v = barrierText(coulombBarrierMeV(c.z, c.z + c.n));
  return (
    'These buttons place or remove the nucleon directly, as an editor would. In nature a slow ' +
    'neutron has no charge, so nothing pushes it away and it is captured readily. A free proton ' +
    `must climb the Coulomb barrier, about ${v} for ${nuclideText(c.z, c.n)}, and at room ` +
    'temperature it has about 0.026 eV, so it never fuses. Neutron and proton particles in the ' +
    'simulation are captured the same way: a neutron at any energy, a proton only above the barrier.'
  );
}
