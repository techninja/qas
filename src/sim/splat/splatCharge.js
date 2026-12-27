/**
 * Partial charge → cloud size and colour of the Splat_Renderer (Req 21.3), pure.
 *
 * The charge q is the snapshot's per-atom charge (`ATOM_F.Q`, the kernel's
 * `atoms[b+10]`: the Charge_Model partial charge, e.g. sqe-dsf, or the fixed
 * scene charge under the other presets).
 *
 * - Charge states (`chargeStates`): q (clamped to the states drawn) is split
 *   between ⌊q⌋ and ⌊q⌋ + 1 with weights 1 − t and t, t = q − ⌊q⌋. Each state draws
 *   its own Slater valence shell, so Na⁺ draws the compact 2s² 2p⁶ shell
 *   rather than an emptied 3s, Cl⁻ a closed 3p⁶, and a bare nucleus (H⁺,
 *   He²⁺, Be⁴⁺) nothing. With the Subatomic_Layer q is the composition's
 *   Z − e plus the Charge_Model's polarisation, so the states follow e.
 * - Size (`cloudRadius`): a state with one more electron screens more, so
 *   its Z_eff is lower and its ⟨r⟩ larger; the mixture's electron-weighted
 *   ⟨r⟩ never grows as q rises: the more negative the atom, the larger the
 *   cloud. The cloud's density follows the electron count Σ w·e.
 * - Colour (`cloudColour`, Density_Mode): the element colour mixed by
 *   0.6·min(1, |q|) toward electron-rich blue (q < 0) or electron-poor red
 *   (q > 0).
 * - Phase colour (`phaseColour`, Orbitals_Mode, tasks 21.3 and 23.3): the
 *   orbital phase in the Okabe–Ito orange and blue hues (M. Okabe and K.
 *   Ito, "Color Universal Design", 2008), + a light amber and − a deep blue,
 *   so the phases differ in hue and in luminance (2.2:1, at least 1.7:1
 *   under the simulated protanopia, deuteranopia and tritanopia of
 *   splatPalette.js), the same for every element (the symbols name the
 *   atoms). The partial charge is a subtle tint on top, at most
 *   PHASE_TINT_MAX toward blue or red, each moved to the phase's own
 *   luminance (`PHASE_TARGETS`), so the tint shifts the hue but keeps the
 *   phases' luminance apart; + stays warm (R > B) and − cool (B > R).
 * - Covalency (`covalency`): 1 − (Δq/2)², clamped to [0, 1], scales the
 *   density a bond shares, so a full ion pair (Δq = 2) shares none.
 * @module sim/splat/splatCharge
 */
import { A0_PM, valenceShell } from '#sim/splat/slaterRules.js';
import { matchLuminance } from '#sim/splat/splatPalette.js';

/**
 * Charge states drawn: from −2 up to the bare nucleus +Z (subatomic-expansion
 * task 11.10; +3 before, which drew a bare Be⁴⁺ as Be³⁺), never more added
 * than close the shell up to the next noble gas (H⁻, O²⁻, Cl⁻, no Ar⁻), past
 * which Slater's rules give no bound state.
 */
export const Q_MIN = -2;
const NOBLE = [2, 10, 18, 36, 54, 86, 118];
/** Most negative charge state of `Z`. @param {number} Z */
export const minState = (Z) => Math.max(Q_MIN, Z - (NOBLE.find((g) => g >= Z) ?? Z));
/** Electron-rich (q < 0) and electron-poor (q > 0) colour targets, sRGB 0–255. */
export const RICH = Object.freeze([0, 96, 255]);
export const POOR = Object.freeze([255, 64, 0]);
/** Largest colour shift, reached at |q| = 1. */
export const SHIFT_MAX = 0.6;
/** A state weight below this is dropped and its share given to the other state. */
const W_MIN = 0.02;

/**
 * Integer charge states of a partial charge and their weights (adding to 1).
 * @param {number} q @param {number} Z
 * @returns {{ q: number, w: number }[]}
 */
export function chargeStates(q, Z) {
  const qc = Math.min(Z, Math.max(minState(Z), Number.isFinite(q) ? q : 0));
  const lo = Math.floor(qc),
    t = qc - lo;
  if (t < W_MIN) return [{ q: lo, w: 1 }];
  if (t > 1 - W_MIN) return [{ q: lo + 1, w: 1 }];
  return [
    { q: lo, w: 1 - t },
    { q: lo + 1, w: t },
  ];
}

/** @type {Map<string, { electrons: number, meanR: number }>} */
const stats = new Map();
/** Electrons and ⟨r⟩ (pm) of the valence shell of `Z` in state `q`. @param {number} Z @param {number} q */
export function shellStats(Z, q) {
  const key = `${Z}|${q}`;
  let s = stats.get(key);
  if (!s) {
    const shell = valenceShell(Z, q);
    const electrons = shell.reduce((t, x) => t + x.e, 0);
    const meanR = electrons
      ? (shell.reduce((t, x) => t + x.e * x.meanA0, 0) / electrons) * A0_PM
      : 0;
    stats.set(key, (s = { electrons, meanR }));
  }
  return s;
}

/**
 * Electron-weighted mean radius (pm) of the cloud of `Z` at partial charge
 * `q`; 0 when it draws no electrons (H⁺).
 * @param {number} Z @param {number} q
 */
export function cloudRadius(Z, q) {
  let e = 0,
    er = 0;
  for (const st of chargeStates(q, Z)) {
    const s = shellStats(Z, st.q);
    e += st.w * s.electrons;
    er += st.w * s.electrons * s.meanR;
  }
  return e > 0 ? er / e : 0;
}

/** Electrons the cloud of `Z` draws at partial charge `q`. @param {number} Z @param {number} q */
export const cloudElectrons = (Z, q) =>
  chargeStates(q, Z).reduce((t, st) => t + st.w * shellStats(Z, st.q).electrons, 0);

/**
 * Cloud colour (sRGB 0–255) of an element colour `rgb` at partial charge `q`.
 * @param {readonly number[]} rgb @param {number} q
 * @param {number} [shift]  the mix at |q| ≥ 1 @param {readonly (readonly number[])[]} [targets]
 *   the colours toward which q < 0 and q > 0 shift @returns {number[]}
 */
export function cloudColour(rgb, q, shift = SHIFT_MAX, targets = [RICH, POOR]) {
  const v = Number.isFinite(q) ? q : 0;
  const t = shift * Math.min(1, Math.abs(v));
  const to = v < 0 ? targets[0] : targets[1];
  return [0, 1, 2].map((i) => rgb[i] + (to[i] - rgb[i]) * t);
}

/**
 * Orbitals_Mode phase colours, sRGB 0–255 (task 23.3): + amber (the Okabe–Ito orange lightened,
 * relative luminance 0.57) and − blue (between the Okabe–Ito sky blue and blue, 0.24).
 */
export const PHASE_PLUS = Object.freeze([247, 190, 30]);
export const PHASE_MINUS = Object.freeze([30, 136, 229]);
/** Largest partial-charge tint of a phase colour, reached at |q| = 1. */
export const PHASE_TINT_MAX = 0.25;
/** Per phase (+, −): its tint targets, RICH and POOR at the phase colour's luminance. */
export const PHASE_TARGETS = Object.freeze(
  [PHASE_PLUS, PHASE_MINUS].map((c) =>
    Object.freeze([RICH, POOR].map((t) => Object.freeze(matchLuminance(t, c)))),
  ),
);
/**
 * Phase colour (sRGB 0–255) of an orbital lobe of sign `phase` at partial charge `q`.
 * @param {number} phase @param {number} q
 */
export const phaseColour = (phase, q) =>
  phase < 0
    ? cloudColour(PHASE_MINUS, q, PHASE_TINT_MAX, PHASE_TARGETS[1])
    : cloudColour(PHASE_PLUS, q, PHASE_TINT_MAX, PHASE_TARGETS[0]);

/** Share of a bond's overlap density kept at charges `qa`, `qb`. @param {number} qa @param {number} qb */
export function covalency(qa, qb) {
  const d = (Number.isFinite(qa) ? qa : 0) - (Number.isFinite(qb) ? qb : 0);
  return Math.max(0, Math.min(1, 1 - (d / 2) ** 2));
}
