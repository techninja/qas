/**
 * The Ionisation_Track styles (subatomic-expansion task 3.28; Req 34.3–34.8;
 * design Component 19 "Styles", "Fade"). Pure: widths per particle kind, the
 * wall-clock fade, the viridis energy colour, and the Bragg brightness from
 * the dry-air stopping table the kernel slows particles by (`#data/stopping.js`).
 *
 * - Width (canvas px): α 3 (thick), proton 2 (medium), e⁻ and e⁺ 1 (thin). The
 *   shapes come from the kernel's transport: an α barely scatters (short,
 *   straight), an electron scatters visibly (long, wiggly).
 * - Fade: a(t) = exp(−t/τ), τ = 0.5 s of wall-clock age, and 0 at t ≥ t_max =
 *   2 s, where exp(−4) ≈ 0.018 is the last visible step.
 * - Colour: log₁₀ of the kinetic energy at the segment's first vertex, 1 keV to
 *   10 MeV, on viridis (N. Smith and S. van der Walt, "A Better Default
 *   Colormap for Matplotlib", SciPy 2015; 9 stops of matplotlib's map).
 * - Brightness: α and proton ∝ S(E)/S(E₀), the ionising stopping power at the
 *   vertex over that at the track's first vertex, from `BRAGG_BASE` at the start
 *   up to 1, so the track brightens toward its end (the Bragg peak) and dims
 *   past it; e⁻ and e⁺ keep full brightness.
 * - Drawn opacity: fade × brightness on `OPACITY_STEPS` steps of half an
 *   e-fold each, `stepAlpha(k)` = exp(−k/2); step 8 and above is not drawn, so
 *   the drawn opacity never rises with age and is 0 from t_max on (Property 28).
 * @module sim/trackStyle
 */
import { STOPPING } from '#data/stopping.js';

/** Particle kind codes with an Ionisation_Track (`PARTICLE_KINDS`): e⁻, e⁺, α, p. */
export const KIND = Object.freeze({ ELECTRON: 1, POSITRON: 2, ALPHA: 3, PROTON: 5 });
/** The drawn kinds in bucket order (`kindSlot`). */
export const TRACK_KINDS = Object.freeze([KIND.ELECTRON, KIND.POSITRON, KIND.ALPHA, KIND.PROTON]);
/** Bucket slot of kind `code` (0–3), −1 for a kind with no track (photon, neutron). */
export const kindSlot = (/** @type {number} */ code) => TRACK_KINDS.indexOf(code);
/** Core line width by slot, canvas px (e⁻, e⁺, α, p). */
export const TRACK_WIDTH = Object.freeze([1, 1, 3, 2]);
/** The soft glow around each core line: this many px wider, at `HALO_ALPHA` of its opacity. */
export const HALO_PX = 3;
export const HALO_ALPHA = 0.28;

/** Fade time constant and maximum age, s of wall-clock time held while paused (OD16). */
export const FADE_TAU_S = 0.5;
export const FADE_MAX_S = 2;
/** Opacity steps (half an e-fold each: exp(−4) at t_max) and colour bins of the buckets. */
export const OPACITY_STEPS = 8;
export const COLOUR_BINS = 16;
/** The energy scale, keV: log₁₀ from 1 keV (0) to 10 MeV (1). */
export const ENERGY_MIN_KEV = 1;
export const ENERGY_MAX_KEV = 1e4;
/** An α or proton track's brightness at its first vertex (Bragg rise from here to 1). */
export const BRAGG_BASE = 0.4;

/** The exact fade at age `t` s: exp(−t/τ), 1 before birth, 0 at and after t_max. */
export const fade = (/** @type {number} */ t) =>
  t >= FADE_MAX_S ? 0 : Math.exp(-Math.max(0, t) / FADE_TAU_S);
/**
 * The opacity step of a segment of age `t` s whose brightness is
 * exp(−dim/2): ⌊2t/τ + dim⌋, not drawn from OPACITY_STEPS on.
 * @param {number} t @param {number} dim
 */
export const opacityStep = (t, dim) => Math.floor((2 * Math.max(0, t)) / FADE_TAU_S + dim);
/** The drawn opacity of step `k`: exp(−k/2), 0 from OPACITY_STEPS on. */
export const stepAlpha = (/** @type {number} */ k) => (k < OPACITY_STEPS ? Math.exp(-k / 2) : 0);
/** The drawn opacity at age `t` s and brightness dim `dim` (Property 28). */
export const drawnOpacity = (/** @type {number} */ t, dim = 0) => stepAlpha(opacityStep(t, dim));

/** Position of `keV` on the energy scale, 0 at 1 keV and below, 1 at 10 MeV and above. */
export function energyPosition(/** @type {number} */ keV) {
  const span = Math.log10(ENERGY_MAX_KEV / ENERGY_MIN_KEV);
  const t = Math.log10(Math.max(keV, 1e-30) / ENERGY_MIN_KEV) / span;
  return Math.min(1, Math.max(0, t));
}
/** Colour bin of `keV` (0 … COLOUR_BINS − 1). */
export const colourBin = (/** @type {number} */ keV) =>
  Math.min(COLOUR_BINS - 1, Math.floor(energyPosition(keV) * COLOUR_BINS));

/** viridis at t = 0, 1/8, …, 1: matplotlib's map as R viridisLite `viridis(9)` gives it. */
const VIRIDIS = Object.freeze(
  ['440154', '472d7b', '3b528b', '2c728e', '21908c', '27ad81', '5dc863', 'aadc32', 'fde725'].map(
    (h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)),
  ),
);
/** viridis(t) as [r, g, b] 0–255, linear between the 9 stops. */
export function viridis(/** @type {number} */ t) {
  const x = Math.min(1, Math.max(0, t)) * (VIRIDIS.length - 1);
  const i = Math.min(VIRIDIS.length - 2, Math.floor(x));
  const f = x - i;
  return VIRIDIS[i].map((c, k) => Math.round(c + (VIRIDIS[i + 1][k] - c) * f));
}
/**
 * Per colour bin the halo colour (viridis at the bin centre) and the core
 * colour (the same mixed 30 % toward white, so a low-energy track still reads
 * as a thin bright line on the near-black chamber), as CSS strings.
 */
export const BIN_COLOURS = Object.freeze(
  Array.from({ length: COLOUR_BINS }, (_, b) => {
    const [r, g, bl] = viridis((b + 0.5) / COLOUR_BINS);
    const mix = (/** @type {number} */ c) => Math.round(c + (255 - c) * 0.3);
    return Object.freeze({
      halo: `rgb(${r} ${g} ${bl})`,
      core: `rgb(${mix(r)} ${mix(g)} ${mix(bl)})`,
    });
  }),
);

/** ln of the table energy (keV) and the ionising stopping power, per kind name. */
const LOGS = Object.fromEntries(
  Object.entries(STOPPING).map(([k, t]) => [
    k,
    { e: t.tMev.map((m) => Math.log(m * 1e3)), s: t.sIon.map((s) => Math.log(s)) },
  ]),
);
/**
 * The ionising stopping power (MeV cm²/g) of dry air for an `alpha`, `proton`
 * or `electron` (a positron takes the electron rows) of `keV`, interpolated
 * linearly in (ln E, ln S) and held at the end rows outside the table.
 * @param {'alpha' | 'proton' | 'electron'} kind @param {number} keV
 */
export function stoppingPower(kind, keV) {
  const { e, s } = LOGS[kind];
  const x = Math.log(Math.max(keV, 1e-30));
  if (x <= e[0]) return Math.exp(s[0]);
  if (x >= e[e.length - 1]) return Math.exp(s[s.length - 1]);
  let i = 1;
  while (e[i] < x) i++;
  const f = (x - e[i - 1]) / (e[i] - e[i - 1]);
  return Math.exp(s[i - 1] + (s[i] - s[i - 1]) * f);
}
/**
 * The brightness dim of a segment of kind `code` starting at `keV` on a
 * track whose first vertex had `e0` keV: −2·ln(brightness) (0 is full), the
 * Bragg brightness BRAGG_BASE·S(E)/S(E₀) up to 1 for α and protons, 0 for e±.
 * @param {number} code @param {number} keV @param {number} e0
 */
export function braggDim(code, keV, e0) {
  if (code !== KIND.ALPHA && code !== KIND.PROTON) return 0;
  const kind = code === KIND.ALPHA ? 'alpha' : 'proton';
  const b = (BRAGG_BASE * stoppingPower(kind, keV)) / stoppingPower(kind, Math.max(e0, keV));
  return Math.max(0, -2 * Math.log(Math.min(1, b)));
}
